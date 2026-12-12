import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { borrarArchivo, carpeta, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import {
  avisarAporteRecibido, avisarComprobanteCompra, avisarConsultaSoporte, avisarDonacionRecibida, avisarEnlaceAyuda, avisarNuevaInscripcion, avisarPreinscripcion, avisarReserva, avisarReservaCatequesis, avisarSolicitud, avisarSolicitudSacramento,
} from '../utils/correo.js';
import { avisarCompra } from './campanas.rutas.js';
import { avisarCorreos, enviarAdjunto, hashToken, subirAdjunto } from './soporte.rutas.js';
import { ticketsPdf } from '../utils/ticketsPdf.js';
import { constanciaDonacionPdf } from '../utils/constanciaDonacionPdf.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { DIR_VIDEOS, NOMBRE_VIDEO, videosConArchivo } from '../utils/videos.js';
import { DIR_IMAGENES, imagenesConArchivo, NOMBRE_IMAGEN } from '../utils/imagenesPortal.js';

export const rutas = Router();

const limite = (limit, mensaje) => rateLimit({
  windowMs: 60 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { mensaje },
});
const limiteContacto = limite(5, 'Recibimos varias solicitudes desde esta conexión. Intente más tarde.');
const limitePostulacion = limite(5, 'Recibimos varias postulaciones desde esta conexión. Intente más tarde.');
const limiteArchivo = limite(10, 'Recibimos varios archivos desde esta conexión. Intente más tarde.');
const limiteCotizar = limite(300, 'Demasiadas consultas desde esta conexión. Intente más tarde.');

const LIMITE_CV = '5mb';
const PDF = Buffer.from('%PDF-');

// Siempre se revalida: con max-age, un video recién subido tardaba en aparecer.
rutas.get('/portal', async (_req, res) => {
  const [plan, servicios, modulos, configuracion, paises, colaboradores, grupos, portal, peregrinaciones] = await Promise.all([
    pool.query('SELECT empresa.f_portal_plan() AS datos'),
    pool.query('SELECT empresa.f_portal_servicios() AS datos'),
    pool.query('SELECT id, titulo, descripcion, imagen, estado, incluido_base, precio_mensual, funciones FROM empresa.f_portal_modulos()'),
    pool.query('SELECT parametricas.f_portal_configuracion() AS datos'),
    pool.query('SELECT * FROM empresa.f_portal_paises()'),
    pool.query('SELECT empresa.f_portal_colaboradores() AS datos'),
    pool.query('SELECT empresa.f_portal_grupos() AS datos'),
    pool.query('SELECT empresa.f_quienes_somos() AS q, empresa.f_redes_empresa() AS r, empresa.f_videos_portal() AS v, empresa.f_imagenes_portal() AS i'),
    // Peregrinaciones no es un módulo del plan, pero el portal lo presenta como una tarjeta más.
    pool.query("SELECT id, titulo, descripcion, imagen, estado, funciones FROM empresa.f_portal_modulos(true) WHERE codigo = 'PEREGRINACIONES'"),
  ]);
  res.set('Cache-Control', 'no-cache');
  res.json({
    plan: plan.rows[0].datos,
    servicios: servicios.rows[0].datos,
    modulos: modulos.rows,
    configuracion: configuracion.rows[0].datos,
    paises: paises.rows,
    colaboradores: colaboradores.rows[0].datos,
    grupos: grupos.rows[0].datos,
    quienes: { titulo: portal.rows[0].q?.titulo, resumen: portal.rows[0].q?.resumen },
    redes: portal.rows[0].r,
    peregrinaciones: peregrinaciones.rows[0] ?? null,
    videos: await videosConArchivo(portal.rows[0].v),
    imagenes: await imagenesConArchivo(portal.rows[0].i),
  });
});

// Fotos del portal por lugar, para las páginas que no piden /portal (el inicio de sesión).
rutas.get('/imagenes', async (_req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_imagenes_portal() AS i');
  res.set('Cache-Control', 'no-cache').json(await imagenesConArchivo(rows[0].i));
});

// El archivo de una foto subida: el nombre es al azar y no cambia, así que se puede guardar en caché.
rutas.get('/imagenes/:archivo', (req, res, next) => {
  if (!NOMBRE_IMAGEN.test(req.params.archivo)) throw new ErrorApi(404, 'Foto no encontrada');
  res.sendFile(req.params.archivo, { root: DIR_IMAGENES, maxAge: '30d', immutable: true }, (e) => {
    if (e && !res.headersSent) next(e.code === 'ENOENT' || e.status === 404 ? new ErrorApi(404, 'Foto no encontrada') : e);
  });
});

// Videos del portal. Express atiende los pedidos por partes (Range) que usa el reproductor para avanzar sin bajar todo.
// El nombre es al azar y no cambia, así que se puede guardar en caché.
rutas.get('/videos/:archivo', (req, res, next) => {
  if (!NOMBRE_VIDEO.test(req.params.archivo)) throw new ErrorApi(404, 'Video no encontrado');
  res.sendFile(req.params.archivo, { root: DIR_VIDEOS, maxAge: '30d', immutable: true }, (e) => {
    if (e && !res.headersSent) next(e.code === 'ENOENT' || e.status === 404 ? new ErrorApi(404, 'Video no encontrado') : e);
  });
});

// Avisos de la empresa para la página pública, vigentes. Lo leído lo recuerda el navegador.
rutas.get('/avisos', async (_req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_avisos_publicos() AS a');
  res.set('Cache-Control', 'no-cache').json(rows[0].a);
});

// Qué es Párroco Control: el texto que la empresa edita en Sistema > Portal, con sus redes.
rutas.get('/quienes-somos', async (_req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_quienes_somos() AS q, empresa.f_redes_empresa() AS r');
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ ...rows[0].q, redes: rows[0].r });
});

