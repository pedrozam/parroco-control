import QRCode from 'qrcode';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { leerArchivo } from './archivos.js';

// Carpeta del logotipo de una parroquia en datos/archivos.
export const carpetaLogo = (idParroquia) => ['parroquias', idParroquia];

// Lo que todo documento impreso de una parroquia necesita: su logotipo (si lo subió) y la dirección de su página pública.
export const datosImpresion = async (idParroquia) => {
  const { rows } = await pool.query('SELECT parroquia.f_impresion($1) AS d', [Number(idParroquia) || 0]);
  const d = rows[0]?.d;
  if (!d) return { nombre: null, logo: null, url: null };
  const logo = d.logo
    ? await leerArchivo(carpetaLogo(d.id_parroquia), d.logo).then((bytes) => ({ bytes, png: d.logo.endsWith('.png') })).catch(() => null)
    : null;
  return { nombre: d.nombre, logo, url: d.slug ? `${env.frontUrl.replace(/\/+$/, '')}/p/${d.slug}` : null };
};

export const qrPng = (texto, ancho = 400) => QRCode.toBuffer(texto, { type: 'png', margin: 1, width: ancho, errorCorrectionLevel: 'M' });

export const incrustarLogo = (pdf, logo) => (logo ? (logo.png ? pdf.embedPng(logo.bytes) : pdf.embedJpg(logo.bytes)).catch(() => null) : null);

// Tamaño de una imagen para que quepa en un recuadro sin deformarse.
export const encajar = (imagen, ancho, alto) => {
  const escala = Math.min(ancho / imagen.width, alto / imagen.height);
  return { width: imagen.width * escala, height: imagen.height * escala };
};

// pdf-lib escribe con WinAnsi: se quitan los caracteres que esa codificación no tiene (emojis, comillas raras).
export const texto = (t) => String(t ?? '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-')
  .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '');
