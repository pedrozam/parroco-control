import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquiaTranscripcion, requiereRolEmpresa } from '../middlewares/autenticar.js';
import { enviarBienvenida } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { plantilla } from '../utils/excelLibros.js';
import { enviarExcel, importarExcel, nombreArchivo, sacramento, XLSX } from '../utils/importarLibro.js';
import { hashPassword, passwordTemporal } from '../utils/seguridad.js';

// Sirve a tres públicos: el párroco (en su parroquia), la empresa (sin parroquia) y el operador (en la
// parroquia del trabajo, con el perfil TRANSCRIPTOR). La base decide qué ve y qué puede hacer cada uno.
export const rutas = Router();
rutas.use(autenticar);

const empresa = requiereRolEmpresa('TRANSCRIPCION_EMPRESA');

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_parametros_transcripcion() AS datos'));
  res.json(fila.datos);
});

rutas.get('/cotizar', async (req, res) => {
  const n = Number(req.query.registros) || 0;
  if (n < 1 || n > 100000) throw new ErrorApi(422, 'Indique entre 1 y 100000 registros');
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_cotizar($1)', [n]));
  res.json(fila);
});

rutas.get('/', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_listar_transcripciones()')) });
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_transcripcion', req.body)));
});

// ---------------------------------------------------------------- empresa
rutas.get('/operadores', empresa, async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_listar_operadores()')) });
});

rutas.post('/operadores', empresa, async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (datos.transaccion === 'CREAR_OPERADOR') datos.password_hash = await hashPassword(temporal);
  res.json(await enContexto(req.ctx, async (c) => {
    const r = await gestionar(c, 'empresa.p_gestion_operador', datos);
    if (r.codigo === 201) await enviarBienvenida(datos.correo, datos.nombres, temporal);
    return r;
  }));
});

rutas.post('/tarifas', empresa, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_tarifa', req.body)));
});

// ---------------------------------------------------------------- operador
const delTrabajo = (t, columnas) => columnas.map((x) => (x.clave === 'libro' ? { ...x, opciones: t.libros.map((l) => l.numero) } : x));

const trabajo = async (c, id) => {
  const [t] = await filas(c, 'SELECT * FROM empresa.f_listar_transcripciones() WHERE id_trabajo = $1', [id]);
  if (!t) throw new ErrorApi(404, 'No encontramos ese trabajo');
  return t;
};

rutas.get('/:id/columnas', requiereParroquiaTranscripcion, async (req, res) => {
  res.json(await enContexto(req.ctx, async (c) => {
    const t = await trabajo(c, Number(req.params.id) || 0);
    const s = await sacramento(c, t.tipo);
    return { trabajo: t, nombre: s.nombre, columnas: delTrabajo(t, s.columnas) };
  }));
});

rutas.get('/:id/plantilla', requiereParroquiaTranscripcion, async (req, res) => {
  const { columnas, nombre } = await enContexto(req.ctx, async (c) => {
    const t = await trabajo(c, Number(req.params.id) || 0);
    const s = await sacramento(c, t.tipo);
    return { nombre: s.nombre, columnas: delTrabajo(t, s.columnas) };
  });
  enviarExcel(res, await plantilla(nombre, columnas), `plantilla-${nombreArchivo(nombre)}`);
});

rutas.get('/:id/registros', requiereParroquiaTranscripcion, async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_mis_registros($1)', [Number(req.params.id) || 0])) });
});

// Una partida escrita en línea. Si se rechaza, la transacción se revierte entera: no quedan personas sueltas.
rutas.post('/:id/fila', requiereParroquiaTranscripcion, async (req, res) => {
  const id = Number(req.params.id) || 0;
  res.json(await enContexto(req.ctx, async (c) => {
    const imp = await gestionar(c, 'empresa.p_transcribir', { accion: 'EN_LINEA', id_trabajo: id });
    const [r] = await filas(c, 'CALL sacramentos.p_importar_partida($1)', [JSON.stringify({
      id_importacion: imp.id, fila: req.body.fila ?? {}, confirmar_partida: Boolean(req.body.confirmar_partida),
    })]);
    if (!r.correcto) throw new ErrorApi(r.codigoresultado === -3 ? 409 : 422, r.notificacion);
    return { mensaje: 'Partida guardada', id: r.datoadicional };
  }));
});

rutas.post('/:id/quitar', requiereParroquiaTranscripcion, async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_transcribir', {
    accion: 'QUITAR', id_trabajo: Number(req.params.id) || 0, id_sacramento: req.body.id_sacramento,
  })));
});

rutas.post('/:id/excel', requiereParroquiaTranscripcion, express.raw({ type: XLSX, limit: '5mb' }), async (req, res) => {
  const id = Number(req.params.id) || 0;
  const { tipo } = await enContexto(req.ctx, (c) => trabajo(c, id));
  const archivo = decodeURIComponent(String(req.get('X-Archivo') ?? '').slice(0, 200));
  res.json(await importarExcel(req.ctx, {
    bytes: req.body,
    tipo,
    confirmarPartida: req.query.repetidas === '1',
    iniciar: async (c, n) => (await gestionar(c, 'empresa.p_transcribir', { accion: 'EXCEL', id_trabajo: id, filas: n, archivo })).id,
  }));
});