rutas.get('/privacidad', async (_req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_privacidad_publica() AS datos');
  if (!rows[0].datos) throw new ErrorApi(404, 'La política de privacidad todavía no está publicada');
  res.set('Cache-Control', 'public, max-age=300');
  res.json(rows[0].datos);
});

// ---------------------------------------------------------------- página de cada parroquia
const slug = (v) => String(v ?? '').toLowerCase().slice(0, 60);

// Directorio de parroquias del portal.
rutas.get('/directorio', async (req, res) => {
  const { rows } = await pool.query('SELECT web.f_directorio($1, $2) AS d', [String(req.query.texto ?? '').slice(0, 80), Number(req.query.diocesis) || null]);
  res.json(rows[0].d);
});

// Con la suscripción suspendida la página no muestra nada de la parroquia ni recibe pedidos: responde 423 con el
// aviso, y la página pública lo muestra en lugar de los datos.
rutas.use('/p/:slug', async (req, _res, next) => {
  const { rows: [{ nombre }] } = await pool.query('SELECT web.f_pagina_suspendida($1) AS nombre', [slug(req.params.slug)]);
  if (nombre) throw new ErrorApi(423, `${nombre} tiene la cuenta suspendida, por eso su página no está disponible por ahora`);
  next();
});

rutas.get('/p/:slug', async (req, res) => {
  const { rows } = await pool.query('SELECT web.f_pagina_publica($1) AS datos, web.f_pagina_publica_extra($1) AS extra, web.f_preparacion_publica($1) AS preparacion',
    [slug(req.params.slug)]);
  if (!rows[0].datos) throw new ErrorApi(404, 'No encontramos la página de esta parroquia');
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ ...rows[0].datos, ...rows[0].extra, preparacion: rows[0].preparacion });
});

