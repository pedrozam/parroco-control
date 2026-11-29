import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { ErrorApi } from './ErrorApi.js';

// El tipo se toma de los primeros bytes del archivo, no de lo que declara el navegador.
const FIRMAS = {
  pdf: { tipo: 'application/pdf', extension: 'pdf', firma: Buffer.from('%PDF-') },
  jpg: { tipo: 'image/jpeg', extension: 'jpg', firma: Buffer.from([0xff, 0xd8, 0xff]) },
  png: { tipo: 'image/png', extension: 'png', firma: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
  xml: { tipo: 'application/xml', extension: 'xml', firma: Buffer.from('<') },
  // RIFF....WEBP: además de la firma se revisan los bytes 8 a 11.
  webp: { tipo: 'image/webp', extension: 'webp', firma: Buffer.from('RIFF'), extra: (b) => b.toString('latin1', 8, 12) === 'WEBP' },
};

const NOMBRES = { pdf: 'un PDF', jpg: 'una imagen JPG', png: 'una imagen PNG', xml: 'un XML', webp: 'una imagen WebP' };

export const carpeta = (...partes) => path.join(env.archivosDir, ...partes.map(String));

// Revisa el archivo recibido en crudo y lo guarda con un nombre al azar. Devuelve { nombre, tipo, ruta }.
export const guardarArchivo = async (cuerpo, permitidos, partes) => {
  const bytes = Buffer.isBuffer(cuerpo) && cuerpo.length ? cuerpo : null;
  // Un XML puede empezar con espacios o con la marca de orden de bytes.
  const inicio = (k) => (k === 'xml' && bytes ? Buffer.from(bytes.toString('utf8', 0, 64).replace(/^﻿?\s*/, '')) : bytes);
  const f = bytes && permitidos.map((k) => [k, FIRMAS[k]])
    .find(([k, x]) => inicio(k).subarray(0, x.firma.length).equals(x.firma) && (!x.extra || x.extra(bytes)))?.[1];
  if (!f) {
    const lista = permitidos.map((k) => NOMBRES[k]);
    throw new ErrorApi(400, `Suba ${lista.length > 1 ? `${lista.slice(0, -1).join(', ')} o ${lista.at(-1)}` : lista[0]}`);
  }
  const dir = carpeta(...partes);
  await mkdir(dir, { recursive: true });
  const nombre = `${randomUUID()}.${f.extension}`;
  const ruta = path.join(dir, nombre);
  await writeFile(ruta, bytes);
  return { nombre, tipo: f.tipo, ruta };
};

export const borrarArchivo = (ruta) => rm(ruta, { force: true }).catch(() => {});

export const leerArchivo = (partes, nombre) => readFile(path.join(carpeta(...partes), path.basename(nombre)));

export const enviarArchivo = (res, bytes, tipo, nombreDescarga, adjunto = false) => {
  res.set({
    'Content-Type': tipo,
    'Content-Disposition': `${adjunto ? 'attachment' : 'inline'}; filename="${nombreDescarga}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(bytes);
};
