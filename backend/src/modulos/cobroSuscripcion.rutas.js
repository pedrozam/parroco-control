// Cobro de la suscripción: pagos con comprobante, facturas del SIAT, contratos y cuentas con QR de la empresa.
// El párroco titular entra desde su parroquia; la empresa, desde la administración.
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia, requiereRolEmpresa } from '../middlewares/autenticar.js';
import { borrarArchivo, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { cartaAvalPdf } from '../utils/cartaAvalPdf.js';
import { contratoPdf } from '../utils/contratoPdf.js';
import { avisarComprobante, avisarResultadoPago, enviarFactura } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';

const LIMITE = '5mb';
const crudo = express.raw({ type: () => true, limit: LIMITE });
const id = (v) => Number(v) || 0;
const CARPETA = 'suscripciones';

// Guarda el archivo y llama al procedimiento; si la base lo rechaza, el archivo se borra.
const conArchivo = async (req, permitidos, sub, fn) => {
  const a = await guardarArchivo(req.body, permitidos, [CARPETA, sub]);
  try {
    return await fn(a);
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
};

// Avisos por correo: si fallan, la operación ya quedó hecha; sólo se registra.
const avisar = (promesa, que) => promesa.catch((e) => console.error(`Aviso de ${que}: ${e.message}`));

// ---------------------------------------------------------------- rutas comunes
const comunes = (r) => {
  r.get('/pagos/:id/comprobante', async (req, res) => {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_archivo_pago($1)', [id(req.params.id)]));
    if (!f) throw new ErrorApi(404, 'No hay comprobante');
    enviarArchivo(res, await leerArchivo([CARPETA, 'pagos'], f.archivo), f.tipo, `comprobante-${id(req.params.id)}.${f.archivo.split('.').pop()}`);
  });

  r.get('/facturas/:id/:formato', async (req, res) => {
    if (!['pdf', 'xml'].includes(req.params.formato)) throw new ErrorApi(404, 'Recurso no encontrado');
    const xml = req.params.formato === 'xml';
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_archivo_factura($1, $2)', [id(req.params.id), xml]));
    if (!f) throw new ErrorApi(404, 'No encontramos la factura');
    enviarArchivo(res, await leerArchivo([CARPETA, 'facturas'], f.archivo), xml ? 'application/xml' : 'application/pdf', `factura-${f.numero}.${req.params.formato}`, xml);
  });

  r.get('/contratos/:id/pdf', async (req, res) => {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_contrato($1) AS datos', [id(req.params.id)]));
    if (!f.datos) throw new ErrorApi(404, 'No encontramos el contrato');
    enviarArchivo(res, Buffer.from(await contratoPdf(f.datos)), 'application/pdf', `contrato-${id(req.params.id)}.pdf`);
  });

  r.get('/contratos/:id/firmado', async (req, res) => {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_contrato($1) AS datos', [id(req.params.id)]));
    if (!f.datos?.firmado_archivo) throw new ErrorApi(404, 'Todavía no se subió el contrato firmado');
    enviarArchivo(res, await leerArchivo([CARPETA, 'contratos'], f.datos.firmado_archivo), f.datos.firmado_tipo, `contrato-firmado-${id(req.params.id)}.${f.datos.firmado_archivo.split('.').pop()}`);
  });

  r.post('/contratos/:id/firmado', crudo, async (req, res) => {
    const r2 = await conArchivo(req, ['pdf', 'jpg', 'png'], 'contratos', (a) => enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_contrato', {
      transaccion: 'SUBIR_FIRMADO', id_contrato: id(req.params.id), firmado_archivo: a.nombre, firmado_tipo: a.tipo,
    })));
    res.json(r2);
  });

  // Carta aval institucional: la parroquia ve el aviso y el escaneo firmado; la empresa, además, genera y sube.
  r.get('/cartas-aval', async (req, res) => {
    const [f] = await enContexto(req.ctx, (c) => (req.ctx.idParroquia
      ? filas(c, 'SELECT empresa.f_cartas_aval_suscripcion(empresa.f_suscripcion_de(workflow.f_ctx_parroquia())) AS d')
      : filas(c, 'SELECT empresa.f_cartas_aval_suscripcion($1) AS d', [id(req.query.id_suscripcion)])));
    res.json(f.d ?? { parroquias: [] });
  });

  r.get('/cartas-aval/:id/firmado', async (req, res) => {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_carta_aval($1) AS d', [id(req.params.id)]));
    if (!f.d?.firmado_archivo) throw new ErrorApi(404, 'Todavía no se subió la carta firmada');
    enviarArchivo(res, await leerArchivo([CARPETA, 'cartas-aval'], f.d.firmado_archivo), f.d.firmado_tipo, `carta-aval-firmada-${f.d.id}.${f.d.firmado_archivo.split('.').pop()}`);
  });

  r.get('/cuentas/:id/qr', async (req, res) => {
    const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_qr_cuenta($1)', [id(req.params.id)]));
    if (!f) throw new ErrorApi(404, 'La cuenta no tiene QR');
    res.set('Cache-Control', 'private, max-age=300');
    res.type(f.tipo).send(await leerArchivo([CARPETA, 'qr'], f.archivo));
  });
};

