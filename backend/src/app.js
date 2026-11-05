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
import { rutas as sacramentos } from './modulos/sacramentos.rutas.js';
import { rutas as certificados } from './modulos/certificados.rutas.js';
import { rutas as catequesis } from './modulos/catequesis.rutas.js';
import { rutas as comunion } from './modulos/comunion.rutas.js';
import { rutas as importacion } from './modulos/importacion.rutas.js';
import { rutas as transcripcion } from './modulos/transcripcion.rutas.js';
import { rutas as misas } from './modulos/misas.rutas.js';
import { rutas as colaboraciones } from './modulos/colaboraciones.rutas.js';
import { rutas as cobros } from './modulos/cobros.rutas.js';
import { rutas as contabilidad } from './modulos/contabilidad.rutas.js';
import { rutas as arquidiocesis } from './modulos/arquidiocesis.rutas.js';
import { rutasEmpresa as cobroEmpresa, rutasParroco as cobroParroco } from './modulos/cobroSuscripcion.rutas.js';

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
app.use('/api/parroquia/suscripcion', cobroParroco);
app.use('/api/parroquia', parroquia);
app.use('/api/empresa/cobro', cobroEmpresa);
app.use('/api/empresa', empresa);
app.use('/api/personas', personas);
app.use('/api/sacramentos', sacramentos);
app.use('/api/certificados', certificados);
app.use('/api/catequesis', catequesis);
app.use('/api/comunion-domicilio', comunion);
app.use('/api/importacion', importacion);
app.use('/api/transcripcion', transcripcion);
app.use('/api/misas', misas);
app.use('/api/colaboraciones', colaboraciones);
app.use('/api/cobros', cobros);
app.use('/api/contabilidad', contabilidad);
app.use('/api/arquidiocesis', arquidiocesis);

app.use('/api', (_req, res) => res.status(404).json({ mensaje: 'Recurso no encontrado' }));
app.use(manejarErrores);
