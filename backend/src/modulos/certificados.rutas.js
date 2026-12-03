import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import { env } from '../config/env.js';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { generarPdf, valoresDeEmision } from '../utils/certificadoPdf.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { datosImpresion } from '../utils/impresion.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const FIRMAS = [
  { ext: 'png', mime: 'image/png', firma: [0x89, 0x50, 0x4e, 0x47] },
  { ext: 'jpg', mime: 'image/jpeg', firma: [0xff, 0xd8, 0xff] },
];

// Cada parroquia guarda sus imágenes en su carpeta: el nombre lo genera el servidor.
const rutaImagen = (idParroquia, archivo) => {
  if (!/^[0-9a-f-]{36}\.(png|jpg)$/.test(archivo)) throw new ErrorApi(400, 'Archivo no válido');
  return path.join(env.archivosDir, 'plantillas', String(idParroquia), archivo);
};

const fecha = (c, id) => filas(c, 'SELECT sacramentos.f_detalle_certificado($1) AS d', [id]);

// Formatos en que se puede imprimir un certificado: los que tienen plantilla (de la parroquia o la base) para su sacramento.
// El provisional de emergencia sólo sirve a un sacramento aún no registrado, y los demás sólo a uno registrado.
const FORMATOS = { ARZOBISPADO: 'Formulario del Arzobispado', PROPIO: 'Formato propio', EMERGENCIA: 'Provisional de emergencia' };
const formatosDe = async (c, d) => {
  const lista = await filas(c, 'SELECT DISTINCT formato FROM sacramentos.plantillas WHERE tipo = $1', [d.tipo]);
  return Object.keys(FORMATOS)
    .filter((f) => lista.some((x) => x.formato === f) && (f === 'EMERGENCIA') === (d.formato === 'EMERGENCIA'))
    .map((f) => ({ id: f, nombre: FORMATOS[f] }));
};

const enviarPdf = (res, bytes, nombre) => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombre}.pdf"`, 'Cache-Control': 'no-store' });
  res.send(Buffer.from(bytes));
};

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, `SELECT sacramentos.f_parametros_certificado() || jsonb_build_object('firmante_sugerido', sacramentos.f_firmante_sugerido()) AS datos`));
  res.json(fila.datos);
});

rutas.get('/tipos', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_tipos_certificado()')) });
});

rutas.post('/config', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_gestion_config_certificado', req.body)));
});

rutas.get('/plantilla', async (req, res) => {
  const tipo = Number(req.query.tipo) || 0;
  const formato = String(req.query.formato ?? '');
  const datos = await enContexto(req.ctx, async (c) => ({
    plantilla: (await filas(c, 'SELECT sacramentos.f_plantilla($1, $2) AS p', [tipo, formato]))[0].p,
    campos: await filas(c, 'SELECT * FROM sacramentos.f_campos_certificado($1)', [tipo]),
  }));
  if (!datos.plantilla) throw new ErrorApi(404, 'No hay plantilla para ese sacramento y formato');
  res.json(datos);
});

rutas.post('/plantilla', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_gestion_plantilla', req.body)));
});

// Vista previa: muestra el nombre de cada campo en lugar de datos reales.
rutas.post('/plantilla/previa', async (req, res) => {
  const { plantilla, campos } = req.body ?? {};
  if (!plantilla?.campos) throw new ErrorApi(400, 'La plantilla no es válida');
  const valores = Object.fromEntries((campos ?? []).map((c) => [c.clave, c.etiqueta]));
  const imagen = plantilla.imagen ? rutaImagen(req.ctx.idParroquia, plantilla.imagen) : null;
  enviarPdf(res, await generarPdf(plantilla, valores, { rutaImagen: imagen, logo: (await datosImpresion(req.ctx.idParroquia)).logo }), 'vista-previa');
});

rutas.post('/imagen', express.raw({ type: ['image/png', 'image/jpeg'], limit: '3mb' }), async (req, res) => {
  await enContexto(req.ctx, async (c) => {
    const [{ puede }] = await filas(c, `SELECT workflow.f_obtener_siguiente_estado('ACTIVO', 'EDITAR_PLANTILLA', 'PLANTILLAS') IS NOT NULL AS puede`);
    if (!puede) throw new ErrorApi(403, 'No tiene permiso para modificar plantillas');
  });
  const bytes = req.body;
  const tipo = Buffer.isBuffer(bytes) ? FIRMAS.find((f) => f.firma.every((b, i) => bytes[i] === b)) : null;
  if (!tipo) throw new ErrorApi(400, 'Suba una imagen PNG o JPG de hasta 3 MB');
  const archivo = `${randomUUID()}.${tipo.ext}`;
  const destino = rutaImagen(req.ctx.idParroquia, archivo);
  await mkdir(path.dirname(destino), { recursive: true });
  await writeFile(destino, bytes);
  res.json({ archivo });
});

rutas.get('/imagen/:archivo', async (req, res) => {
  await enContexto(req.ctx, async () => {});
  const destino = rutaImagen(req.ctx.idParroquia, req.params.archivo);
  const bytes = await readFile(destino).catch(() => {
    throw new ErrorApi(404, 'No encontramos esa imagen');
  });
  res.set({ 'Content-Type': destino.endsWith('.png') ? 'image/png' : 'image/jpeg', 'Cache-Control': 'private, max-age=3600' });
  res.send(bytes);
});

rutas.get('/', async (req, res) => {
  const idSacramento = Number(req.query.sacramento) || null;
  const estado = req.query.estado ? String(req.query.estado) : null;
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM sacramentos.f_listar_certificados($1, $2)', [idSacramento, estado])) });
});

rutas.get('/:id/pdf', async (req, res) => {
  const { certificado, plantilla } = await enContexto(req.ctx, async (c) => {
    const [{ d }] = await fecha(c, Number(req.params.id) || 0);
    if (!d) throw new ErrorApi(404, 'No encontramos ese certificado');
    const formato = req.query.formato ? String(req.query.formato) : d.formato;
    if (formato !== d.formato && !(await formatosDe(c, d)).some((f) => f.id === formato)) {
      throw new ErrorApi(400, 'Este certificado no se imprime en ese formato');
    }
    const [{ p }] = await filas(c, 'SELECT sacramentos.f_plantilla($1, $2) AS p', [d.tipo, formato]);
    if (!p) throw new ErrorApi(404, 'No hay plantilla para ese sacramento y formato');
    return { certificado: d, plantilla: p };
  });
  if (certificado.estado === 'ANULADO') throw new ErrorApi(400, 'Un certificado anulado no se imprime');
  const imagen = plantilla.imagen ? rutaImagen(req.ctx.idParroquia, plantilla.imagen) : null;
  const bytes = await generarPdf(plantilla, valoresDeEmision(certificado), { borrador: certificado.estado === 'BORRADOR', rutaImagen: imagen, logo: (await datosImpresion(req.ctx.idParroquia)).logo });
  enviarPdf(res, bytes, `certificado-${certificado.id_certificado}`);
});

rutas.get('/:id', async (req, res) => {
  const d = await enContexto(req.ctx, async (c) => {
    const [{ d: cert }] = await fecha(c, Number(req.params.id) || 0);
    return cert && { ...cert, formatos: await formatosDe(c, cert) };
  });
  if (!d) throw new ErrorApi(404, 'No encontramos ese certificado');
  res.json(d);
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'sacramentos.p_gestion_certificado', req.body)));
});
