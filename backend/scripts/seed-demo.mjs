// Datos de demostración para desarrollo local. Se niega a correr en producción. Crea o reutiliza un
// superadministrador, un párroco con dos parroquias, una secretaria, un vicario, una catequista y un
// operador de transcripción, todos con DEMO_PASSWORD.
import bcrypt from 'bcrypt';
import pg from 'pg';

if (process.env.NODE_ENV === 'production') throw new Error('seed-demo no se ejecuta en producción');
const password = process.env.DEMO_PASSWORD;
if (!password || password.length < 10) throw new Error('Indique DEMO_PASSWORD (10 caracteres o más)');

const c = new pg.Client();
await c.connect();
const hash = await bcrypt.hash(password, 12);

const usuario = async (correo, nombres, apellidos) => (await c.query(`
  INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password)
  VALUES ($1, $2, $3, $4, false)
  ON CONFLICT (correo) DO UPDATE SET password_hash = EXCLUDED.password_hash, debe_cambiar_password = false
  RETURNING id_usuario`, [correo, hash, nombres, apellidos])).rows[0].id_usuario;

const perfil = (id, nombre, parroquia = null) => c.query(`
  INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, id_parroquia)
  SELECT $1::integer, $2::varchar, $3::integer WHERE NOT EXISTS (
    SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = $1::integer AND perfil = $2::varchar AND COALESCE(id_parroquia, 0) = COALESCE($3::integer, 0))`, [id, nombre, parroquia]);

const admin = await usuario('admin@demo.bo', 'Ana', 'Administradora');
await perfil(admin, 'SUPERADMIN');
const parroco = await usuario('parroco@demo.bo', 'Juan', 'Mamani');
const secretaria = await usuario('secretaria@demo.bo', 'Rosa', 'Quispe');
const vicario = await usuario('vicario@demo.bo', 'Carlos', 'Limachi');
const catequista = await usuario('catequista@demo.bo', 'Lidia', 'Condori');
const operador = await usuario('operador@demo.bo', 'Olga', 'Ticona');
await perfil(operador, 'OPERADOR_TRANSCRIPCION');

const parroquia = async (nombre, sede) => {
  await c.query('BEGIN');
  await c.query(`SELECT workflow.f_establecer_contexto($1, NULL), set_config('pc.clave_maestra', $2, true)`, [admin, process.env.PC_CLAVE_MAESTRA]);
  const { rows: [existente] } = await c.query('SELECT id_parroquia FROM parroquia.parroquias WHERE nombre = $1', [nombre]);
  if (existente) {
    await c.query('COMMIT');
    return existente.id_parroquia;
  }
  const { rows: [territorio] } = await c.query(`SELECT id_parametro AS id FROM parametricas.par_territorial WHERE id_nivel = 3 AND nombre ILIKE '%La Paz%' LIMIT 1`);
  const { rows: [s] } = await c.query('SELECT * FROM parametricas.f_buscar_sede($1)', [sede]);
  const { rows: [r] } = await c.query('CALL parroquia.p_gestion_parroquia($1)', [JSON.stringify({
    transaccion: 'CREAR_PARROQUIA', id_sede: s.id, nombre, id_circunscripcion: s.id_circunscripcion, id_territorio: territorio.id,
    direccion: s.direccion, correo: 'parroco@demo.bo', nombres: 'Juan', apellidos: 'Mamani',
  })]);
  if (!r.correcto) throw new Error(r.notificacion);
  await c.query('COMMIT');
  return r.datoadicional;
};

const a = await parroquia('Parroquia San Agustín', 'San Agustín');
const b = await parroquia('Parroquia Santo Domingo', 'Parroquia Santo Domingo');
await perfil(parroco, 'PARROCO', a);
await perfil(parroco, 'PARROCO', b);
await perfil(secretaria, 'SECRETARIA', a);
await perfil(vicario, 'VICARIO', a);
await perfil(catequista, 'SACRISTAN', a);
await c.end();
console.log('Demo lista: admin, parroco, secretaria, vicario, catequista y operador @demo.bo');
