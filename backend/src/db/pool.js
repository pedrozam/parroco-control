import pg from 'pg';
import { env } from '../config/env.js';

export const pool = new pg.Pool({ ...env.db, max: 8, idleTimeoutMillis: 30000 });

pool.on('error', (e) => console.error('Error en una conexión inactiva:', e.message));
