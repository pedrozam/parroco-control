// Viajes y peregrinaciones de una parroquia o de un movimiento. La página pública del viaje y la preinscripción
// están en publico.rutas.js; el alta de movimientos, la tarifa y los cobros, en empresa.rutas.js.
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { borrarArchivo, carpeta, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import {
  avisarAporteResultado, avisarEquipo, avisarGanador, avisarInscripcion, avisarPagoEnviado, avisarPagoServicio, avisarResultadoPagoViaje, avisarReunion, enviarBienvenida,
} from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { ticketsPdf } from '../utils/ticketsPdf.js';
import { avisarCompra } from './campanas.rutas.js';
import { reporteExcel, reportePdf } from '../utils/reportesContabilidad.js';
import { armarReporteViaje, paraPdf, TIPOS_REPORTE_VIAJE } from '../utils/reportesViaje.js';
import { hashPassword, passwordTemporal } from '../utils/seguridad.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const id = (v) => Number(v) || 0;
const registrar = (e) => console.error('Correo de peregrinaciones:', e.message);

rutas.get('/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a las peregrinaciones');
  res.json(f.datos);
});

rutas.get('/', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_listar()')) });
});

rutas.get('/mis-viajes', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_mis_viajes() AS datos'));
  res.json({ datos: f.datos });
});

rutas.get('/parroquias', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_buscar_parroquias($1) AS datos', [String(req.query.buscar ?? '').slice(0, 60)]));
  res.json({ datos: f.datos });
});

// ---------------------------------------------------------------- archivos
const crudo = express.raw({ type: () => true, limit: '5mb' });
const ext = (nombre) => nombre.split('.').pop();

// Guarda el archivo y llama a la base; si la base lo rechaza, se borra. La base devuelve { antes } o { error }.
const reemplazarArchivo = async (req, permitidos, partes, sql, idArchivo) => {
  const a = await guardarArchivo(req.body, permitidos, partes);
  let r;
  try {
    [{ r }] = await enContexto(req.ctx, (c) => filas(c, `SELECT ${sql}($1, $2, $3) AS r`, [idArchivo, a.nombre, a.tipo]));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  if (r.error) {
    await borrarArchivo(a.ruta);
    throw new ErrorApi(400, r.error);
  }
  if (r.antes) await borrarArchivo(carpeta(...partes, r.antes));
};

// ---------------------------------------------------------------- participante
rutas.get('/mis-pagos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_mis_pagos() AS datos'));
  res.json({ datos: f.datos });
});

// El participante sube su comprobante con el monto; el sistema le dice si su inscripción quedó confirmada.
rutas.post('/mis-pagos', crudo, async (req, res) => {
  const partes = ['peregrinaciones', req.ctx.idParroquia, 'pagos'];
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], partes);
  let r;
  let aviso;
  try {
    ({ r, aviso } = await enContexto(req.ctx, async (c) => {
      const x = await gestionar(c, 'peregrinaciones.p_gestion_pago_viaje', {
        transaccion: 'SUBIR_PAGO_VIAJE', id_inscripcion: id(req.query.inscripcion), id_cuenta: id(req.query.cuenta),
        monto: String(req.query.monto ?? ''), nota: String(req.query.nota ?? '').slice(0, 300), comprobante_archivo: a.nombre, comprobante_tipo: a.tipo,
      });
      return { r: x, aviso: (await filas(c, 'SELECT peregrinaciones.f_aviso_pago($1) AS a', [x.id]))[0].a };
    }));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  if (aviso?.equipo?.length) avisarPagoEnviado(aviso).catch(registrar);
  res.json(r);
});

// ---------------------------------------------------------------- QR, comprobantes y adjuntos
rutas.get('/cuentas/:id/qr', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_qr_cuenta($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'La cuenta no tiene QR');
  const partes = f.contable ? ['contabilidad', f.id_parroquia, 'qr'] : ['peregrinaciones', f.id_parroquia, 'qr'];
  enviarArchivo(res, await leerArchivo(partes, f.archivo), f.tipo, `qr.${ext(f.archivo)}`);
});

