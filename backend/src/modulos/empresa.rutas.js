import { createReadStream } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import express, { Router } from 'express';
import { env } from '../config/env.js';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { pool } from '../db/pool.js';
import { autenticar, requiereRolEmpresa } from '../middlewares/autenticar.js';
import { avisarAccesoAgregado, avisarDonacionResultado, avisarFinResponsable, avisarRechazoSolicitud, avisarResultadoServicio, entregarBienvenida } from '../utils/correo.js';
import { constanciaDonacionPdf } from '../utils/constanciaDonacionPdf.js';
import { borrarArchivo, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { borrarImagen, marcarImagenesSinArchivo, SUB_IMAGENES } from '../utils/imagenesPortal.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { carpetaLogo, qrPng } from '../utils/impresion.js';
import { borrarVideo, marcarVideosSinArchivo, recibirVideo } from '../utils/videos.js';
import { hashPassword, passwordTemporal } from '../utils/seguridad.js';

export const rutas = Router();
rutas.use(autenticar, requiereRolEmpresa('EMPRESA_ADMIN'));

rutas.get('/parroquias', async (req, res) => {
  const datos = await enContexto(req.ctx, async (c) => ({
    parroquias: await filas(c, 'SELECT * FROM parroquia.f_listar_parroquias()'),
    acciones: await filas(c, `SELECT * FROM workflow.f_acciones_disponibles('PARROQUIAS', 'INICIAL')`),
  }));
  res.json(datos);
});

// Afiche para imprimir de la página pública de una parroquia: foto de portada, logotipo, horarios de misa, lo que se puede
// hacer en la página y un QR. Las imágenes van incrustadas para que la vista de impresión no dependa de otras consultas.
rutas.get('/parroquias/:id/afiche', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_afiche($1) AS d', [Number(req.params.id) || 0]));
  const d = f.d;
  if (!d) throw new ErrorApi(404, 'La parroquia no tiene página pública activa');
  const { rows: [p] } = await pool.query('SELECT web.f_pagina_publica($1) AS datos, web.f_pagina_publica_extra($1) AS extra', [d.slug]);
  const url = `${env.frontUrl.replace(/\/+$/, '')}/p/${d.slug}`;
  const comoDato = (bytes, tipo) => `data:${tipo};base64,${Buffer.from(bytes).toString('base64')}`;
  const leer = (partes, archivo, tipo) => leerArchivo(partes, archivo).then((b) => comoDato(b, tipo)).catch(() => null);
  res.json({
    nombre: d.nombre, direccion: d.direccion, telefono: d.telefono, correo: d.correo, url,
    misas: p.datos?.misas ?? [], templos: p.datos?.templos ?? [],
    puede: {
      intenciones: Boolean(p.extra?.pedidos?.intenciones),
      sacramentos: (p.extra?.pedidos?.sacramentos ?? []).map((x) => x.nombre),
      donaciones: (p.datos?.donaciones ?? []).length > 0,
      galerias: (p.extra?.galerias ?? []).length > 0 || (p.extra?.fotos ?? []).length > 1,
    },
    qr: comoDato(await qrPng(url, 600), 'image/png'),
    logo: d.logo ? await leer(carpetaLogo(d.id_parroquia), d.logo, d.logo.endsWith('.png') ? 'image/png' : 'image/jpeg') : null,
    foto: d.foto ? await leer(['web', 'fotos', d.id_parroquia], d.foto.archivo, d.foto.tipo) : null,
  });
});

rutas.get('/solicitudes', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_listar_solicitudes()')) });
});

// Al rechazar una solicitud (o una de sus parroquias) se le envía el motivo a quien la hizo.
rutas.post('/solicitudes', async (req, res) => {
  const rechazo = ['RECHAZAR_SOLICITUD', 'RECHAZAR_PARROQUIA_SOLICITUD'].includes(req.body?.transaccion);
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'empresa.p_gestion_solicitud', req.body);
    const indice = req.body.transaccion === 'RECHAZAR_PARROQUIA_SOLICITUD' ? Number(req.body.indice) : null;
    return { r: x, aviso: rechazo ? (await filas(c, 'SELECT empresa.f_aviso_rechazo($1, $2) AS a', [x.id, indice]))[0].a : null };
  });
  if (aviso) {
    try {
      await avisarRechazoSolicitud(aviso);
    } catch {
      return res.json({ ...r, mensaje: `${r.mensaje.split('.')[0]}, pero no se pudo enviar el correo. Avísele a ${aviso.correo}.` });
    }
  }
  res.json(r);
});