// Foto de la parroquia o de una galería publicada.
rutas.get('/p/:slug/fotos/:id', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT * FROM web.f_foto_publica($1, $2)', [slug(req.params.slug), Number(req.params.id) || 0]);
  if (!f) throw new ErrorApi(404, 'No encontramos la foto');
  res.set({ 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.send(await leerArchivo(['web', 'fotos', f.id_parroquia], f.archivo));
});

// Foto de un templo o capilla (la que se cargó en Templos y capillas), para «Dónde estamos».
rutas.get('/p/:slug/templos/fotos/:id', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT * FROM web.f_foto_templo($1, $2)', [slug(req.params.slug), Number(req.params.id) || 0]);
  if (!f) throw new ErrorApi(404, 'No encontramos la foto');
  res.set({ 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.send(await leerArchivo(['bienes', f.id_parroquia, 'fotos'], f.archivo));
});

// QR de la cuenta en que se pagan las ofrendas de las intenciones.
rutas.get('/p/:slug/qr-ofrenda', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT * FROM web.f_qr_ofrenda($1)', [slug(req.params.slug)]);
  if (!f) throw new ErrorApi(404, 'No encontramos el QR');
  const bytes = await leerArchivo(['contabilidad', f.id_parroquia, 'qr'], f.archivo);
  res.set({ 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
  res.send(bytes);
});

// Misas y horas ocupadas de un templo en una fecha; con hora o misa, dice si está libre.
const limiteDisponibilidad = limite(600, 'Demasiadas consultas desde esta conexión. Intente más tarde.');
rutas.get('/p/:slug/disponibilidad', limiteDisponibilidad, async (req, res) => {
  const t = (v, n) => String(v ?? '').slice(0, n);
  const datos = { id_templo: t(req.query.templo, 12), fecha: t(req.query.fecha, 10), hora: t(req.query.hora, 5), id_misa: t(req.query.misa, 12), sacramento: t(req.query.sacramento, 12) };
  const { rows } = await pool.query('SELECT web.f_disponibilidad($1, $2) AS d', [slug(req.params.slug), datos]);
  if (!rows[0].d) throw new ErrorApi(404, 'Esta parroquia no recibe pedidos en línea');
  if (rows[0].d.mensaje) throw new ErrorApi(400, rows[0].d.mensaje);
  res.set('Cache-Control', 'no-store').json(rows[0].d);
});

// Pedido de sacramento o de intención. Los nombres se cifran con la clave de la parroquia.
const limitePedido = limite(8, 'Recibimos varios pedidos desde esta conexión. Intente más tarde.');
rutas.post('/p/:slug/pedido', limitePedido, async (req, res) => {
  if (req.body?.sitio_web) return res.json({ mensaje: 'Recibimos su pedido. La parroquia se comunicará con usted.' });
  const r = await conClave(async (c) => (await c.query('SELECT web.f_enviar_pedido($1, $2, $3) AS r', [slug(req.params.slug), req.body ?? {}, req.ip ?? null])).rows[0].r);
  if (!r.correcto) throw new ErrorApi(r.ocupado ? 409 : 400, r.mensaje);
  if (r.aviso.correo_parroquia) avisarSolicitudSacramento(r.aviso).catch((e) => console.error('Aviso de pedido de la página:', e.message));
  res.json({ mensaje: r.mensaje, codigo: r.codigo });
});

// Reserva de cupo en un grupo de catequesis para una o varias personas; la parroquia la confirma.
rutas.post('/p/:slug/catequesis/reserva', limitePedido, async (req, res) => {
  if (req.body?.sitio_web) return res.json({ mensaje: 'Recibimos su reserva. La parroquia la confirmará y se comunicará con usted.' });
  const r = await conClave(async (c) => (await c.query('SELECT web.f_reservar_catequesis($1, $2, $3) AS r', [slug(req.params.slug), req.body ?? {}, req.ip ?? null])).rows[0].r);
  if (!r.correcto) throw new ErrorApi(r.lleno ? 409 : 400, r.mensaje);
  if (r.aviso.correo_parroquia) avisarReservaCatequesis(r.aviso).catch((e) => console.error('Aviso de reserva de catequesis:', e.message));
  res.json({ mensaje: r.mensaje, codigo: r.codigo });
});

// Foto o PDF del comprobante del pago por QR, dentro de la hora siguiente al pedido.
rutas.post('/p/:slug/pedido/:codigo/comprobante', limiteArchivo, express.raw({ type: () => true, limit: '2mb' }), async (req, res) => {
  const codigoPedido = String(req.params.codigo ?? '').toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(codigoPedido)) throw new ErrorApi(404, 'No encontramos el pedido');
  const { rows: [w] } = await pool.query('SELECT id_parroquia FROM web.paginas WHERE slug = $1', [slug(req.params.slug)]);
  if (!w) throw new ErrorApi(404, 'No encontramos el pedido');
  const a = await guardarArchivo(req.body, ['jpg', 'png', 'webp', 'pdf'], ['web', 'comprobantes', w.id_parroquia]);
  try {
    const { rows: [f] } = await pool.query('SELECT web.f_comprobante_pedido($1, $2, $3, $4) AS r', [slug(req.params.slug), codigoPedido, a.nombre, a.tipo]);
    if (f.r.error) throw new ErrorApi(400, f.r.error);
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  res.json({ mensaje: 'Comprobante recibido' });
});

rutas.get('/p/:slug/qr/:id', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT * FROM web.f_qr_publico($1, $2)', [slug(req.params.slug), Number(req.params.id) || 0]);
  if (!f) throw new ErrorApi(404, 'No encontramos el QR');
  const bytes = await leerArchivo(['contabilidad', f.id_parroquia, 'qr'], f.archivo);
  res.set({ 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
  res.send(bytes);
});

const limiteSacramento = limite(5, 'Recibimos varias solicitudes desde esta conexión. Intente más tarde.');
// Imagen de un aviso que se está mostrando en la página de la parroquia.
rutas.get('/p/:slug/avisos/:id/foto', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM web.f_foto_aviso($1, $2)', [slug(req.params.slug), Number(req.params.id) || 0]);
  if (!rows[0]) throw new ErrorApi(404, 'No encontramos la imagen');
  res.set('Cache-Control', 'public, max-age=3600');
  res.type(rows[0].tipo).send(await leerArchivo(['web', 'avisos'], rows[0].archivo));
});

// Foto de una publicación de redes que se está mostrando en la portada.
rutas.get('/p/:slug/publicaciones/:id/foto', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM web.f_foto_publicacion($1, $2)', [slug(req.params.slug), Number(req.params.id) || 0]);
  if (!rows[0]) throw new ErrorApi(404, 'No encontramos la foto');
  res.set('Cache-Control', 'public, max-age=3600');
  res.type(rows[0].tipo).send(await leerArchivo(['web', 'publicaciones'], rows[0].archivo));
});

rutas.post('/p/:slug/solicitud', limiteSacramento, async (req, res) => {
  if (req.body?.sitio_web) return res.json({ mensaje: 'Recibimos su solicitud. La parroquia se comunicará con usted.' });
  // El nombre se cifra con la clave de la parroquia: la clave maestra se fija sólo para esta transacción.
  const cliente = await pool.connect();
  let r;
  try {
    await cliente.query('BEGIN');
    await cliente.query(`SELECT set_config('pc.clave_maestra', $1, true)`, [env.claveMaestra]);
    ({ rows: [{ r }] } = await cliente.query('SELECT web.f_enviar_solicitud($1, $2, $3) AS r', [slug(req.params.slug), req.body ?? {}, req.ip ?? null]));
    await cliente.query('COMMIT');
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
  if (!r.correcto) throw new ErrorApi(400, r.mensaje);
  if (r.aviso.correo_parroquia) avisarSolicitudSacramento(r.aviso).catch((e) => console.error('Aviso de solicitud de sacramento:', e.message));
  res.json({ mensaje: r.mensaje });
});

// ---------------------------------------------------------------- campañas
// Transacción sin usuario con la clave maestra, para cifrar o descifrar nombres con la clave de la parroquia.
const conClave = async (fn) => {
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    await cliente.query(`SELECT set_config('pc.clave_maestra', $1, true)`, [env.claveMaestra]);
    const r = await fn(cliente);
    await cliente.query('COMMIT');
    return r;
  } catch (e) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    cliente.release();
  }
};
const codigo = (v) => String(v ?? '').toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 48);
const registrar = (e) => console.error('Correo de campañas:', e.message);
const registrarViaje = (e) => console.error('Correo de peregrinaciones:', e.message);
const limiteReserva = limite(15, 'Recibimos varias reservas desde esta conexión. Intente más tarde.');
const limiteOfrecerse = limite(5, 'Recibimos varios ofrecimientos desde esta conexión. Intente más tarde.');

