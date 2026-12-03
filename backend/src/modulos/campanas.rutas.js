// Campañas, entradas y rifas, y bolsa de profesionales (módulo adicional "Actividades y campañas").
// La compra en línea y la página de cada campaña están en publico.rutas.js.
import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { enviarArchivo, leerArchivo } from '../utils/archivos.js';
import { avisarGanador, avisarRechazoCompra, enviarTickets } from '../utils/correo.js';
import { comprobantePdf, opcionesRecibo } from '../utils/comprobantePdf.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { datosImpresion } from '../utils/impresion.js';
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

// Entrega de comida y productos: escaneado un ticket, el pedido entero pasa a «en proceso» o a «entregado».
rutas.post('/tickets/entregar', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'campanas.p_entregar_pedido', req.body)));
});

// El aviso de un pedido y, si quedó confirmado, sus tickets para el correo.
const avisoPedido = async (c, idPedido) => {
  const [{ d }] = await filas(c, 'SELECT campanas.f_aviso_pedido_ve($1) AS d', [idPedido]);
  const [{ t }] = d?.estado === 'CONFIRMADA' ? await filas(c, 'SELECT campanas.f_tickets_pedido($1) AS t', [d.codigo]) : [{ t: null }];
  return { aviso: d, tickets: t };
};

// Venta en la parroquia de un pedido de una o varias líneas (el carrito): un solo comprador, un solo pago y un recibo.
rutas.post('/pedidos', async (req, res) => {
  const { r, aviso, tickets } = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'campanas.p_vender_pedido', req.body);
    return { r: resultado, ...(await avisoPedido(c, resultado.id)) };
  });
  avisarCompra(aviso, tickets).catch(registrar);
  res.json(r);
});

// Confirmar, rechazar o anular un pedido entero.
rutas.post('/pedidos/accion', async (req, res) => {
  const { r, aviso, tickets } = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'campanas.p_gestion_pedido', req.body);
    return { r: resultado, ...(await avisoPedido(c, resultado.id)) };
  });
  if (req.body?.transaccion !== 'ANULAR_COMPRA') avisarCompra(aviso, tickets).catch(registrar);
  res.json(r);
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

// Recibo de una venta (confirmada o anulada): el de su pedido entero, en el tamaño que elija quien imprime.
rutas.get('/compras/:id/recibo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT campanas.f_recibo_compra($1) AS d', [id(req.params.id)]));
  if (!f.d) throw new ErrorApi(404, 'No encontramos esa venta o todavía no está confirmada');
  const bytes = await comprobantePdf(f.d, { ...opcionesRecibo(req.query), impresion: await datosImpresion(f.d.id_parroquia) });
  enviarArchivo(res, Buffer.from(bytes), 'application/pdf', `recibo-venta-${id(req.params.id)}.pdf`);
});

// Recibo y tickets de un pedido, por su número (al terminar una venta en la parroquia).
rutas.get('/pedidos/:id/recibo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT campanas.f_recibo_pedido($1) AS d', [id(req.params.id)]));
  if (!f.d) throw new ErrorApi(404, 'No encontramos esa venta o todavía no está confirmada');
  const bytes = await comprobantePdf(f.d, { ...opcionesRecibo(req.query), impresion: await datosImpresion(f.d.id_parroquia) });
  enviarArchivo(res, Buffer.from(bytes), 'application/pdf', `recibo-pedido-${id(req.params.id)}.pdf`);
});
rutas.get('/pedidos/:id/tickets', async (req, res) => {
  const { tickets } = await enContexto(req.ctx, (c) => avisoPedido(c, id(req.params.id)));
  if (!tickets) throw new ErrorApi(404, 'El pedido no está confirmado');
  enviarArchivo(res, Buffer.from(await ticketsPdf(tickets)), 'application/pdf', `tickets-pedido-${id(req.params.id)}.pdf`);
});

// Tickets del pedido de una compra confirmada (para reimprimir una venta en la parroquia).
rutas.get('/compras/:id/tickets', async (req, res) => {
  const t = await enContexto(req.ctx, async (c) => {
    // Las funciones comprueban que quien pide vea la campaña; la API no lee las tablas de campañas directamente.
    const [{ p }] = await filas(c, 'SELECT campanas.f_pedido_de_compra($1) AS p', [id(req.params.id)]);
    return p ? (await avisoPedido(c, p)).tickets : null;
  });
  if (!t) throw new ErrorApi(404, 'La compra no está confirmada');
  enviarArchivo(res, Buffer.from(await ticketsPdf(t)), 'application/pdf', `tickets-${id(req.params.id)}.pdf`);
});