// ---------------------------------------------------------------- grupos de la Iglesia
rutas.get('/grupos-iglesia', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_grupos_iglesia() AS d'));
  res.json(f.d);
});

rutas.post('/grupos-iglesia', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_grupo_iglesia', req.body)));
});

// ---------------------------------------------------------------- soporte
rutas.get('/soporte', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_soporte_admin() AS d'));
  res.json(f.d);
});

rutas.post('/soporte/lineas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_linea_soporte', req.body)));
});

rutas.post('/soporte/consultas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_consulta_soporte', req.body)));
});

// ---------------------------------------------------------------- portal: qué es Párroco Control y redes
rutas.get('/portal', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_portal_admin() AS d'));
  res.json(f.d);
});

rutas.post('/portal', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_portal', req.body)));
});

// ---------------------------------------------------------------- videos del portal
const videosAdmin = async (req) => (await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_videos_admin() AS d')))[0].d;

rutas.get('/portal/videos', async (req, res) => {
  const d = await videosAdmin(req);
  res.json({ ...d, videos: await marcarVideosSinArchivo(d.videos) });
});

// El video llega como cuerpo binario (no JSON) y se guarda en el disco por partes; el título, la sección, el módulo, si es la
// versión horizontal o vertical y las medidas van en la URL. Si la base lo rechaza, el archivo se borra.
const recibirVersion = async (req, datos) => {
  const { limites } = await videosAdmin(req);
  const formatos = String(limites.formatos ?? 'mp4,webm').toLowerCase().split(',').map((f) => f.trim()).filter(Boolean);
  const v = await recibirVideo(req, Number(limites.max_mb) * 1048576, formatos);
  const medida = (x) => (/^\d{1,5}$/.test(String(x ?? '')) ? Number(x) : null);
  const duracion = Number(req.query.duracion);
  try {
    return await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_video_portal', {
      ...datos, formato: String(req.query.formato ?? ''), ...v, ancho: medida(req.query.ancho), alto: medida(req.query.alto),
      duracion: Number.isFinite(duracion) && duracion > 0 && duracion < 100000 ? Math.round(duracion * 100) / 100 : null,
    }));
  } catch (e) {
    await borrarVideo(v.archivo);
    throw e;
  }
};

rutas.post('/portal/videos', async (req, res) => {
  const titulo = String(req.query.titulo ?? '').trim();
  if (titulo.length < 2) throw new ErrorApi(400, 'Escriba un título para el video');
  res.status(201).json(await recibirVersion(req, { transaccion: 'REGISTRAR_VIDEO', titulo, seccion: String(req.query.seccion ?? ''), id_modulo: req.query.id_modulo || null }));
});

// La otra versión (horizontal o vertical) de un video que ya existe.
rutas.post('/portal/videos/:id/version', async (req, res) => {
  res.status(201).json(await recibirVersion(req, { transaccion: 'AGREGAR_VERSION', id: Number(req.params.id) || 0 }));
});

rutas.post('/portal/videos/gestion', async (req, res) => {
  const tr = req.body?.transaccion;
  if (!['EDITAR_VIDEO', 'ORDENAR_VIDEOS', 'ELIMINAR_VIDEO', 'QUITAR_VERSION'].includes(tr)) throw new ErrorApi(400, 'Transacción no válida');
  // Al eliminar un video o una versión, los archivos se borran del disco después de confirmar la baja en la base.
  const { r, archivos } = await enContexto(req.ctx, async (c) => {
    const borrar = ['ELIMINAR_VIDEO', 'QUITAR_VERSION'].includes(tr)
      ? (await filas(c, 'SELECT empresa.f_archivos_video($1, $2) AS a', [Number(req.body.id) || 0, tr === 'QUITAR_VERSION' ? String(req.body.formato ?? '') : null])).map((x) => x.a)
      : [];
    return { r: await gestionar(c, 'empresa.p_gestion_video_portal', req.body), archivos: borrar };
  });
  for (const a of archivos) await borrarVideo(a);
  res.json(r);
});