rutas.get('/p/:slug/campanas/:id', async (req, res) => {
  const datos = await conClave(async (c) => (await c.query('SELECT campanas.f_campana_publica($1, $2) AS d', [slug(req.params.slug), Number(req.params.id) || 0])).rows[0].d);
  if (!datos) throw new ErrorApi(404, 'No encontramos la campaña');
  res.set('Cache-Control', 'no-store');
  res.json(datos);
});

rutas.get('/p/:slug/campanas/:id/qr/:cuenta', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT * FROM campanas.f_qr_publico($1, $2, $3)', [slug(req.params.slug), Number(req.params.id) || 0, Number(req.params.cuenta) || 0]);
  if (!f) throw new ErrorApi(404, 'No encontramos el QR');
  const bytes = await leerArchivo(['contabilidad', f.id_parroquia, 'qr'], f.archivo);
  res.set({ 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
  res.send(bytes);
});

rutas.post('/p/:slug/campanas/reservar', limiteReserva, async (req, res) => {
  if (req.body?.sitio_web) return res.json({ mensaje: 'Reservado' });
  const { r, tickets } = await conClave(async (c) => {
    // Un carrito (items) o, como antes, una sola compra: todo se reserva como un pedido.
    const { items, ...datos } = req.body ?? {};
    const pedido = { ...datos, items: Array.isArray(items) ? items : [{ id_oferta: datos.id_oferta, cantidad: datos.cantidad, numeros: datos.numeros }] };
    const [{ r: x }] = (await c.query('SELECT campanas.f_reservar_pedido($1, $2, $3) AS r', [slug(req.params.slug), pedido, req.ip ?? null])).rows;
    const t = x.correcto && x.aviso.estado === 'CONFIRMADA' ? (await c.query('SELECT campanas.f_tickets_pedido($1) AS t', [x.aviso.codigo])).rows[0].t : null;
    return { r: x, tickets: t };
  });
  if (!r.correcto) throw new ErrorApi(400, r.mensaje);
  if (r.aviso.estado === 'CONFIRMADA') avisarCompra(r.aviso, tickets).catch(registrar);
  else avisarReserva(r.aviso).catch(registrar);
  res.json({ mensaje: r.mensaje, codigo: r.aviso.codigo });
});

rutas.get('/compras/:codigo', async (req, res) => {
  const datos = await conClave(async (c) => (await c.query('SELECT campanas.f_pedido_publico($1) AS d', [codigo(req.params.codigo)])).rows[0].d);
  if (!datos) throw new ErrorApi(404, 'No encontramos la compra');
  res.set('Cache-Control', 'no-store');
  res.json(datos);
});

rutas.post('/compras/:codigo/comprobante', limiteArchivo, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], ['campanas', 'comprobantes']);
  let r;
  try {
    r = await conClave(async (c) => (await c.query('SELECT campanas.f_asociar_comprobante_pedido($1, $2, $3) AS r', [codigo(req.params.codigo), a.nombre, a.tipo])).rows[0].r);
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  if (r.antes) await borrarArchivo(carpeta('campanas', 'comprobantes', r.antes));
  if (r.aviso.correo_parroquia) avisarComprobanteCompra(r.aviso).catch(registrar);
  res.json({ mensaje: 'Comprobante recibido: la parroquia confirmará su pago' });
});

rutas.get('/compras/:codigo/tickets', async (req, res) => {
  const t = await conClave(async (c) => (await c.query('SELECT campanas.f_tickets_pedido($1) AS t', [codigo(req.params.codigo)])).rows[0].t);
  if (!t) throw new ErrorApi(404, 'La compra todavía no está confirmada');
  enviarArchivo(res, Buffer.from(await ticketsPdf(t)), 'application/pdf', 'tickets.pdf');
});

rutas.get('/p/:slug/oficios', async (req, res) => {
  res.json({ datos: (await pool.query('SELECT campanas.f_oficios_publicos($1) AS d', [slug(req.params.slug)])).rows[0].d });
});

rutas.post('/p/:slug/ofrecerse', limiteOfrecerse, async (req, res) => {
  if (req.body?.sitio_web) return res.json({ mensaje: 'Gracias' });
  const r = await conClave(async (c) => (await c.query('SELECT campanas.f_ofrecerse($1, $2, $3) AS r', [slug(req.params.slug), req.body ?? {}, req.ip ?? null])).rows[0].r);
  if (!r.correcto) throw new ErrorApi(400, r.mensaje);
  res.json({ mensaje: r.mensaje });
});

