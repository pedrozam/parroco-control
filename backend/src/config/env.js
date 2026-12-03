// Configuración del proceso. Falla al arrancar si falta un secreto: con una clave vacía el cifrado
// seguiría funcionando con otra clave y los datos quedarían ilegibles.
const requerida = (nombre, minimo = 1) => {
  const valor = process.env[nombre];
  if (!valor || valor.length < minimo) throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
};

export const env = {
  produccion: process.env.NODE_ENV === 'production',
  // La cookie de sesión sólo viaja por HTTPS en producción. Una instalación local en la red de la parroquia, sin
  // certificado, la pide sin esa marca (COOKIE_SEGURA=false).
  cookieSegura: process.env.COOKIE_SEGURA ? process.env.COOKIE_SEGURA === 'true' : process.env.NODE_ENV === 'production',
  puerto: Number(process.env.PORT ?? 5000),
  frontUrl: requerida('FRONT_URL'),
  claveMaestra: requerida('PC_CLAVE_MAESTRA', 32),
  jwtSecreto: requerida('JWT_SECRET', 32),
  codigoSecreto: requerida('CODIGO_SECRETO', 32),
  archivosDir: process.env.ARCHIVOS_DIR ?? '../datos/archivos',
  respaldosDir: process.env.RESPALDOS_DIR ?? '../datos/respaldos',
  // Cliente OAuth de Google Cloud para conectar Google Calendar. Sin ellos el botón no aparece.
  google: { clienteId: process.env.GOOGLE_CLIENT_ID || '', secreto: process.env.GOOGLE_CLIENT_SECRET || '' },
  db: {
    host: requerida('PGHOST'),
    port: Number(process.env.PGPORT ?? 5432),
    database: requerida('PGDATABASE'),
    user: requerida('DB_APP_USER'),
    password: requerida('DB_APP_PASSWORD'),
  },
  // Base de auditoría (mismo servidor salvo que se indique otro): la API escribe y lee con dos roles distintos.
  auditoria: {
    host: process.env.AUD_PGHOST || requerida('PGHOST'),
    port: Number(process.env.AUD_PGPORT ?? process.env.PGPORT ?? 5432),
    database: requerida('AUD_PGDATABASE'),
    escritor: { user: process.env.AUD_DB_WRITER_USER || 'pc_aud_escritor', password: requerida('AUD_DB_WRITER_PASSWORD') },
    lector: { user: process.env.AUD_DB_READER_USER || 'pc_aud_lector', password: requerida('AUD_DB_READER_PASSWORD') },
  },
  // Si están BREVO_API_KEY y BREVO_SENDER_EMAIL se envía por la API de Brevo (HTTPS, puerto 443):
  // DigitalOcean bloquea los puertos de correo (25, 465 y 587). Si no, por SMTP.
  correo: {
    modo: process.env.EMAIL_MODO ?? 'smtp',
    brevo: {
      apiKey: process.env.BREVO_API_KEY || '',
      remitenteEmail: process.env.BREVO_SENDER_EMAIL || '',
      remitenteNombre: process.env.BREVO_SENDER_NAME || 'Párroco Control',
    },
    usuario: process.env.EMAIL_USER,
    password: process.env.EMAIL_PASSWORD,
    host: process.env.EMAIL_HOST,
    puerto: Number(process.env.EMAIL_PORT ?? 587),
    // A dónde llegan las solicitudes y postulaciones del sitio público.
    avisos: process.env.EMAIL_AVISOS || process.env.EMAIL_USER || process.env.BREVO_SENDER_EMAIL || '',
  },
};

const brevoListo = Boolean(env.correo.brevo.apiKey && env.correo.brevo.remitenteEmail);
const smtpListo = Boolean(env.correo.host && env.correo.usuario && env.correo.password);
if (env.correo.modo === 'consola') env.correo.proveedor = 'consola';
else if (brevoListo) env.correo.proveedor = 'brevo';
else env.correo.proveedor = smtpListo ? 'smtp' : null;

if (env.correo.brevo.apiKey && !env.correo.brevo.remitenteEmail) console.warn('ADVERTENCIA: hay BREVO_API_KEY pero falta BREVO_SENDER_EMAIL; no se usará Brevo.');
if (env.correo.proveedor === null) console.warn('ADVERTENCIA: el correo no está configurado (BREVO_API_KEY y BREVO_SENDER_EMAIL, o EMAIL_HOST, EMAIL_USER y EMAIL_PASSWORD).');
else console.log(`Correo: enviando por ${{ brevo: 'la API de Brevo', consola: 'la consola' }[env.correo.proveedor] ?? `SMTP (${env.correo.host})`}.`);