// ---------------------------------------------------------------- párroco
export const rutasParroco = Router();
rutasParroco.use(autenticar, requiereParroquia);
comunes(rutasParroco);

rutasParroco.get('/cobro', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_cobro() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'Sólo el párroco titular ve la suscripción');
  res.json(f.datos);
});

rutasParroco.post('/contrato', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_contrato', { transaccion: 'GENERAR_CONTRATO' })));
});

rutasParroco.post('/pagos', crudo, async (req, res) => {
  const { modalidad, meses, id_cuenta_cobro: cuenta, referencia, id_cargo_extra: cargo } = req.query;
  const r = await conArchivo(req, ['pdf', 'jpg', 'png'], 'pagos', (a) => enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'empresa.p_gestion_pago', {
      transaccion: 'ENVIAR_PAGO', modalidad, meses, id_cuenta_cobro: cuenta, referencia, id_cargo_extra: cargo, comprobante_archivo: a.nombre, comprobante_tipo: a.tipo,
    });
    const [{ aviso }] = await filas(c, 'SELECT empresa.f_aviso_pago($1) AS aviso', [resultado.id]);
    return { resultado, aviso };
  }));
  avisar(avisarComprobante(r.aviso), 'comprobante');
  res.json(r.resultado);
});

// Servicios extra: el párroco pide pagarlos en cuotas.
rutasParroco.post('/extras', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_cargo_extra', req.body)));
});

// ---------------------------------------------------------------- empresa
export const rutasEmpresa = Router();
rutasEmpresa.use(autenticar, requiereRolEmpresa('EMPRESA_ADMIN'));
comunes(rutasEmpresa);

rutasEmpresa.get('/suscripciones/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_cobro($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'La suscripción no existe');
  res.json(f.datos);
});

rutasEmpresa.get('/extras', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_listar_extras() AS d'));
  res.json({ datos: f.d ?? [] });
});

rutasEmpresa.post('/extras', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_cargo_extra', req.body)));
});

rutasEmpresa.get('/pagos', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_listar_pagos()')) });
});

// Registrar un pago directo; el comprobante es opcional.
rutasEmpresa.post('/pagos', crudo, async (req, res) => {
  const datos = { transaccion: 'REGISTRAR_PAGO', ...req.query };
  const registrar = (a) => enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_pago', { ...datos, comprobante_archivo: a?.nombre, comprobante_tipo: a?.tipo }));
  const r = Buffer.isBuffer(req.body) && req.body.length ? await conArchivo(req, ['pdf', 'jpg', 'png'], 'pagos', registrar) : await registrar(null);
  res.json(r);
});

rutasEmpresa.post('/pagos/atender', async (req, res) => {
  const r = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'empresa.p_gestion_pago', req.body);
    const [{ aviso }] = await filas(c, 'SELECT empresa.f_aviso_pago($1) AS aviso', [resultado.id]);
    return { resultado, aviso };
  });
  if (r.aviso) avisar(avisarResultadoPago(r.aviso), 'pago');
  res.json(r.resultado);
});

rutasEmpresa.post('/pagos/:id/factura', crudo, async (req, res) => {
  const { numero, cuf } = req.query;
  const r = await conArchivo(req, ['pdf'], 'facturas', (a) => enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'empresa.p_gestion_factura', { transaccion: 'SUBIR_FACTURA', id_pago: id(req.params.id), numero, cuf, pdf_archivo: a.nombre });
    const [{ aviso }] = await filas(c, 'SELECT empresa.f_aviso_factura($1) AS aviso', [resultado.id]);
    return { resultado, aviso, pdf: req.body };
  }));
  // La factura queda guardada aunque el correo falle; se puede reenviar.
  try {
    await enviarFactura(r.aviso, r.pdf);
    await enContexto(req.ctx, (c) => c.query('SELECT empresa.f_factura_enviada($1)', [r.resultado.id]));
    res.json({ ...r.resultado, mensaje: 'Factura guardada y enviada al párroco' });
  } catch {
    res.json({ ...r.resultado, mensaje: 'Factura guardada, pero no se pudo enviar el correo. Use Reenviar' });
  }
});