rutas.post('/cuentas/:id/qr', crudo, async (req, res) => {
  await reemplazarArchivo(req, ['png', 'jpg'], ['peregrinaciones', req.ctx.idParroquia, 'qr'], 'peregrinaciones.f_asociar_qr', id(req.params.id));
  res.json({ mensaje: 'QR guardado' });
});

rutas.get('/pagos/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_comprobante_pago($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'El pago no tiene comprobante');
  enviarArchivo(res, await leerArchivo(['peregrinaciones', req.ctx.idParroquia, 'pagos'], f.archivo), f.tipo, `comprobante-${id(req.params.id)}.${ext(f.archivo)}`);
});

rutas.post('/pagos/:id/comprobante', crudo, async (req, res) => {
  await reemplazarArchivo(req, ['pdf', 'jpg', 'png'], ['peregrinaciones', req.ctx.idParroquia, 'pagos'], 'peregrinaciones.f_asociar_comprobante', id(req.params.id));
  res.json({ mensaje: 'Comprobante guardado' });
});

rutas.get('/movimientos/:id/adjunto', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_adjunto($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'El movimiento no tiene comprobante');
  enviarArchivo(res, await leerArchivo(['peregrinaciones', req.ctx.idParroquia, 'movimientos'], f.archivo), f.tipo, `comprobante-${id(req.params.id)}.${ext(f.archivo)}`);
});

rutas.post('/movimientos/:id/adjunto', crudo, async (req, res) => {
  await reemplazarArchivo(req, ['pdf', 'jpg', 'png'], ['peregrinaciones', req.ctx.idParroquia, 'movimientos'], 'peregrinaciones.f_asociar_adjunto', id(req.params.id));
  res.json({ mensaje: 'Comprobante guardado' });
});

// ---------------------------------------------------------------- pago del servicio
rutas.get('/servicio/cuentas', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_cuentas_cobro() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'Sólo quien maneja los viajes paga el servicio');
  res.json({ datos: f.datos });
});

rutas.get('/servicio/cuentas/:id/qr', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_qr_cobro($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'La cuenta no tiene QR');
  enviarArchivo(res, await leerArchivo(['suscripciones', 'qr'], f.archivo), f.tipo, `qr.${ext(f.archivo)}`);
});

rutas.get('/servicio/cargos/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_comprobante_cargo($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'El cobro no tiene comprobante');
  enviarArchivo(res, await leerArchivo(['peregrinaciones', 'servicio'], f.archivo), f.tipo, `comprobante-${id(req.params.id)}.${ext(f.archivo)}`);
});

rutas.post('/servicio/cargos/:id/pago', crudo, async (req, res) => {
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], ['peregrinaciones', 'servicio']);
  let r;
  let aviso;
  try {
    ({ r, aviso } = await enContexto(req.ctx, async (c) => {
      const x = await gestionar(c, 'peregrinaciones.p_gestion_servicio', {
        transaccion: 'ENVIAR_PAGO_SERVICIO', id: id(req.params.id), id_cuenta_cobro: id(req.query.cuenta), comprobante_archivo: a.nombre, comprobante_tipo: a.tipo,
      });
      return { r: x, aviso: (await filas(c, 'SELECT peregrinaciones.f_aviso_cargo($1) AS a', [x.id]))[0].a };
    }));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  if (aviso) avisarPagoServicio(aviso).catch(registrar);
  res.json(r);
});

// ---------------------------------------------------------------- preparación: documentos, ficha médica y reuniones
const procedimiento = (ruta, proc) => rutas.post(ruta, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, proc, req.body)));
});

rutas.get('/mi-preparacion', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_mi_preparacion() AS datos'));
  res.json({ datos: f.datos });
});

rutas.get('/mi-ficha', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_mi_ficha() AS datos'));
  res.json(f.datos);
});

rutas.get('/fichas/:inscripcion', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_ficha_inscrito($1) AS datos', [id(req.params.inscripcion)]));
  if (!f.datos) throw new ErrorApi(404, 'No ve la ficha de esta persona');
  res.json(f.datos);
});

