// Campañas, entradas y rifas, y bolsa de profesionales (módulo adicional "Actividades y campañas").
// La compra en línea y la página de cada campaña están en publico.rutas.js.
import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { enviarArchivo, leerArchivo } from '../utils/archivos.js';
import { avisarGanador, avisarRechazoCompra, enviarTickets } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { ticketsPdf } from '../utils/ticketsPdf.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const id = (v) => Number(v) || 0;
const registrar = (e) => console.error('Correo de campañas:', e.message);

// Avisa al comprador lo que pasó con su compra. Corre aparte: un correo que falla no deshace la operación.
export const avisarCompra = async (aviso, tickets) => {
  if (!aviso?.correo) return;
  if (aviso.estado === 'CONFIRMADA' && tickets) await enviarTickets(aviso, Buffer.from(await ticketsPdf(tickets)));
  else if (aviso.estado === 'RECHAZADA') await avisarRechazoCompra(aviso);
};

rutas.get('/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT campanas.f_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a las campañas');
  res.json(f.datos);
});

rutas.get('/', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM campanas.f_listar()')) });
});

rutas.get('/bolsa', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT campanas.f_profesionales() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a la bolsa de profesionales');
  res.json(f.datos);
});

rutas.post('/bolsa', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'campanas.p_gestion_profesional', req.body)));
});

rutas.get('/tickets/:codigo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT campanas.f_ticket($1) AS datos', [String(req.params.codigo).slice(0, 48)]));
  if (!f.datos) throw new ErrorApi(404, 'No encontramos el ticket en una campaña a su cargo');
  res.json(f.datos);
});

rutas.post('/tickets/usar', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'campanas.p_usar_ticket', req.body)));
});

rutas.get('/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT campanas.f_campana($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No encontramos la campaña');
  res.json(f.datos);
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'campanas.p_gestion_campana', req.body)));
});

rutas.post('/ofertas', async (req, res) => {
  const { r, ganadores } = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'campanas.p_gestion_oferta', req.body);
    const avisos = req.body.transaccion === 'REGISTRAR_GANADORES'
      ? (await filas(c, 'SELECT campanas.f_avisos_ganadores($1) AS d', [resultado.id]))[0].d : [];
    return { r: resultado, ganadores: avisos };
  });
  for (const g of ganadores) avisarGanador(g).catch(registrar);
  res.json(r);
});

rutas.post('/compras', async (req, res) => {
  const { r, aviso, tickets } = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'campanas.p_gestion_compra', req.body);
    const [{ d }] = await filas(c, 'SELECT campanas.f_aviso_compra_ve($1) AS d', [resultado.id]);
    const [{ t }] = d?.estado === 'CONFIRMADA' ? await filas(c, 'SELECT campanas.f_tickets_compra($1) AS t', [d.codigo]) : [{ t: null }];
    return { r: resultado, aviso: d, tickets: t };
  });
  avisarCompra(aviso, tickets).catch(registrar);
  res.json(r);
});

rutas.get('/compras/:id/comprobante', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM campanas.f_comprobante($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'La compra no tiene comprobante');
  enviarArchivo(res, await leerArchivo(['campanas', 'comprobantes'], f.archivo), f.tipo, `comprobante-${id(req.params.id)}.${f.archivo.split('.').pop()}`);
});

// Tickets de una compra confirmada (para reimprimir una venta en la parroquia).
rutas.get('/compras/:id/tickets', async (req, res) => {
  const t = await enContexto(req.ctx, async (c) => {
    const [{ d }] = await filas(c, 'SELECT campanas.f_aviso_compra_ve($1) AS d', [id(req.params.id)]);
    const [{ v }] = await filas(c, 'SELECT campanas.f_ve((SELECT o.id_campana FROM campanas.compras k JOIN campanas.ofertas o ON o.id_oferta = k.id_oferta WHERE k.id_compra = $1)) AS v', [id(req.params.id)]);
    if (!d || !v) return null;
    return (await filas(c, 'SELECT campanas.f_tickets_compra($1) AS t', [d.codigo]))[0].t;
  });
  if (!t) throw new ErrorApi(404, 'La compra no está confirmada');
  enviarArchivo(res, Buffer.from(await ticketsPdf(t)), 'application/pdf', `tickets-${id(req.params.id)}.pdf`);
});
