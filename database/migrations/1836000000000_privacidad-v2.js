// Borrador de la versión 2 de la política de privacidad: agrega las peregrinaciones, la ficha médica, las casas de acogida,
// los datos guardados para usar sin internet, los compradores de tickets, las solicitudes de movimientos y el soporte.
// Parte del texto publicado para no perder lo que la empresa haya cambiado. Queda como borrador: la empresa lo revisa y lo
// publica en Política de privacidad; hasta entonces la página pública sigue mostrando la versión vigente.
export const shorthands = undefined;

const q = (t) => `$politica$${t}$politica$`;

const DATOS = `- De quienes participan en una peregrinación o viaje: nombres, documento de identidad, fecha de nacimiento, celular, correo, su parroquia o delegación, su inscripción, sus pagos y comprobantes, y los documentos que el viaje les pida.
- La ficha médica de quien viaja: grupo sanguíneo, alergias, enfermedades, medicamentos, seguro, observaciones, las preguntas propias del viaje y hasta tres contactos de emergencia. Son datos de salud y los escribe la propia persona, o el equipo del viaje por ella.
- De quienes acogen peregrinos en su casa: nombre y datos de contacto.
- De quienes apoyan o compran para un viaje: nombre (quien ayuda puede pedir quedar anónimo ante el participante), correo, celular, el comprobante de pago y, en las rifas y entradas, sus números.
- De quienes piden suscribirse como movimiento o grupo de la Iglesia: nombre del responsable, correo, celular, departamento y el grupo al que pertenece.
- De quienes piden soporte: nombre, correo, celular y su consulta. Si elige escribir por WhatsApp, su conversación pasa por ese servicio.
- De los colaboradores que atienden el soporte: el nombre que eligen mostrar y su celular de atención, que se muestran públicamente en el botón de soporte mientras están en horario.

`;

const VIAJES = `# Peregrinaciones y viajes

Quien organiza un viaje (una parroquia o un movimiento) decide qué datos pide y es responsable de usarlos sólo para el viaje. Nosotros los guardamos por encargo suyo.

- Quién ve la ficha médica: la propia persona, el organizador, el coordinador de su delegación y el coordinador de su grupo de viaje. La agencia de viajes nunca la ve. Se guarda cifrada y sirve para atender a la persona durante el viaje. Queda en la cuenta de la persona para no volver a llenarla en otro viaje, y ella la puede corregir.
- La página pública del viaje no muestra los nombres de quienes viajan. Quien quiere ayudar a un participante necesita su código, y el nombre le llega sólo a su correo.
- Los nombres de quienes acogen peregrinos y de quienes compran tickets se guardan cifrados con la clave de quien organiza.
- Los pagos, las ayudas y las compras van directo a las cuentas de quien organiza. Nosotros no recibimos ese dinero, sólo guardamos el registro y el comprobante que se suba.

# Uso sin internet

Cada persona puede pedir que su viaje se guarde en su propio dispositivo para usarlo donde no haya conexión. Sólo se guarda si lo pide. Eso incluye el itinerario, los contactos, su ficha médica, su transporte y su hospedaje y, si organiza o coordina, los contactos de emergencia de las personas a su cargo.

Esos datos quedan en la memoria del navegador de ese dispositivo, sin el cifrado que tienen en nuestros servidores: los protege el bloqueo del dispositivo. No use esta opción en un equipo compartido. Se borran al cerrar sesión y dejan de estar disponibles una semana después del regreso.

`;

const COMPARTIR_ANTES = `Sólo con los proveedores que necesitamos para funcionar: el servidor donde corre el sistema, el servicio que envía los correos y, si el usuario la conecta, su cuenta de Google.`;
const COMPARTIR = `Sólo con los proveedores que necesitamos para funcionar: el servidor donde corre el sistema, el servicio que envía los correos, si el usuario la conecta, su cuenta de Google y, si la persona elige escribir por ese medio, WhatsApp.`;

const TIEMPO = `Los datos de un viaje se guardan mientras quien lo organiza use el servicio, para sus cuentas y sus reportes. La ficha médica queda en la cuenta de la persona hasta que pida borrarla escribiendo a {{empresa_correo}}. Las consultas de soporte y las solicitudes de movimientos se guardan para atenderlas; quien las envió puede pedir que se borren.

`;

const COOKIES_ANTES = `guarda en el navegador el tema claro u oscuro y la parroquia elegida.`;
const COOKIES = `guarda en el navegador el tema claro u oscuro, la parroquia elegida y, sólo si la persona lo pide, su viaje para usarlo sin internet.`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO empresa.privacidad_versiones (version, titulo, texto, estado, transaccion)
    SELECT (SELECT max(version) + 1 FROM empresa.privacidad_versiones), v.titulo,
           replace(replace(replace(replace(replace(v.texto,
             '# Para qué los usamos', ${q(DATOS)} || '# Para qué los usamos'),
             '# Google Calendar', ${q(VIAJES)} || '# Google Calendar'),
             ${q(COMPARTIR_ANTES)}, ${q(COMPARTIR)}),
             '# Cookies', ${q(TIEMPO)} || '# Cookies'),
             ${q(COOKIES_ANTES)}, ${q(COOKIES)}),
           'BORRADOR', 'CREAR_VERSION'
      FROM empresa.privacidad_versiones v WHERE v.estado = 'PUBLICADA'
       AND NOT EXISTS (SELECT 1 FROM empresa.privacidad_versiones b WHERE b.estado = 'BORRADOR');
  `);
};

export const down = (pgm) => {
  pgm.sql(`DELETE FROM empresa.privacidad_versiones WHERE estado = 'BORRADOR' AND texto LIKE '%# Uso sin internet%';`);
};