rutas.get('/documentos/:id/archivo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_archivo_entrega($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'No encontramos el documento');
  enviarArchivo(res, await leerArchivo(['peregrinaciones', req.ctx.idParroquia, 'documentos'], f.archivo), f.tipo, `documento-${id(req.params.id)}.${ext(f.archivo)}`);
});

// El participante (o el equipo por él) sube un documento; si la base lo rechaza, el archivo se borra.
rutas.post('/documentos', crudo, async (req, res) => {
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], ['peregrinaciones', req.ctx.idParroquia, 'documentos']);
  try {
    res.json(await enContexto(req.ctx, (c) => gestionar(c, 'peregrinaciones.p_gestion_entrega', {
      transaccion: 'SUBIR_DOCUMENTO', id_requisito: id(req.query.requisito), id_inscripcion: id(req.query.inscripcion), vencimiento: String(req.query.vencimiento ?? ''),
      nota: String(req.query.nota ?? '').slice(0, 300), archivo: a.nombre, tipo_archivo: a.tipo,
    })));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
});

procedimiento('/preparacion', 'peregrinaciones.p_gestion_preparacion');
procedimiento('/documentos/revisar', 'peregrinaciones.p_gestion_entrega');
procedimiento('/fichas', 'peregrinaciones.p_gestion_ficha');
procedimiento('/reuniones/asistencia', 'peregrinaciones.p_marcar_asistencia');

// Una reunión nueva (de hoy en adelante) se avisa por correo a quienes les toca.
rutas.post('/reuniones', async (req, res) => {
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_reunion', req.body);
    return { r: x, aviso: x.codigo === 201 ? (await filas(c, 'SELECT peregrinaciones.f_aviso_reunion($1) AS a', [x.id]))[0].a : null };
  });
  if (aviso) for (const correo of aviso.destinos) avisarReunion(correo, aviso).catch(registrar);
  res.json(r);
});

rutas.get('/:id/preparacion', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_preparacion($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No ve la preparación de este viaje');
  res.json(f.datos);
});

// ---------------------------------------------------------------- logística, grupos y reportes
rutas.get('/mi-logistica', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_mi_logistica() AS datos'));
  res.json({ datos: f.datos });
});

// Lo que la persona se lleva para usar sin conexión.
rutas.get('/sin-conexion', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_sin_conexion() AS datos'));
  res.set('Cache-Control', 'no-store');
  res.json({ datos: f.datos });
});

rutas.get('/grupos/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_grupo($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No coordina este grupo');
  res.json(f.datos);
});

procedimiento('/transportes', 'peregrinaciones.p_gestion_transporte');
procedimiento('/hospedajes', 'peregrinaciones.p_gestion_hospedaje');
procedimiento('/grupos', 'peregrinaciones.p_gestion_grupo_viaje');
procedimiento('/grupos/lista', 'peregrinaciones.p_pasar_lista');
procedimiento('/encargos', 'peregrinaciones.p_gestion_encargo');

rutas.get('/:id/logistica', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_logistica($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No ve la logística de este viaje');
  res.json(f.datos);
});

rutas.get('/:id/reportes/:tipo', async (req, res) => {
  const { tipo } = req.params;
  if (!TIPOS_REPORTE_VIAJE.includes(tipo)) throw new ErrorApi(404, 'No existe ese reporte');
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_reporte($1, $2) AS datos', [id(req.params.id), tipo]));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a este reporte');
  const reporte = armarReporteViaje(tipo, f.datos);
  const nombre = `${tipo}-viaje-${id(req.params.id)}`;
  res.set('Cache-Control', 'no-store');
  if (req.query.formato === 'xlsx') {
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${nombre}.xlsx"` });
    res.send(Buffer.from(await reporteExcel(reporte)));
  } else {
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombre}.pdf"` });
    res.send(Buffer.from(await reportePdf(paraPdf(reporte))));
  }
});

// ---------------------------------------------------------------- ayudas, becas, fondos y actividades
rutas.get('/mis-apoyos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_mis_apoyos() AS datos'));
  res.json({ datos: f.datos });
});