// ---------------------------------------------------------------- fotos de parroquias del portal
const imagenesAdmin = async (req) => (await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_imagenes_admin() AS d')))[0].d;

rutas.get('/portal/imagenes', async (req, res) => {
  const d = await imagenesAdmin(req);
  res.json({ ...d, imagenes: await marcarImagenesSinArchivo(d.imagenes) });
});

// La foto llega como cuerpo binario (el navegador ya la achicó a WebP); el lugar, la descripción y las medidas, en la URL.
// Si la base la rechaza, el archivo se borra.
rutas.post('/portal/imagenes', express.raw({ type: () => true, limit: '6mb' }), async (req, res) => {
  const { limites } = await imagenesAdmin(req);
  if (req.body?.length > Number(limites.max_mb) * 1048576) throw new ErrorApi(413, `La foto pasa de ${limites.max_mb} MB`);
  const a = await guardarArchivo(req.body, ['webp', 'jpg', 'png'], [SUB_IMAGENES]);
  const medida = (x) => (/^\d{1,5}$/.test(String(x ?? '')) ? Number(x) : null);
  try {
    res.status(201).json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_imagen_portal', {
      transaccion: 'REGISTRAR_IMAGEN', lugar: String(req.query.lugar ?? ''), descripcion: String(req.query.descripcion ?? ''),
      archivo: a.nombre, tipo: a.tipo, tamano: req.body.length, ancho: medida(req.query.ancho), alto: medida(req.query.alto),
    })));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
});

rutas.post('/portal/imagenes/gestion', async (req, res) => {
  const tr = req.body?.transaccion;
  if (!['EDITAR_IMAGEN', 'MOSTRAR_IMAGEN', 'OCULTAR_IMAGEN', 'ELIMINAR_IMAGEN'].includes(tr)) throw new ErrorApi(400, 'Transacción no válida');
  // Al quitar una foto subida, el archivo se borra del disco después de confirmar la baja en la base.
  const { r, archivo } = await enContexto(req.ctx, async (c) => {
    const x = tr === 'ELIMINAR_IMAGEN' ? (await filas(c, 'SELECT empresa.f_archivo_imagen($1) AS a', [Number(req.body.id) || 0]))[0]?.a : null;
    return { r: await gestionar(c, 'empresa.p_gestion_imagen_portal', req.body), archivo: x };
  });
  if (archivo) await borrarImagen(archivo);
  res.json(r);
});

// ---------------------------------------------------------------- donaciones al proyecto
rutas.get('/donaciones', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_donaciones_admin() AS d'));
  res.json(f.d);
});

// Al confirmar o rechazar se avisa a quien dejó su correo; la constancia va adjunta. Si el correo falla, la donación ya
// quedó atendida y la constancia se descarga desde la lista.
rutas.post('/donaciones', async (req, res) => {
  const { r, aviso, constancia } = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'empresa.p_gestion_donacion', req.body);
    if (!['CONFIRMAR_DONACION', 'RECHAZAR_DONACION'].includes(req.body?.transaccion)) return { r: resultado };
    const [{ a }] = await filas(c, 'SELECT empresa.f_aviso_donacion($1) AS a', [resultado.id]);
    const [{ d }] = await filas(c, 'SELECT empresa.f_constancia_donacion($1, NULL) AS d', [resultado.id]);
    return { r: resultado, aviso: a, constancia: d };
  });
  if (aviso?.correo) {
    const pdf = constancia ? Buffer.from(await constanciaDonacionPdf(constancia)) : null;
    avisarDonacionResultado(aviso, pdf).catch((e) => console.error('Aviso de donación:', e.message));
  }
  res.json(r);
});

rutas.get('/donaciones/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_archivo_donacion($1)', [Number(req.params.id) || 0]));
  if (!f) throw new ErrorApi(404, 'No encontramos el comprobante');
  enviarArchivo(res, await leerArchivo(['donaciones'], f.archivo), f.tipo, `comprobante-donacion-${Number(req.params.id)}.${f.archivo.split('.').pop()}`);
});

