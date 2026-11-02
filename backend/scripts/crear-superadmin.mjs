// Crea el primer superadministrador con SUPERADMIN_CORREO, SUPERADMIN_PASSWORD y, opcionalmente,
// SUPERADMIN_NOMBRES y SUPERADMIN_APELLIDOS. Si el correo ya existe, sólo asegura el perfil.
import bcrypt from 'bcrypt';
import pg from 'pg';

const {
  SUPERADMIN_CORREO: correo,
  SUPERADMIN_PASSWORD: password,
  SUPERADMIN_NOMBRES: nombres = 'Administrador',
  SUPERADMIN_APELLIDOS: apellidos = 'General',
} = process.env;
if (!correo || !password || password.length < 12) {
  throw new Error('Indique SUPERADMIN_CORREO y SUPERADMIN_PASSWORD (12 caracteres o más)');
}

const c = new pg.Client();
await c.connect();
const { rows } = await c.query(`
  INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos, debe_cambiar_password)
  VALUES ($1, $2, $3, $4, false)
  ON CONFLICT (correo) DO UPDATE SET fecha_modificado = now()
  RETURNING id_usuario`, [correo, await bcrypt.hash(password, 12), nombres, apellidos]);
await c.query(`
  INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil, transaccion)
  SELECT $1, 'SUPERADMIN', 'CREAR'
   WHERE NOT EXISTS (SELECT 1 FROM workflow.wf_perfiles_usuario WHERE id_usuario = $1 AND perfil = 'SUPERADMIN')`, [rows[0].id_usuario]);
await c.end();
console.log(`Superadministrador listo: ${correo}`);