rutas.get('/aportes/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_comprobante_aporte($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'El aporte no tiene comprobante');
  enviarArchivo(res, await leerArchivo(['peregrinaciones', 'aportes'], f.archivo), f.tipo, `comprobante-${id(req.params.id)}.${ext(f.archivo)}`);
});

rutas.get('/actividades/registros/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_comprobante_registro($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'No tiene comprobante');
  enviarArchivo(res, await leerArchivo(['peregrinaciones', req.ctx.idParroquia, 'actividades'], f.archivo), f.tipo, `comprobante-${id(req.params.id)}.${ext(f.archivo)}`);
});

rutas.post('/actividades/registros/:id/comprobante', crudo, async (req, res) => {
  await reemplazarArchivo(req, ['pdf', 'jpg', 'png'], ['peregrinaciones', req.ctx.idParroquia, 'actividades'], 'peregrinaciones.f_asociar_comprobante_registro', id(req.params.id));
  res.json({ mensaje: 'Comprobante guardado' });
});

procedimiento('/apoyos', 'peregrinaciones.p_gestion_apoyos');
procedimiento('/fondos', 'peregrinaciones.p_gestion_fondo');
// Venta de entradas y rifas de una actividad.
rutas.get('/actividades/:id/ventas', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_ventas_actividad($1) AS d', [id(req.params.id)]));
  if (!f.d) throw new ErrorApi(403, 'No tiene acceso a las ventas de esta actividad');
  res.json(f.d);
});

rutas.post('/ofertas', async (req, res) => {
  const { r, ganadores } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_oferta', req.body);
    const avisa = ['GANADORES_OFERTA_VIAJE', 'SORTEAR_OFERTA_VIAJE'].includes(req.body?.transaccion);
    return { r: x, ganadores: avisa ? (await filas(c, 'SELECT peregrinaciones.f_avisos_ganadores($1) AS d', [x.id]))[0].d : [] };
  });
  for (const g of ganadores) avisarGanador(g).catch(registrar);
  res.json(r);
});

rutas.post('/ventas', async (req, res) => {
  const { r, aviso, tickets } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_venta', req.body);
    const [{ d }] = await filas(c, 'SELECT peregrinaciones.f_aviso_venta_ve($1) AS d', [x.id]);
    const [{ t }] = d?.estado === 'CONFIRMADA' ? await filas(c, 'SELECT peregrinaciones.f_tickets_venta($1) AS t', [d.codigo]) : [{ t: null }];
    return { r: x, aviso: d, tickets: t };
  });
  avisarCompra(aviso, tickets).catch(registrar);
  res.json(r);
});

rutas.get('/ventas/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_comprobante_venta($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'La compra no tiene comprobante');
  enviarArchivo(res, await leerArchivo(['peregrinaciones', 'ventas'], f.archivo), f.tipo, `comprobante-${id(req.params.id)}.${ext(f.archivo)}`);
});

rutas.get('/ventas/:id/tickets', async (req, res) => {
  const t = await enContexto(req.ctx, async (c) => {
    const [{ d }] = await filas(c, 'SELECT peregrinaciones.f_aviso_venta_ve($1) AS d', [id(req.params.id)]);
    return d ? (await filas(c, 'SELECT peregrinaciones.f_tickets_venta($1) AS t', [d.codigo]))[0].t : null;
  });
  if (!t) throw new ErrorApi(404, 'La compra no está confirmada');
  enviarArchivo(res, Buffer.from(await ticketsPdf(t)), 'application/pdf', `tickets-${id(req.params.id)}.pdf`);
});

rutas.get('/tickets/:codigo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_ticket($1) AS d', [String(req.params.codigo).toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 48)]));
  if (!f.d) throw new ErrorApi(404, 'No encontramos el ticket. Puede ser de otro viaje o no estar a su cargo.');
  res.json(f.d);
});
procedimiento('/tickets/usar', 'peregrinaciones.p_usar_ticket');

procedimiento('/actividades', 'peregrinaciones.p_gestion_actividad');
procedimiento('/actividades/registros', 'peregrinaciones.p_gestion_registro');

