// Prepara la base de auditoría en el mismo servidor de PostgreSQL y le aplica sus migraciones
// (database/migrations-auditoria). Corre con el superusuario, después de las migraciones de la base oficial; es
// idempotente: crea lo que falta y actualiza las contraseñas.
// Roles (con usuario y contraseña propios, fuera de la base oficial):
//   pc_aud           dueño de la base de auditoría: sólo para sus migraciones.
//   pc_aud_escritor  la API traslada, borra por reinicio y depura, sólo por funciones.
//   pc_aud_lector    la API consulta, con seguridad por fila.
// pc_app no puede conectarse a la base de auditoría, y los roles de auditoría no pueden conectarse a la oficial.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runner } from 'node-pg-migrate';

const clave = (nombre) => {
  const valor = process.env[nombre];
  if (!valor || valor.length < 16) throw new Error(`${nombre} debe tener al menos 16 caracteres`);
  return valor;
};

const base = process.env.AUD_PGDATABASE;
if (!base || !/^[a-z_][a-z0-9_]{0,62}$/.test(base)) throw new Error('AUD_PGDATABASE debe ser un nombre en minúsculas, sin espacios');
if (base === process.env.PGDATABASE) throw new Error('AUD_PGDATABASE debe ser distinta de la base oficial');
const roles = {
  pc_aud: clave('AUD_DB_OWNER_PASSWORD'),
  pc_aud_escritor: clave('AUD_DB_WRITER_PASSWORD'),
  pc_aud_lector: clave('AUD_DB_READER_PASSWORD'),
};

const c = new pg.Client();
await c.connect();
const ejecutar = async (plantilla, ...valores) => {
  const { rows } = await c.query(`SELECT format(${plantilla}, ${valores.map((_, i) => `$${i + 1}::text`).join(', ')}) AS sql`, valores);
  await c.query(rows[0].sql);
};

for (const [rol, password] of Object.entries(roles)) {
  const existe = (await c.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [rol])).rowCount > 0;
  await ejecutar(`'${existe ? 'ALTER' : 'CREATE'} ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L'`, rol, password);
}
if ((await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [base])).rowCount === 0) {
  await ejecutar(`'CREATE DATABASE %I OWNER pc_aud'`, base);
  console.log(`Base de auditoría ${base} creada`);
}
await ejecutar(`'REVOKE ALL ON DATABASE %I FROM PUBLIC'`, base);
await ejecutar(`'GRANT CONNECT ON DATABASE %I TO pc_aud_escritor, pc_aud_lector'`, base);
// La base oficial deja de aceptar a cualquiera: sólo a su dueño y a la API.
const oficial = (await c.query('SELECT current_database() AS d')).rows[0].d;
await ejecutar(`'REVOKE CONNECT ON DATABASE %I FROM PUBLIC'`, oficial);
await ejecutar(`'GRANT CONNECT ON DATABASE %I TO pc_app'`, oficial);
await c.end();

const aqui = path.dirname(fileURLToPath(import.meta.url));
await runner({
  databaseUrl: { host: process.env.AUD_PGHOST || process.env.PGHOST, port: Number(process.env.AUD_PGPORT || process.env.PGPORT || 5432), database: base, user: 'pc_aud', password: roles.pc_aud },
  dir: path.resolve(aqui, '../../database/migrations-auditoria'),
  migrationsTable: 'pgmigrations',
  direction: 'up',
  count: Infinity,
  log: () => {},
});
console.log('Base de auditoría preparada');