rutas.get('/donaciones/:id/constancia', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_constancia_donacion($1, NULL) AS d', [Number(req.params.id) || 0]));
  if (!f.d) throw new ErrorApi(404, 'La donación todavía no está confirmada');
  enviarArchivo(res, Buffer.from(await constanciaDonacionPdf(f.d)), 'application/pdf', `constancia-${f.d.numero}.pdf`);
});

rutas.get('/suscripciones', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_listar_suscripciones()')) });
});

rutas.get('/suscripciones/:id', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_suscripcion($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'La suscripción no existe');
  res.json(fila.datos);
});

rutas.post('/suscripciones', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_suscripcion', req.body)));
});

rutas.get('/escalas', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_listar_escala($1)', [Number(req.query.jurisdiccion) || 0])) });
});

rutas.post('/escalas', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_escala', req.body)));
});

rutas.post('/servicios', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_servicio', req.body)));
});

rutas.get('/planes', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_admin_planes() AS datos'));
  res.json(fila.datos);
});

rutas.post('/planes', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_plan', req.body)));
});

rutas.post('/promociones', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_promocion', req.body)));
});

rutas.get('/colaboradores', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_listar_colaboradores()')) });
});

rutas.post('/colaboradores', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_colaborador', req.body)));
});

rutas.get('/colaboradores/:id/cv', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_cv_colaborador($1) AS archivo', [Number(req.params.id) || 0]));
  if (!fila.archivo) throw new ErrorApi(404, 'No tiene currículum');
  const bytes = await readFile(path.join(env.archivosDir, 'colaboradores', path.basename(fila.archivo)));
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline; filename="curriculum.pdf"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.send(bytes);
});

rutas.get('/configuracion', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parametricas.f_listar_configuracion()')) });
});

rutas.post('/configuracion', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parametricas.p_gestion_configuracion', req.body)));
});

rutas.get('/privacidad', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_privacidad_admin() AS datos'));
  res.json(f.datos);
});

rutas.post('/privacidad', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_privacidad_version', req.body)));
});

rutas.get('/sedes', async (req, res) => {
  const datos = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parametricas.f_buscar_sede($1, NULL)', [String(req.query.buscar ?? '')]));
  res.json({ datos });
});

rutas.post('/parroquias', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (datos.transaccion === 'CREAR_PARROQUIA') datos.password_hash = await hashPassword(temporal);
  const r = await enContexto(req.ctx, (c) => gestionar(c, 'parroquia.p_gestion_parroquia', datos));
  if (r.codigo === 201) return res.json(await entregarBienvenida(r, datos.correo, datos.nombres, temporal));
  if (datos.transaccion !== 'CREAR_PARROQUIA') return res.json(r);
  // El párroco ya tenía cuenta: conserva su contraseña y se le avisa de la parroquia nueva.
  return res.json(await avisarAccesoAgregado(r, { correo: datos.correo, nombres: datos.nombres, lugar: datos.nombre, perfil: 'párroco' }));
});

// ---------------------------------------------------------------- movimientos y peregrinaciones
rutas.get('/movimientos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_movimientos() AS datos, peregrinaciones.f_cobros_empresa() AS cobros'));
  res.json({ movimientos: f.datos, ...f.cobros });
});

rutas.post('/movimientos', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  const cambio = datos.transaccion === 'CAMBIAR_RESPONSABLE';
  if (datos.transaccion === 'CREAR_MOVIMIENTO' || (cambio && !datos.id_usuario)) datos.password_hash = await hashPassword(temporal);
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_movimiento', datos);
    return { r: x, aviso: cambio ? (await filas(c, 'SELECT peregrinaciones.f_aviso_cambio_responsable($1) AS a', [x.id]))[0].a : null };
  });
  if (cambio) {
    avisarFinResponsable({ ...aviso.anterior, movimiento: aviso.movimiento }).catch(() => {});
    if (r.codigo === 201) return res.json(await entregarBienvenida(r, aviso.nuevo.correo, aviso.nuevo.nombres, temporal));
    return res.json(await avisarAccesoAgregado(r, { ...aviso.nuevo, lugar: aviso.movimiento, perfil: 'responsable del movimiento' }));
  }
  if (r.codigo === 201) return res.json(await entregarBienvenida(r, datos.correo, datos.nombres, temporal));
  if (datos.transaccion !== 'CREAR_MOVIMIENTO') return res.json(r);
  return res.json(await avisarAccesoAgregado(r, { correo: datos.correo, nombres: datos.nombres, lugar: datos.nombre, perfil: 'responsable del movimiento' }));
});