rutas.get('/diocesis', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM empresa.f_portal_diocesis($1)', [Number(req.query.pais) || 0]);
  res.json({ datos: rows });
});

rutas.get('/sedes', async (req, res) => {
  const { rows } = await pool.query('SELECT id, nombre, etiqueta FROM parametricas.f_directorio_sedes($1, $2) LIMIT 50', [String(req.query.buscar ?? '').slice(0, 80), Number(req.query.circunscripcion) || 0]);
  res.json({ datos: rows });
});

rutas.get('/territorios', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM parametricas.f_buscar_territorio($1, 50, NULL)', [String(req.query.buscar ?? '').slice(0, 80)]);
  res.json({ datos: rows });
});

rutas.get('/promocion', async (req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_promocion_vigente($1) AS datos', [Number(req.query.circunscripcion) || 0]);
  res.json(rows[0].datos ?? {});
});

rutas.post('/cotizar', limiteCotizar, async (req, res) => {
  const entero = (v) => Math.min(Math.max(Number.parseInt(v, 10) || 1, 1), 500);
  const modulos = (Array.isArray(req.body.modulos) ? req.body.modulos : []).map(Number).filter(Number.isInteger).slice(0, 50);
  const { rows } = await pool.query('SELECT empresa.f_cotizar_plan($1, $2, $3, $4) AS datos', [entero(req.body.parroquias), entero(req.body.templos), entero(req.body.usuarios), modulos]);
  res.json(rows[0].datos);
});

rutas.post('/contacto', limiteContacto, async (req, res) => {
  const datos = { ...req.body, ip: req.ip };
  // Campo oculto: sólo lo llenan los robots. Se responde igual para no darles pistas.
  if (datos.sitio_web) return res.json({ mensaje: 'Recibimos su solicitud. Le escribiremos pronto.' });

  const { rows } = await pool.query('CALL empresa.p_registrar_solicitud($1)', [JSON.stringify(datos)]);
  if (!rows[0].correcto) throw new ErrorApi(400, rows[0].notificacion);
  // La solicitud ya quedó guardada: un fallo del correo no debe rechazarla.
  const donde = datos.tipo === 'PEREGRINACIONES'
    ? `Peregrinaciones para ${datos.grupo_nombre ?? datos.grupo_nuevo ?? 'un movimiento'}`
    : (datos.parroquias ?? []).map((p) => p.nombre).join(', ');
  avisarSolicitud({ ...datos, parroquia: donde }).catch((e) => console.error('Aviso de solicitud:', e.message));
  res.json({ mensaje: rows[0].notificacion });
});

// Soporte: quién atiende ahora, por tema, y la consulta que se deja fuera de horario.
rutas.get('/soporte', async (_req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_soporte_publico() AS datos');
  res.set('Cache-Control', 'no-store');
  res.json({ temas: rows[0].datos });
});

const limiteConsulta = limite(5, 'Recibimos varias consultas desde esta conexión. Intente más tarde.');
rutas.post('/soporte/consulta', limiteConsulta, async (req, res) => {
  if (req.body?.sitio_web) return res.json({ mensaje: 'Recibimos su consulta. Le responderemos en el próximo horario de atención.' });
  const { rows } = await pool.query('CALL empresa.p_registrar_consulta_soporte($1)', [JSON.stringify({ ...req.body, ip: req.ip })]);
  if (!rows[0].correcto) throw new ErrorApi(400, rows[0].notificacion);
  avisarConsultaSoporte(req.body).catch((e) => console.error('Aviso de consulta de soporte:', e.message));
  res.json({ mensaje: rows[0].notificacion });
});

// Centro de ayuda: sólo los artículos públicos. El voto se cuenta una vez por conexión (se guarda su huella, no la IP).
const limiteCentroAyuda = limite(600, 'Demasiadas consultas desde esta conexión. Intente más tarde.');
const claveConexion = (req) => `ip:${hashToken(req.ip).slice(0, 40)}`;
rutas.get('/ayuda', limiteCentroAyuda, async (req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_ayuda($1, NULL, true, $2) AS d', [String(req.query.texto ?? '').slice(0, 120), req.query.registrar === '1']);
  res.json(rows[0].d);
});
rutas.get('/ayuda/:id', limiteCentroAyuda, async (req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_ayuda_articulo($1, true, $2) AS d', [Number(req.params.id) || 0, claveConexion(req)]);
  if (!rows[0].d) throw new ErrorApi(404, 'No encontramos el artículo');
  res.json(rows[0].d);
});
rutas.post('/ayuda/:id/voto', limiteCentroAyuda, async (req, res) => {
  const datos = { id: Number(req.params.id) || 0, util: req.body?.util === true, clave: claveConexion(req), publico: true };
  const { rows } = await pool.query('CALL empresa.p_votar_ayuda($1)', [JSON.stringify(datos)]);
  if (!rows[0].correcto) throw new ErrorApi(400, rows[0].notificacion);
  res.json({ mensaje: rows[0].notificacion });
});

