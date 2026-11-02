import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { manejarErrores } from './middlewares/errores.js';
import { rutas as auth } from './modulos/auth.rutas.js';
import { rutas as inicio } from './modulos/inicio.rutas.js';
import { rutas as parametricas } from './modulos/parametricas.rutas.js';
import { rutas as parroquia } from './modulos/parroquia.rutas.js';
import { rutas as empresa } from './modulos/empresa.rutas.js';
import { rutas as publico } from './modulos/publico.rutas.js';
import { rutas as personas } from './modulos/personas.rutas.js';

export const app = express();

// Nginx del servidor y nginx del contenedor.
app.set('trust proxy', 2);
app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/api/salud', (_req, res) => res.json({ estado: 'ok' }));
app.use('/api/publico', publico);
app.use('/api/auth', auth);
app.use('/api/inicio', inicio);
app.use('/api/parametricas', parametricas);
app.use('/api/parroquia', parroquia);
app.use('/api/empresa', empresa);
app.use('/api/personas', personas);

app.use('/api', (_req, res) => res.status(404).json({ mensaje: 'Recurso no encontrado' }));
app.use(manejarErrores);
