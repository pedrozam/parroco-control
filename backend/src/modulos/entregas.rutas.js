// Entrega de una parroquia a su nuevo párroco: la inicia el párroco desde su parroquia (o la empresa con un
// respaldo del arzobispado) y la responde el sucesor desde su cuenta, sin parroquia elegida.
import express, { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia, requiereRolEmpresa } from '../middlewares/autenticar.js';
import { actaPdf } from '../utils/actaPdf.js';
import { borrarArchivo, enviarArchivo, guardarArchivo, leerArchivo } from '../utils/archivos.js';
import { avisarRespuestaEntrega, entregarBienvenida, invitarEntrega } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { hashPassword, passwordTemporal } from '../utils/seguridad.js';

const id = (v) => Number(v) || 0;
const avisar = (promesa, que) => promesa.catch((e) => console.error(`Aviso de ${que}: ${e.message}`));
const PROC = 'empresa.p_gestion_entrega';

const acta = async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_acta($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No encontramos la entrega');
  enviarArchivo(res, Buffer.from(await actaPdf(f.datos)), 'application/pdf', `acta-entrega-${id(req.params.id)}.pdf`);
};

// Inicia la entrega y avisa al sucesor; si su cuenta es nueva, también recibe su contraseña temporal.
const iniciar = async (req, datos) => {
  const temporal = passwordTemporal();
  const r = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, PROC, { ...datos, transaccion: 'INICIAR_ENTREGA', password_hash: await hashPassword(temporal) });
    const [{ aviso }] = await filas(c, 'SELECT empresa.f_aviso_entrega($1) AS aviso', [resultado.id]);
    return { resultado, aviso };
  });
  let respuesta = r.resultado;
  if (r.resultado.codigo === 201) respuesta = await entregarBienvenida(respuesta, datos.correo, datos.nombres, temporal);
  avisar(invitarEntrega(r.aviso), 'entrega');
  return respuesta;
};

// ---------------------------------------------------------------- párroco que entrega
export const rutasParroquia = Router();
rutasParroquia.use(autenticar, requiereParroquia);

rutasParroquia.get('/', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_entregas_parroquia() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'Sólo el párroco entrega la parroquia');
  res.json(f.datos);
});
rutasParroquia.post('/', async (req, res) => {
  const { correo, nombres, apellidos, observaciones } = req.body ?? {};
  res.json(await iniciar(req, { correo, nombres, apellidos, observaciones }));
});
rutasParroquia.post('/cancelar', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, PROC, { ...req.body, transaccion: 'CANCELAR_ENTREGA' })));
});
rutasParroquia.get('/:id/acta', acta);

// ---------------------------------------------------------------- sucesor
export const rutasSucesor = Router();
rutasSucesor.use(autenticar);

rutasSucesor.get('/', async (req, res) => {
  const [f] = await enContexto({ ...req.ctx, idParroquia: null }, (c) => filas(c, 'SELECT empresa.f_entregas_recibidas() AS datos'));
  res.json({ datos: f.datos });
});
rutasSucesor.get('/:id/acta', (req, res) => acta({ ...req, ctx: { ...req.ctx, idParroquia: null } }, res));
rutasSucesor.post('/:id/:respuesta', async (req, res) => {
  const transaccion = { aceptar: 'ACEPTAR_ENTREGA', rechazar: 'RECHAZAR_ENTREGA' }[req.params.respuesta];
  if (!transaccion) throw new ErrorApi(404, 'Recurso no encontrado');
  const r = await enContexto({ ...req.ctx, idParroquia: null }, async (c) => {
    const resultado = await gestionar(c, PROC, { id_entrega: id(req.params.id), transaccion, motivo: req.body?.motivo });
    const [{ aviso }] = await filas(c, 'SELECT empresa.f_aviso_entrega($1) AS aviso', [resultado.id]);
    return { resultado, aviso };
  });
  avisar(avisarRespuestaEntrega(r.aviso), 'respuesta de entrega');
  res.json(r.resultado);
});

// ---------------------------------------------------------------- empresa
export const rutasEmpresa = Router();
rutasEmpresa.use(autenticar, requiereRolEmpresa('EMPRESA_ADMIN'));

rutasEmpresa.get('/', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_listar_entregas() AS datos'));
  res.json({ datos: f.datos });
});
// El respaldo del arzobispado llega como cuerpo; los datos, en la dirección.
rutasEmpresa.post('/', express.raw({ type: () => true, limit: '5mb' }), async (req, res) => {
  const a = await guardarArchivo(req.body, ['pdf', 'jpg', 'png'], ['suscripciones', 'entregas']);
  try {
    const { id_parroquia: parroquia, correo, nombres, apellidos, observaciones } = req.query;
    res.json(await iniciar(req, { id_parroquia: parroquia, correo, nombres, apellidos, observaciones, respaldo_archivo: a.nombre }));
  } catch (e) {
    await borrarArchivo(a.ruta);
    throw e;
  }
});
rutasEmpresa.post('/cancelar', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, PROC, { ...req.body, transaccion: 'CANCELAR_ENTREGA' })));
});
rutasEmpresa.get('/:id/acta', acta);
rutasEmpresa.get('/:id/respaldo', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT empresa.f_respaldo_entrega($1) AS archivo', [id(req.params.id)]));
  if (!f.archivo) throw new ErrorApi(404, 'La entrega no tiene respaldo');
  const ext = f.archivo.split('.').pop();
  enviarArchivo(res, await leerArchivo(['suscripciones', 'entregas'], f.archivo), ext === 'pdf' ? 'application/pdf' : `image/${ext === 'jpg' ? 'jpeg' : 'png'}`, `respaldo-${id(req.params.id)}.${ext}`);
});
