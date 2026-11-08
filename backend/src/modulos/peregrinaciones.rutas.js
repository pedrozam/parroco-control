// Viajes y peregrinaciones de una parroquia o de un movimiento. La página pública del viaje y la preinscripción
// están en publico.rutas.js; el alta de movimientos, la tarifa y los cobros, en empresa.rutas.js.
import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { avisarEquipo, avisarInscripcion, enviarBienvenida } from '../utils/correo.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { hashPassword, passwordTemporal } from '../utils/seguridad.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const id = (v) => Number(v) || 0;
const registrar = (e) => console.error('Correo de peregrinaciones:', e.message);

rutas.get('/parametros', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_parametros() AS datos'));
  if (!f.datos) throw new ErrorApi(403, 'No tiene acceso a las peregrinaciones');
  res.json(f.datos);
});

rutas.get('/', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM peregrinaciones.f_listar()')) });
});

rutas.get('/mis-viajes', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_mis_viajes() AS datos'));
  res.json({ datos: f.datos });
});

rutas.get('/parroquias', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_buscar_parroquias($1) AS datos', [String(req.query.buscar ?? '').slice(0, 60)]));
  res.json({ datos: f.datos });
});

rutas.get('/:id', async (req, res) => {
  const [f] = await enContexto(req.ctx, (c) => filas(c, 'SELECT peregrinaciones.f_viaje($1) AS datos', [id(req.params.id)]));
  if (!f.datos) throw new ErrorApi(404, 'No encontramos el viaje');
  res.json(f.datos);
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'peregrinaciones.p_gestion_viaje', req.body)));
});

// Quien se suma al equipo recibe su acceso (si es nuevo) o un aviso.
rutas.post('/equipo', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (datos.transaccion === 'AGREGAR_EQUIPO') datos.password_hash = await hashPassword(temporal);
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_equipo', datos);
    const a = datos.transaccion === 'AGREGAR_EQUIPO' ? (await filas(c, 'SELECT peregrinaciones.f_aviso_equipo($1) AS a', [x.id]))[0].a : null;
    return { r: x, aviso: a };
  });
  if (aviso) {
    if (r.codigo === 201) {
      try { await enviarBienvenida(aviso.correo, aviso.nombres, temporal); } catch { return res.json({ ...r, mensaje: 'Agregado, pero no se pudo enviar el correo', clave_temporal: temporal }); }
    }
    avisarEquipo(aviso).catch(registrar);
  }
  res.json(r);
});

// Al aceptar o inscribir, la persona recibe su cuenta (si es nueva) y el aviso; al rechazar, el motivo.
rutas.post('/inscripciones', async (req, res) => {
  const temporal = passwordTemporal();
  const datos = { ...req.body };
  if (['INSCRIBIR', 'ACEPTAR_INSCRIPCION'].includes(datos.transaccion)) datos.password_hash = await hashPassword(temporal);
  const { r, aviso } = await enContexto(req.ctx, async (c) => {
    const x = await gestionar(c, 'peregrinaciones.p_gestion_inscripcion', datos);
    const a = ['INSCRIBIR', 'ACEPTAR_INSCRIPCION', 'RECHAZAR_INSCRIPCION'].includes(datos.transaccion)
      ? (await filas(c, 'SELECT peregrinaciones.f_aviso_inscripcion($1) AS a', [x.id]))[0].a : null;
    return { r: x, aviso: a };
  });
  if (aviso?.correo) {
    if (r.codigo === 201) {
      try { await enviarBienvenida(aviso.correo, aviso.nombres, temporal); } catch { return res.json({ ...r, mensaje: 'Inscrito, pero no se pudo enviar el correo con su acceso', clave_temporal: temporal }); }
    }
    avisarInscripcion(aviso).catch(registrar);
  }
  res.json(r);
});