// Seguimiento de un ticket de quien no tiene cuenta, con el enlace privado del último correo.
const limiteSeguimiento = limite(120, 'Demasiadas consultas desde esta conexión. Intente más tarde.');
rutas.get('/soporte/seguimiento/:token', limiteSeguimiento, async (req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_ticket_portal($1) AS d', [hashToken(req.params.token)]);
  if (!rows[0].d) throw new ErrorApi(404, 'El enlace venció o no es válido: use el del último correo que le enviamos');
  res.set('Cache-Control', 'no-store');
  res.json(rows[0].d);
});
rutas.post('/soporte/seguimiento/:token', limiteSeguimiento, async (req, res) => {
  const hash = hashToken(req.params.token);
  const { rows } = await pool.query('CALL empresa.p_ticket_portal($1)', [JSON.stringify({ ...req.body, token_hash: hash })]);
  if (!rows[0].correcto) throw new ErrorApi(400, rows[0].notificacion);
  const { rows: info } = await pool.query('SELECT empresa.f_correo_ticket($1, $2) AS d', [rows[0].datoadicional, hash]);
  avisarCorreos(info[0].d, (t) => `/empresa/tickets/${t.id}`);
  res.json({ mensaje: rows[0].notificacion });
});
rutas.post('/soporte/seguimiento/:token/adjuntos', limiteArchivo, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const hash = hashToken(req.params.token);
  res.json(await subirAdjunto(req, async (datos) => {
    const { rows } = await pool.query('CALL empresa.p_registrar_adjunto_ticket($1)', [JSON.stringify({ ...datos, token_hash: hash })]);
    if (!rows[0].correcto) throw new ErrorApi(400, rows[0].notificacion);
    return { mensaje: rows[0].notificacion, id: rows[0].datoadicional };
  }));
});
rutas.get('/soporte/seguimiento/:token/adjuntos/:id', limiteSeguimiento, async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM empresa.f_adjunto_ticket($1, $2)', [Number(req.params.id) || 0, hashToken(req.params.token)]);
  await enviarAdjunto(res, rows[0]);
});

// Colaboradores: primero los datos, y con el token que se devuelve, el currículum.
rutas.post('/colaboradores', limitePostulacion, async (req, res) => {
  if (req.body.sitio_web) return res.json({ mensaje: 'Recibimos sus datos. Le avisaremos cuando los revisemos.' });
  const token = randomUUID();
  const { rows } = await pool.query('CALL empresa.p_registrar_colaborador($1)', [JSON.stringify({ ...req.body, ip: req.ip, cv_token: token })]);
  if (!rows[0].correcto) throw new ErrorApi(400, rows[0].notificacion);
  avisarSolicitud({ nombre: `${req.body.nombres} ${req.body.apellidos}`, correo: req.body.correo, telefono: req.body.celular, parroquia: 'Postulación de colaborador', mensaje: req.body.descripcion })
    .catch((e) => console.error('Aviso de colaborador:', e.message));
  res.json({ mensaje: rows[0].notificacion, id: rows[0].datoadicional, token });
});

rutas.post('/colaboradores/:id/cv', limiteArchivo, express.raw({ type: 'application/pdf', limit: LIMITE_CV }), async (req, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.subarray(0, PDF.length).equals(PDF)) throw new ErrorApi(400, 'Suba su currículum en PDF, de hasta 5 MB');
  const nombre = `${randomUUID()}.pdf`;
  const { rows } = await pool.query('SELECT empresa.f_asociar_cv($1, $2, $3) AS ok', [Number(req.params.id) || 0, String(req.get('X-Token') ?? ''), nombre]);
  if (!rows[0].ok) throw new ErrorApi(403, 'No se pudo asociar el archivo');
  const carpeta = path.join(env.archivosDir, 'colaboradores');
  await mkdir(carpeta, { recursive: true });
  await writeFile(path.join(carpeta, nombre), req.body);
  res.json({ mensaje: 'Currículum recibido' });
});

// ---------------------------------------------------------------- peregrinaciones
const codigoViaje = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const limiteInscripcion = limite(10, 'Recibimos varias inscripciones desde esta conexión. Intente más tarde.');
const entero = (v, max) => Math.min(Math.max(Number.parseInt(v, 10) || 0, 0), max);

// Tarifa del plan de peregrinaciones y, si se piden, lo que costaría un mes.
rutas.get('/peregrinaciones/tarifa', limiteCotizar, async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT empresa.f_tarifa_peregrinacion() AS tarifa, empresa.f_cotizar_peregrinacion($1, $2, $3) AS cotizacion',
    [entero(req.query.participantes, 100000), entero(req.query.organizadores, 10000), req.query.parroquia === 'true']);
  res.json(f);
});

rutas.get('/peregrinaciones/parroquias', limiteCotizar, async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT peregrinaciones.f_buscar_parroquias($1) AS d', [String(req.query.buscar ?? '').slice(0, 60)]);
  res.json({ datos: f.d });
});

rutas.get('/peregrinacion/:codigo', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT peregrinaciones.f_viaje_publico($1) AS d', [codigoViaje(req.params.codigo)]);
  if (!f.d) throw new ErrorApi(404, 'No encontramos el viaje');
  res.json(f.d);
});

