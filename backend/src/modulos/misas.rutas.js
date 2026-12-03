import { Router } from 'express';
import { enContexto, filas, gestionar } from '../db/contexto.js';
import { autenticar, requiereParroquia } from '../middlewares/autenticar.js';
import { avisarInvitacion } from '../utils/correo.js';
import { enviarArchivo } from '../utils/archivos.js';
import { ErrorApi } from '../utils/ErrorApi.js';
import { datosImpresion } from '../utils/impresion.js';
import { intencionesPdf } from '../utils/intencionesPdf.js';

export const rutas = Router();
rutas.use(autenticar, requiereParroquia);

const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? v : null);
const hora = (v) => (/^\d{2}:\d{2}(:\d{2})?$/.test(String(v ?? '')) ? v : null);
const rango = (req) => {
  const desde = fecha(req.query.desde);
  const hasta = fecha(req.query.hasta);
  if (!desde || !hasta || hasta < desde) throw new ErrorApi(422, 'Indique un rango de fechas válido');
  return [desde, hasta];
};

rutas.get('/parametros', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT misas.f_parametros() AS datos'));
  res.json(fila.datos);
});

rutas.get('/templos', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM misas.f_listar_templos()')) });
});

rutas.post('/templos', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'misas.p_gestion_templo', req.body)));
});

rutas.get('/horarios', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM misas.f_listar_horarios()')) });
});

// Un horario nuevo puede ser para varios días a la vez: se crea uno por día, todos o ninguno.
rutas.post('/horarios', async (req, res) => {
  const { dias, ...datos } = req.body ?? {};
  if (datos.transaccion !== 'CREAR_HORARIO' || !Array.isArray(dias)) {
    return res.json(await enContexto(req.ctx, (c) => gestionar(c, 'misas.p_gestion_horario', datos)));
  }
  const lista = [...new Set(dias.map(Number).filter(Boolean))].slice(0, 7);
  if (!lista.length) throw new ErrorApi(400, 'Elija al menos un día');
  await enContexto(req.ctx, async (c) => {
    try {
      for (const dia of lista) await gestionar(c, 'misas.p_gestion_horario', { ...datos, dia_semana: dia });
    } catch (e) {
      e.confirmar = false;
      throw e;
    }
  });
  res.json({ mensaje: lista.length === 1 ? 'Horario creado' : `Se crearon ${lista.length} horarios, uno por día` });
});

// Completa por equidad las misas sin celebrante de un rango.
rutas.post('/asignar', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'misas.p_asignar_celebrantes', req.body)));
});

rutas.get('/proponer', async (req, res) => {
  const f = fecha(req.query.fecha);
  const h = hora(req.query.hora);
  if (!f || !h) throw new ErrorApi(422, 'Indique fecha y hora para proponer un celebrante');
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM misas.f_proponer_celebrante($1, $2, $3, $4)',
    [f, h, Number(req.query.duracion) || 60, Number(req.query.excluir) || null])) });
});

rutas.get('/agenda', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM misas.f_mi_agenda($1, $2)', rango(req))) });
});

rutas.get('/usuarios-clero', async (req, res) => {
  res.json(await enContexto(req.ctx, async (c) => ({
    usuarios: await filas(c, 'SELECT * FROM misas.f_usuarios_clero()'),
    vinculos: await filas(c, 'SELECT * FROM misas.f_clero_usuarios()'),
    origenes: await filas(c, 'SELECT * FROM parroquia.f_clero_origen()'),
  })));
});

rutas.post('/vincular-clero', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'misas.p_vincular_clero', req.body)));
});

// ---------------------------------------------------------------- colaboradores externos
rutas.get('/directorio', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM parroquia.f_buscar_directorio($1)', [String(req.query.buscar ?? '')])) });
});

rutas.get('/:id/solicitudes', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT misas.f_solicitudes_misa($1) AS datos', [Number(req.params.id) || 0]));
  res.json(fila.datos ?? { solicitudes: [], externos: [] });
});

rutas.get('/:id/mensaje', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT misas.f_mensaje_invitacion($1, $2) AS m', [Number(req.params.id) || 0, String(req.query.nombre ?? '').slice(0, 80)]));
  res.json({ mensaje: fila.m ?? '' });
});

// Una invitación por el sistema (código 201) también se avisa por correo.
rutas.post('/solicitudes', async (req, res) => {
  const { aviso, ...r } = await enContexto(req.ctx, async (c) => {
    const resultado = await gestionar(c, 'misas.p_gestion_solicitud', req.body);
    if (resultado.codigo === 201) [resultado.aviso] = await filas(c, 'SELECT * FROM parroquia.f_aviso_invitacion($1)', [resultado.id]);
    return resultado;
  });
  if (aviso) avisarInvitacion(aviso.correo, aviso).catch((e) => console.error('Aviso de invitación:', e.message));
  res.json(r);
});

rutas.post('/intenciones', async (req, res) => {
  // Un pedido con varias intenciones (lista «intenciones») se registra entero o nada.
  const procedimiento = Array.isArray(req.body?.intenciones) ? 'misas.p_registrar_intenciones' : 'misas.p_gestion_intencion';
  res.json(await enContexto(req.ctx, (c) => gestionar(c, procedimiento, req.body)));
});

rutas.get('/', async (req, res) => {
  res.json({ datos: await enContexto(req.ctx, (c) => filas(c, 'SELECT * FROM misas.f_listar_misas($1, $2, $3)', [...rango(req), Number(req.query.clero) || null])) });
});

// Hoja de intenciones para el celebrante: datos de la misa e intenciones agrupadas por tipo.
rutas.get('/:id/intenciones.pdf', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, `SELECT misas.f_detalle($1) || jsonb_build_object(
      'tipo_nombre', (SELECT x.nombre FROM parametricas.par_clasificador x WHERE x.id_clasificador = (misas.f_detalle($1) ->> 'tipo_misa')::integer),
      'parroquia', (SELECT p.nombre FROM parroquia.parroquias p WHERE p.id_parroquia = workflow.f_ctx_parroquia())) AS datos`, [Number(req.params.id) || 0]));
  if (!fila.datos?.id_misa) throw new ErrorApi(404, 'No encontramos esa misa');
  const bytes = await intencionesPdf(fila.datos, { impresion: await datosImpresion(req.ctx.idParroquia) });
  enviarArchivo(res, Buffer.from(bytes), 'application/pdf', `intenciones-${fila.datos.fecha}.pdf`);
});

rutas.get('/:id', async (req, res) => {
  const [fila] = await enContexto(req.ctx, (c) => filas(c, 'SELECT misas.f_detalle($1) AS datos', [Number(req.params.id) || 0]));
  if (!fila.datos) throw new ErrorApi(404, 'No encontramos esa misa');
  res.json(fila.datos);
});

rutas.post('/', async (req, res) => {
  res.json(await enContexto(req.ctx, (c) => gestionar(c, 'misas.p_gestion_misa', req.body)));
});