rutas.post('/peregrinaciones/tarifa', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'peregrinaciones.p_gestion_tarifa', { ...req.body, transaccion: 'EDITAR_TARIFA' })));
});

// Al confirmar o rechazar un pago del servicio se avisa a quienes manejan los viajes.
const conAvisoCargo = (proc) => async (req, res) => {
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, proc, req.body);
    const avisa = ['MARCAR_PAGADO', 'RECHAZAR_PAGO_SERVICIO'].includes(req.body?.transaccion);
    return { r: x, aviso: avisa ? (await filas(c, 'SELECT peregrinaciones.f_aviso_cargo($1) AS a', [x.id]))[0].a : null };
  });
  if (aviso?.correos?.length) avisarResultadoServicio(aviso).catch((e) => console.error('Correo de peregrinaciones:', e.message));
  res.json(r);
};
rutas.post('/peregrinaciones/servicio', conAvisoCargo('peregrinaciones.p_gestion_servicio'));

rutas.get('/peregrinaciones/cargos/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_comprobante_cargo($1)', [Number(req.params.id) || 0]));
  if (!f) throw new ErrorApi(404, 'El cobro no tiene comprobante');
  enviarArchivo(res, await leerArchivo(['peregrinaciones', 'servicio'], f.archivo), f.tipo, `comprobante-${Number(req.params.id) || 0}.${f.archivo.split('.').pop()}`);
});

rutas.post('/peregrinaciones/cargos', conAvisoCargo('peregrinaciones.p_gestion_cargo'));

// ---------------------------------------------------------------- acuerdos de confidencialidad
rutas.get('/confidencialidad', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_confidencialidad_admin() AS datos'));
  res.json(f.datos);
});

rutas.post('/confidencialidad', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_confidencialidad', req.body)));
});

// ---------------------------------------------------------------- clasificadores generales
rutas.get('/clasificadores', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parametricas.f_listas_generales() AS d'));
  res.json({ datos: f.d });
});
rutas.get('/clasificadores/:grupo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT parametricas.f_lista_general($1) AS d', [String(req.params.grupo).slice(0, 60)]));
  res.json(f.d);
});
rutas.post('/clasificadores', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parametricas.p_gestion_clasificador', req.body)));
});
rutas.post('/clasificadores/propios', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'parametricas.p_valores_propios', req.body)));
});

// ---------------------------------------------------------------- respaldos
// Los crea docker/respaldo.sh; la API sólo los lista y los entrega. Se envían por partes: pueden pesar varios GB.
const NOMBRE_RESPALDO = /^pc_[0-9]{8}_[0-9]{6}[.][a-z.]+$/;
const listarRespaldos = async () => {
  const nombres = await readdir(env.respaldosDir).catch(() => []);
  const lista = await Promise.all(nombres.filter((n) => NOMBRE_RESPALDO.test(n)).map(async (n) => {
    const s = await stat(path.join(env.respaldosDir, n));
    return { archivo: n, tamano: s.size, fecha: s.mtime };
  }));
  return lista.sort((a, b) => b.fecha - a.fecha);
};

rutas.get('/respaldos', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_respaldos() AS d'));
  res.json({ ...f.d, archivos: await listarRespaldos() });
});

rutas.get('/respaldos/:archivo', async (req, res) => {
  const nombre = String(req.params.archivo);
  if (!NOMBRE_RESPALDO.test(nombre)) throw new ErrorApi(404, 'No existe ese respaldo');
  const ruta = path.join(env.respaldosDir, nombre);
  const s = await stat(ruta).catch(() => null);
  if (!s?.isFile()) throw new ErrorApi(404, 'No existe ese respaldo');
  await enContexto(req.ctx, (c) => c.query('SELECT empresa.f_registrar_descarga_respaldo($1, $2)', [nombre, s.size]));
  res.set({ 'Content-Type': 'application/octet-stream', 'Content-Length': String(s.size), 'Content-Disposition': `attachment; filename="${nombre}"`,
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  await pipeline(createReadStream(ruta), res);
});
