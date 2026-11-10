// Tickets de soporte: los del personal de la parroquia o del movimiento y los que atiende soporte.
import { createHash, randomBytes } from 'node:crypto';
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar } from '../middlewares/autenticar.js';
import { borrarArchivo, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { avisarTicket } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';

export const rutas = Router();
rutas.use(autenticar);

const id = (v) => Number(v) || 0;
const crudo = express.raw({ type: () => true, limit: '5mb' });
export const CARPETA_ADJUNTOS = ['soporte', 'adjuntos'];
export const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');

// Envía los avisos por correo de la última acción. Un fallo del correo no deshace lo hecho.
export const avisarCorreos = (info, rutaPara) => {
  if (!info) return;
  for (const d of info.destinos ?? []) {
    avisarTicket(d.correo, d.nombre, info, rutaPara(info)).catch((e) => console.error(`Aviso del ticket ${info.codigo}:`, e.message));
  }
};

// Guarda el archivo y lo registra como pendiente de enviar; si la base lo rechaza, se borra.
export const subirAdjunto = async (req, registrar) => {
  const nombre = String(req.query.nombre ?? '').slice(0, 160);
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], CARPETA_ADJUNTOS);
  try {
    return await registrar({ archivo: a.nombre, tipo: a.tipo, nombre, tamano: req.body.length });
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
};

export const enviarAdjunto = async (res, f) => {
  if (!f) throw new ErrorApi(404, 'No encontramos el archivo');
  enviarArchivo(res, await leerArchivo(CARPETA_ADJUNTOS, f.archivo), f.tipo, f.nombre.replace(/[^\w.\- ]+/g, '_'));
};

const uno = async (req, sql, valores = []) => (await enContexto(req.ctx, (c) => filas(c, sql, valores)))[0]?.d ?? null;

// ---------------------------------------------------------------- personal de la parroquia
rutas.get('/tickets', async (req, res) => res.json(await uno(req, 'SELECT empresa.f_mis_tickets() AS d')));
rutas.get('/tickets/:id', async (req, res) => {
  const d = await uno(req, 'SELECT empresa.f_ticket($1) AS d', [id(req.params.id)]);
  if (!d) throw new ErrorApi(404, 'No encontramos el ticket');
  res.json(d);
});
rutas.post('/tickets', async (req, res) => {
  const { r, info } = await enContexto(req.ctx, async (c) => {
    const r = await gestionar(c, 'empresa.p_gestion_mi_ticket', req.body);
    const [x] = await filas(c, 'SELECT empresa.f_correo_ticket($1) AS d', [r.id]);
    return { r, info: x.d };
  });
  avisarCorreos(info, (t) => `/empresa/tickets/${t.id}`);
  res.json(r);
});

// ---------------------------------------------------------------- adjuntos (personal y soporte)
rutas.post('/adjuntos', crudo, async (req, res) => {
  res.json(await subirAdjunto(req, (datos) => enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_registrar_adjunto_ticket', datos))));
});
rutas.get('/adjuntos/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_adjunto_ticket($1, NULL)', [id(req.params.id)]));
  await enviarAdjunto(res, f);
});

// ---------------------------------------------------------------- soporte
rutas.get('/admin/tickets', async (req, res) => res.json(await uno(req, 'SELECT empresa.f_tickets_admin() AS d')));
rutas.get('/admin/tickets/:id', async (req, res) => {
  const d = await uno(req, 'SELECT empresa.f_ticket_admin($1) AS d', [id(req.params.id)]);
  if (!d) throw new ErrorApi(404, 'No encontramos el ticket');
  res.json(d);
});
rutas.post('/admin/tickets', async (req, res) => {
  // Cada respuesta a una persona sin cuenta lleva un enlace nuevo: sólo su huella queda en la base.
  const token = randomBytes(24).toString('base64url');
  const datos = { ...req.body, token_hash: hashToken(token) };
  const { r, info } = await enContexto(req.ctx, async (c) => {
    const r = await gestionar(c, 'empresa.p_gestion_ticket_soporte', datos);
    if (req.body.transaccion !== 'RESPONDER_TICKET') return { r, info: null };
    const [x] = await filas(c, 'SELECT empresa.f_correo_ticket($1) AS d', [r.id]);
    return { r, info: x.d };
  });
  avisarCorreos(info, (t) => (t.origen === 'PORTAL' ? `/soporte/seguimiento/${token}` : `/ayuda/tickets/${t.id}`));
  res.json(r);
});