rutas.post('/peregrinacion/:codigo/inscribir', limiteInscripcion, async (req, res) => {
  if (req.body?.sitio_web) return res.json({ mensaje: 'Recibimos su inscripción. Le avisaremos por correo cuando el organizador la acepte' });
  const r = await conClave(async (c) => (await c.query('SELECT peregrinaciones.f_preinscribir($1, $2, $3) AS r', [codigoViaje(req.params.codigo), req.body ?? {}, req.ip ?? null])).rows[0].r);
  avisarPreinscripcion(r).catch(registrarViaje);
  if (r.avisar?.length) avisarNuevaInscripcion(r.avisar, r).catch(registrarViaje);
  res.json({ mensaje: r.mensaje, codigo: r.codigo });
});

// ---------------------------------------------------------------- ayuda a un participante y becas
const token = (v) => String(v ?? '').toLowerCase().replace(/[^0-9a-f]/g, '').slice(0, 48);
const limiteAyuda = limite(10, 'Recibimos varias solicitudes desde esta conexión. Intente más tarde.');
const enviarQr = async (res, f) => {
  if (!f) throw new ErrorApi(404, 'La cuenta no tiene QR');
  const partes = f.contable ? ['contabilidad', f.id_parroquia, 'qr'] : ['peregrinaciones', f.id_parroquia, 'qr'];
  res.set('Cache-Control', 'private, max-age=300');
  enviarArchivo(res, await leerArchivo(partes, f.archivo), f.tipo, `qr.${f.archivo.split('.').pop()}`);
};

// Quien ayuda da el código del participante y su correo: recibe un enlace; la página no muestra nombres.
rutas.post('/peregrinacion/:codigo/ayuda', limiteAyuda, async (req, res) => {
  const mensaje = 'Le enviamos un correo con el nombre de la persona y cómo hacer su aporte';
  if (req.body?.sitio_web) return res.json({ mensaje });
  const r = await conClave(async (c) => (await c.query('SELECT peregrinaciones.f_iniciar_ayuda($1, $2, $3, $4) AS r',
    [codigoViaje(req.params.codigo), codigoViaje(req.body?.participante), String(req.body?.correo ?? '').slice(0, 200), req.ip ?? null])).rows[0].r);
  await avisarEnlaceAyuda(r);
  res.json({ mensaje: r.mensaje });
});

rutas.get('/peregrinacion/aporte/:token', async (req, res) => {
  const d = await conClave(async (c) => (await c.query('SELECT peregrinaciones.f_aporte_publico($1) AS d', [token(req.params.token)])).rows[0].d);
  if (!d) throw new ErrorApi(404, 'No encontramos ese enlace');
  res.set('Cache-Control', 'no-store');
  res.json(d);
});

rutas.get('/peregrinacion/aporte/:token/qr/:cuenta', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT * FROM peregrinaciones.f_qr_donacion($1, NULL, $2)', [token(req.params.token), Number(req.params.cuenta) || 0]);
  await enviarQr(res, f);
});

rutas.get('/peregrinacion/:codigo/becas/qr/:cuenta', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT * FROM peregrinaciones.f_qr_donacion(NULL, $1, $2)', [codigoViaje(req.params.codigo), Number(req.params.cuenta) || 0]);
  await enviarQr(res, f);
});

// Venta de entradas y rifas de las actividades del viaje.
rutas.get('/peregrinacion/:codigo/ventas/qr/:cuenta', async (req, res) => {
  const { rows: [f] } = await pool.query('SELECT * FROM peregrinaciones.f_qr_venta($1, $2)', [codigoViaje(req.params.codigo), Number(req.params.cuenta) || 0]);
  await enviarQr(res, f);
});

rutas.post('/peregrinacion/:codigo/ventas/reservar', limiteReserva, async (req, res) => {
  if (req.body?.sitio_web) return res.json({ mensaje: 'Reservado' });
  const { r, tickets } = await conClave(async (c) => {
    const [{ r: x }] = (await c.query('SELECT peregrinaciones.f_reservar_venta($1, $2, $3) AS r', [codigoViaje(req.params.codigo), req.body ?? {}, req.ip ?? null])).rows;
    const t = x.correcto && x.aviso.estado === 'CONFIRMADA' ? (await c.query('SELECT peregrinaciones.f_tickets_venta($1) AS t', [x.aviso.codigo])).rows[0].t : null;
    return { r: x, tickets: t };
  });
  if (!r.correcto) throw new ErrorApi(400, r.mensaje);
  if (r.aviso.estado === 'CONFIRMADA') avisarCompra(r.aviso, tickets).catch(registrarViaje);
  else avisarReserva(r.aviso).catch(registrarViaje);
  res.json({ mensaje: r.mensaje, codigo: r.aviso.codigo });
});

rutas.get('/peregrinacion/compra/:codigo', async (req, res) => {
  const datos = await conClave(async (c) => (await c.query('SELECT peregrinaciones.f_compra_publica($1) AS d', [codigo(req.params.codigo)])).rows[0].d);
  if (!datos) throw new ErrorApi(404, 'No encontramos la compra');
  res.set('Cache-Control', 'no-store');
  res.json(datos);
});

rutas.post('/peregrinacion/compra/:codigo/comprobante', limiteArchivo, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], ['peregrinaciones', 'ventas']);
  let r;
  try {
    r = await conClave(async (c) => (await c.query('SELECT peregrinaciones.f_comprobante_compra($1, $2, $3) AS r', [codigo(req.params.codigo), a.nombre, a.tipo])).rows[0].r);
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  if (r.antes) await borrarArchivo(carpeta('peregrinaciones', 'ventas', r.antes));
  if (r.aviso.correo_parroquia) avisarComprobanteCompra(r.aviso).catch(registrarViaje);
  res.json({ mensaje: 'Comprobante recibido: la organización confirmará su pago' });
});

