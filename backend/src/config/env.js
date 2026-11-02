// Configuración del proceso. Falla al arrancar si falta un secreto: con una clave vacía el cifrado
// seguiría funcionando con otra clave y los datos quedarían ilegibles.
const requerida = (nombre, minimo = 1) => {
  const valor = process.env[nombre];
  if (!valor || valor.length < minimo) throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
};

export const env = {
  produccion: process.env.NODE_ENV === 'production',
  puerto: Number(process.env.PORT ?? 5000),
  frontUrl: requerida('FRONT_URL'),
  claveMaestra: requerida('PC_CLAVE_MAESTRA', 32),
  jwtSecreto: requerida('JWT_SECRET', 32),
  codigoSecreto: requerida('CODIGO_SECRETO', 32),
  archivosDir: process.env.ARCHIVOS_DIR ?? '../datos/archivos',
  db: {
    host: requerida('PGHOST'),
    port: Number(process.env.PGPORT ?? 5432),
    database: requerida('PGDATABASE'),
    user: requerida('DB_APP_USER'),
    password: requerida('DB_APP_PASSWORD'),
  },
  correo: {
    modo: process.env.EMAIL_MODO ?? 'smtp',
    usuario: process.env.EMAIL_USER,
    password: process.env.EMAIL_PASSWORD,
    host: process.env.EMAIL_HOST,
    puerto: Number(process.env.EMAIL_PORT ?? 587),
  },
};
