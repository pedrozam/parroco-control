import { createHmac, randomBytes, randomInt } from 'node:crypto';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';

export const hashPassword = (password) => bcrypt.hash(password, 12);
export const compararPassword = (password, hash) => bcrypt.compare(password, hash);

export const passwordTemporal = () => randomBytes(9).toString('base64url');

export const generarCodigo = () => String(randomInt(0, 1000000)).padStart(6, '0');

export const hashCodigo = (idUsuario, proposito, codigo) =>
  createHmac('sha256', env.codigoSecreto).update(`${idUsuario}:${proposito}:${codigo}`).digest('hex');
