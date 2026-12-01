// Manuales y documentos en PDF. Cada usuario ve los de sus perfiles (la base decide cuáles); la administración de la
// empresa los sube, los edita, los reemplaza, los ordena y los oculta.
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereRolEmpresa } from '../middlewares/autenticar.js';
import { borrarArchivo, carpeta, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { ErrorApi } from '../utils/ErrorApi.js';

const SUB = 'documentos';
const crudo = express.raw({ type: () => true, limit: '60mb' });
const id = (v) => Number(v) || 0;
const nombreDescarga = (t) => `${String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80) || 'documento'}.pdf`;

// ---------------------------------------------------------------- usuarios
export const rutas = Router();
rutas.use(autenticar);

rutas.get('/', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_mis_documentos() AS d'));
  res.json({ categorias: f.d ?? [] });
});

rutas.get('/:id/archivo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM empresa.f_archivo_documento($1)', [id(req.params.id)]));
  if (!f) throw new ErrorApi(404, 'No encontramos el documento o no está disponible para su perfil');
  enviarArchivo(res, await leerArchivo([SUB], f.archivo), 'application/pdf', nombreDescarga(f.titulo), req.query.descargar === '1');
});

// ---------------------------------------------------------------- administración
export const rutasEmpresa = Router();
rutasEmpresa.use(autenticar, requiereRolEmpresa('EMPRESA_ADMIN'));

rutasEmpresa.get('/', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_documentos_admin() AS d'));
  res.json(f.d);
});

// El PDF llega en crudo y los datos en la consulta; si la base lo rechaza, el archivo se borra.
const conPdf = async (req, fn) => {
  const a = await guardarArchivo(req.body, ['pdf'], [SUB]);
  try {
    return await fn({ archivo: a.nombre, tamano: req.body.length }, a);
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
};
const perfiles = (v) => String(v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

rutasEmpresa.post('/', crudo, async (req, res) => {
  const { titulo, descripcion, categoria, version } = req.query;
  const r = await conPdf(req, (a) => enContexto(req.ctx, (c) => gestionar(c, 'empresa.p_gestion_documento', {
    transaccion: 'REGISTRAR_DOCUMENTO', titulo, descripcion, categoria, version, perfiles: perfiles(req.query.perfiles), ...a,
  })));
  res.status(201).json(r);
});

// Reemplazar el PDF de un documento (una versión nueva del manual): el anterior se borra del disco.
rutasEmpresa.post('/:id/archivo', crudo, async (req, res) => {
  const r = await conPdf(req, (a) => enContexto(req.ctx, async (c) => {
    const [{ antes }] = await filas(c, 'SELECT empresa.f_archivo_documento_admin($1) AS antes', [id(req.params.id)]);
    const resultado = await gestionar(c, 'empresa.p_gestion_documento', { transaccion: 'REEMPLAZAR_ARCHIVO', id: id(req.params.id), version: req.query.version, ...a });
    return { resultado, antes };
  }));
  if (r.antes) await borrarArchivo(carpeta(SUB, r.antes));
  res.json(r.resultado);
});

const TRANSACCIONES = ['EDITAR_DOCUMENTO', 'MOSTRAR_DOCUMENTO', 'OCULTAR_DOCUMENTO', 'SUBIR_DOCUMENTO', 'BAJAR_DOCUMENTO', 'ELIMINAR_DOCUMENTO'];
rutasEmpresa.post('/gestion', async (req, res) => {
  const tr = req.body?.transaccion;
  if (!TRANSACCIONES.includes(tr)) throw new ErrorApi(400, 'Transacción no válida');
  const r = await enContexto(req.ctx, async (c) => {
    const antes = tr === 'ELIMINAR_DOCUMENTO' ? (await filas(c, 'SELECT empresa.f_archivo_documento_admin($1) AS a', [id(req.body.id)]))[0]?.a : null;
    return { resultado: await gestionar(c, 'empresa.p_gestion_documento', req.body), antes };
  });
  if (r.antes) await borrarArchivo(carpeta(SUB, r.antes));
  res.json(r.resultado);
});
