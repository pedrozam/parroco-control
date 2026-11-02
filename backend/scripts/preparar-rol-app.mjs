// Habilita el rol de la aplicación con la contraseña del entorno. Se ejecuta tras las migraciones con
// el rol dueño; es idempotente y va aparte para no dejar la contraseña en una migración.
import pg from 'pg';

const password = process.env.DB_APP_PASSWORD;
if (!password || password.length < 16) throw new Error('DB_APP_PASSWORD debe tener al menos 16 caracteres');

const c = new pg.Client();
await c.connect();
const { rows } = await c.query(`SELECT format('ALTER ROLE pc_app LOGIN PASSWORD %L', $1::text) AS sql`, [password]);
await c.query(rows[0].sql);
await c.end();
console.log('Rol pc_app preparado');