rutasEmpresa.post('/facturas/:id/reenviar', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_aviso_factura($1) AS aviso', [id(req.params.id)]));
  if (!f.aviso) throw new ErrorApi(404, 'No encontramos la factura');
  await enviarFactura(f.aviso, await leerArchivo([CARPETA, 'facturas'], f.aviso.pdf));
  await enContexto(req.ctx, (c) => c.query('SELECT empresa.f_factura_enviada($1)', [id(req.params.id)]));
  res.json({ mensaje: 'Factura enviada al párroco' });
});

rutasEmpresa.post('/facturas/:id/xml', crudo, async (req, res) => {
  await conArchivo(req, ['xml'], 'facturas', async (a) => {
    const [{ ok }] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_asociar_xml($1, $2) AS ok', [id(req.params.id), a.nombre]));
    if (!ok) throw new ErrorApi(409, 'Esa factura ya tiene XML o está anulada');
  });
  res.json({ mensaje: 'XML guardado' });
});

rutasEmpresa.post('/facturas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_factura', req.body)));
});

rutasEmpresa.get('/cuentas', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_listar_cuentas_cobro()')) });
});

// Cuentas de banco de la Contabilidad del Párroco Control, para elegir la que cobra.
rutasEmpresa.get('/cuentas/contables', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_cuentas_banco_empresa() AS d'));
  res.json({ datos: f.d ?? [] });
});

rutasEmpresa.post('/cuentas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_cuenta_cobro', req.body)));
});

rutasEmpresa.post('/cuentas/:id/qr', crudo, async (req, res) => {
  await conArchivo(req, ['png', 'jpg'], 'qr', async (a) => {
    const [{ antes }] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_asociar_qr($1, $2, $3) AS antes', [id(req.params.id), a.nombre, a.tipo]));
    if (antes) await borrarArchivo(`${a.ruta.slice(0, -a.nombre.length)}${antes}`);
  });
  res.json({ mensaje: 'QR guardado' });
});

rutasEmpresa.get('/contratos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_contratos_admin() AS datos'));
  res.json(f.datos);
});

// Una versión publicada (vigente o retirada) como modelo en PDF: los datos de cada suscripción salen en blanco.
rutasEmpresa.get('/contratos/versiones/:id/pdf', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_contrato_version($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'Esa versión del contrato no se publicó');
  enviarArchivo(res, Buffer.from(await contratoPdf(f.datos)), 'application/pdf', `contrato-version-${f.datos.version}.pdf`);
});

rutasEmpresa.post('/contratos/versiones', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_contrato_version', req.body)));
});

rutasEmpresa.post('/contratos', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_contrato', req.body)));
});

// ---------------------------------------------------------------- carta aval (empresa)
rutasEmpresa.get('/cartas-aval/admin', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_cartas_aval_admin() AS d'));
  res.json(f.d);
});

rutasEmpresa.post('/cartas-aval/plantilla', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_carta_aval_plantilla', { ...req.body, transaccion: 'EDITAR_PLANTILLA_AVAL' })));
});

// Generar o anular. Subir el escaneo va por su propia ruta, con el archivo.
rutasEmpresa.post('/cartas-aval', async (req, res) => {
  if (!['GENERAR_CARTA_AVAL', 'ANULAR_CARTA_AVAL'].includes(req.body?.transaccion)) throw new ErrorApi(400, 'Transacción no válida');
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_carta_aval', req.body)));
});

rutasEmpresa.get('/cartas-aval/:id/pdf', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_carta_aval($1) AS d', [id(req.params.id)]));
  if (!f.d) throw new ErrorApi(404, 'No encontramos la carta aval');
  enviarArchivo(res, Buffer.from(await cartaAvalPdf(f.d)), 'application/pdf', `carta-aval-${f.d.id}.pdf`);
});

// El escaneo anterior se borra del disco cuando la base acepta el nuevo.
rutasEmpresa.post('/cartas-aval/:id/firmado', crudo, async (req, res) => {
  const r = await conArchivo(req, ['pdf', 'jpg', 'png'], 'cartas-aval', (a) => enContexto(req.ctx, async (c) => {
    const [{ antes }] = await filas(c, 'SELECT empresa.f_firmado_aval_anterior($1) AS antes', [id(req.params.id)]);
    const resultado = await gestionar(c, 'empresa.p_gestion_carta_aval', { transaccion: 'SUBIR_AVAL_FIRMADO', id: id(req.params.id), firmado_archivo: a.nombre, firmado_tipo: a.tipo });
    return { resultado, antes, dir: a.ruta.slice(0, -a.nombre.length) };
  }));
  if (r.antes) await borrarArchivo(`${r.dir}${r.antes}`);
  res.json(r.resultado);
});