// Al confirmar o rechazar un aporte se avisa a quien lo envió y, si se abonó, al participante.
rutas.post('/aportes', async (req, res) => {
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_aporte', req.body);
    const avisa = ['CONFIRMAR_APORTE', 'RECHAZAR_APORTE'].includes(req.body?.transaccion);
    return { r: x, aviso: avisa ? (await filas(c, 'SELECT peregrinaciones.f_aviso_aporte($1) AS a', [x.id]))[0].a : null };
  });
  if (aviso) avisarAporteResultado(aviso).catch(registrar);
  res.json(r);
});

rutas.get('/:id/apoyos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_apoyos($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No ve los apoyos de este viaje');
  res.json(f.datos);
});

// ---------------------------------------------------------------- finanzas del viaje
rutas.get('/:id/finanzas', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_finanzas($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No ve las finanzas de este viaje');
  res.json(f.datos);
});

procedimiento('/plan-pagos', 'peregrinaciones.p_gestion_plan_pagos');
procedimiento('/cuentas', 'peregrinaciones.p_gestion_cuenta_viaje');
procedimiento('/inscripciones/confirmar', 'peregrinaciones.p_confirmar_inscripcion');
procedimiento('/reembolsos', 'peregrinaciones.p_gestion_reembolso');
procedimiento('/movimientos', 'peregrinaciones.p_gestion_movimiento_viaje');

// Al confirmar o rechazar un comprobante, el participante recibe el resultado.
rutas.post('/pagos', async (req, res) => {
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_pago_viaje', req.body);
    const avisa = ['CONFIRMAR_PAGO_VIAJE', 'RECHAZAR_PAGO_VIAJE'].includes(req.body?.transaccion);
    return { r: x, aviso: avisa ? (await filas(c, 'SELECT peregrinaciones.f_aviso_pago($1) AS a', [x.id]))[0].a : null };
  });
  if (aviso?.correo) avisarResultadoPagoViaje(aviso).catch(registrar);
  res.json(r);
});

rutas.get('/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_viaje($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No encontramos el viaje');
  res.json(f.datos);
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'peregrinaciones.p_gestion_viaje', req.body)));
});

// Quien se suma al equipo recibe su acceso (si es nuevo) o un aviso.
rutas.post('/equipo', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (datos.transaccion === 'AGREGAR_EQUIPO') datos.password_hash = await hashPassword(temporal);
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_equipo', datos);
    const a = datos.transaccion === 'AGREGAR_EQUIPO' ? (await filas(c, 'SELECT peregrinaciones.f_aviso_equipo($1) AS a', [x.id]))[0].a : null;
    return { r: x, aviso: a };
  });
  if (aviso) {
    if (r.codigo === 201) {
      try { await enviarBienvenida(aviso.correo, aviso.nombres, temporal); } catch { return res.json({ ...r, mensaje: 'Agregado, pero no se pudo enviar el correo', clave_temporal: temporal }); }
    }
    avisarEquipo(aviso).catch(registrar);
  }
  res.json(r);
});

// Al aceptar o inscribir, la persona recibe su cuenta (si es nueva) y el aviso; al rechazar, el motivo.
rutas.post('/inscripciones', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (['INSCRIBIR', 'ACEPTAR_INSCRIPCION'].includes(datos.transaccion)) datos.password_hash = await hashPassword(temporal);
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_inscripcion', datos);
    const a = ['INSCRIBIR', 'ACEPTAR_INSCRIPCION', 'RECHAZAR_INSCRIPCION'].includes(datos.transaccion)
      ? (await filas(c, 'SELECT peregrinaciones.f_aviso_inscripcion($1) AS a', [x.id]))[0].a : null;
    return { r: x, aviso: a };
  });
  if (aviso?.correo) {
    if (r.codigo === 201) {
      try { await enviarBienvenida(aviso.correo, aviso.nombres, temporal); } catch { return res.json({ ...r, mensaje: 'Inscrito, pero no se pudo enviar el correo con su acceso', clave_temporal: temporal }); }
    }
    avisarInscripcion(aviso).catch(registrar);
  }
  res.json(r);
});
