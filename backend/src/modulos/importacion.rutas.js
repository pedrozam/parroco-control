import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { escribir, plantilla } from '../utils/excelLibros.js';
import { enviarExcel, importarExcel, nombreArchivo, sacramento, XLSX } from '../utils/importarLibro.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT sacramentos.f_parametros_importacion() AS datos'));
  res.json(fila.datos);
});

rutas.get('/', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_listar_importaciones()')) });
});

rutas.get('/plantilla/:tipo', async (req, res) => {
  const { columnas, nombre } = await enContexto(req.ctx, (c) => sacramento(c, Number(req.params.tipo) || 0));
  enviarExcel(res, await plantilla(nombre, columnas), `plantilla-${nombreArchivo(nombre)}`);
});

rutas.get('/exportar/:tipo', async (req, res) => {
  const tipo = Number(req.params.tipo) || 0;
  const libro = Number(req.query.libro) || null;
  const { columnas, nombre, datos } = await enContexto(req.ctx, async (c) => {
    const s = await sacramento(c, tipo);
    await gestionar(c, 'sacramentos.p_gestion_importacion', { transaccion: 'EXPORTAR_LIBRO', tipo, id_libro: libro });
    return { ...s, datos: (await filas(c, 'SELECT f FROM sacramentos.f_exportar($1, $2) f', [tipo, libro])).map((x) => x.f) };
  });
  enviarExcel(res, await escribir(nombre, columnas, datos), `${nombreArchivo(nombre)}-${new Date().toISOString().slice(0, 10)}`);
});

rutas.post('/:tipo', express.raw({ type: XLSX, limit: '5mb' }), async (req, res) => {
  const tipo = Number(req.params.tipo) || 0;
  const archivo = decodeURIComponent(String(req.get('X-Archivo') ?? '').slice(0, 200));
  res.json(await importarExcel(req.ctx, {
    bytes: req.body,
    tipo,
    confirmarPartida: req.query.repetidas === '1',
    iniciar: async (c, n) => (await gestionar(c, 'sacramentos.p_gestion_importacion', { transaccion: 'INICIAR_IMPORTACION', tipo, filas: n, archivo })).id,
  }));
});