rutas.get('/peregrinacion/compra/:codigo/tickets', async (req, res) => {
  const t = await conClave(async (c) => (await c.query('SELECT peregrinaciones.f_tickets_venta($1) AS t', [codigo(req.params.codigo)])).rows[0].t);
  if (!t) throw new ErrorApi(404, 'La compra todavía no está confirmada');
  enviarArchivo(res, Buffer.from(await ticketsPdf(t)), 'application/pdf', 'tickets.pdf');
});

// El comprobante llega crudo; los datos, en la dirección. Si la base lo rechaza, el archivo se borra.
const conComprobante = async (req, fn) => {
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], ['peregrinaciones', 'aportes']);
  const datos = { nombre: String(req.query.nombre ?? '').slice(0, 120), anonimo: req.query.anonimo === 'true', id_cuenta: Number(req.query.cuenta) || null,
    monto: String(req.query.monto ?? '').slice(0, 15), correo: String(req.query.correo ?? '').slice(0, 200), archivo: a.nombre, tipo: a.tipo };
  try {
    return await conClave((c) => fn(c, datos));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
};

rutas.post('/peregrinacion/aporte/:token', limiteArchivo, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const r = await conComprobante(req, async (c, d) => (await c.query('SELECT peregrinaciones.f_enviar_ayuda($1, $2) AS r', [token(req.params.token), d])).rows[0].r);
  avisarAporteRecibido(r).catch(registrarViaje);
  res.json({ mensaje: r.mensaje });
});

rutas.post('/peregrinacion/:codigo/becas', limiteArchivo, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const r = await conComprobante(req, async (c, d) => (await c.query('SELECT peregrinaciones.f_donar_becas($1, $2, $3) AS r', [codigoViaje(req.params.codigo), d, req.ip ?? null])).rows[0].r);
  avisarAporteRecibido(r).catch(registrarViaje);
  res.json({ mensaje: r.mensaje });
});

// ---------------------------------------------------------------- donaciones al proyecto
// Quien apoya deposita al QR de la cuenta elegida por la empresa y sube el comprobante. Recibe un enlace privado para
// seguir su donación y descargar la constancia cuando se confirme; el enlace no se guarda, sólo su huella.
const limiteDonacion = limite(5, 'Recibimos varias donaciones desde esta conexión. Intente más tarde.');
const limiteSeguimientoDonacion = limite(120, 'Demasiadas consultas desde esta conexión. Intente más tarde.');
const rutaDonacion = (t) => `/donacion/${t}`;
const token64 = (v) => String(v ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

rutas.get('/donaciones', async (_req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_donaciones_publico() AS d');
  res.set('Cache-Control', 'no-store');
  res.json({ donaciones: rows[0].d });
});

rutas.get('/donaciones/qr', async (_req, res) => {
  const { rows } = await pool.query('SELECT * FROM empresa.f_qr_donacion()');
  if (!rows[0]) throw new ErrorApi(404, 'Por ahora no estamos recibiendo donaciones');
  res.set('Cache-Control', 'public, max-age=300');
  res.type(rows[0].tipo).send(await leerArchivo(['suscripciones', 'qr'], rows[0].archivo));
});

rutas.post('/donaciones', limiteDonacion, express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], ['donaciones']);
  const t = randomBytes(24).toString('base64url');
  const datos = { monto: String(req.query.monto ?? '').slice(0, 15), nombre: String(req.query.nombre ?? '').slice(0, 200), correo: String(req.query.correo ?? '').slice(0, 250),
    archivo: a.nombre, tipo: a.tipo, token_hash: hashToken(t), ip: req.ip ?? '' };
  let r;
  try {
    r = (await pool.query('SELECT empresa.f_registrar_donacion($1) AS r', [datos])).rows[0].r;
    if (r.error) throw new ErrorApi(400, r.error);
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
  avisarDonacionRecibida(r, rutaDonacion(t)).catch((e) => console.error('Aviso de donación:', e.message));
  res.json({ mensaje: r.mensaje, enlace: rutaDonacion(t) });
});

rutas.get('/donaciones/seguimiento/:token', limiteSeguimientoDonacion, async (req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_donacion_seguimiento($1) AS d', [hashToken(token64(req.params.token))]);
  if (!rows[0].d) throw new ErrorApi(404, 'El enlace no es válido');
  res.set('Cache-Control', 'no-store');
  res.json(rows[0].d);
});

rutas.get('/donaciones/seguimiento/:token/constancia', limiteSeguimientoDonacion, async (req, res) => {
  const { rows } = await pool.query('SELECT empresa.f_constancia_donacion(NULL, $1) AS d', [hashToken(token64(req.params.token))]);
  if (!rows[0].d) throw new ErrorApi(404, 'La constancia estará disponible cuando confirmemos la donación');
  enviarArchivo(res, Buffer.from(await constanciaDonacionPdf(rows[0].d)), 'application/pdf', `constancia-${rows[0].d.numero}.pdf`);
});
