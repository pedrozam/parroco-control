// Arma un calendario iCalendar (RFC 5545) con la hora de Bolivia.
const ZONA = 'America/La_Paz';

const VTIMEZONE = [
  'BEGIN:VTIMEZONE', `TZID:${ZONA}`, 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0400', 'TZNAME:BOT', 'END:STANDARD', 'END:VTIMEZONE',
];

// Texto escapado y líneas de hasta 75 octetos, como pide la norma.
const escapar = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const plegar = (linea) => {
  const partes = [];
  let resto = Buffer.from(linea, 'utf8');
  while (resto.length > 75) {
    let corte = partes.length ? 74 : 75;
    while ((resto[corte] & 0xc0) === 0x80) corte -= 1;
    partes.push(resto.subarray(0, corte).toString('utf8'));
    resto = resto.subarray(corte);
  }
  partes.push(resto.toString('utf8'));
  return partes.join('\r\n ');
};
const local = (v) => String(v).slice(0, 19).replace(/[-:]/g, '').replace(' ', 'T');
const dia = (v) => String(v).slice(0, 10).replace(/-/g, '');
const ahora = () => new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

export const calendarioIcal = ({ nombre, eventos }) => {
  const marca = ahora();
  const lineas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Parroco Control//Calendario//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapar(nombre)}`, `X-WR-TIMEZONE:${ZONA}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', ...VTIMEZONE];
  for (const e of eventos) {
    lineas.push('BEGIN:VEVENT', `UID:${e.tipo.toLowerCase()}-${e.id}@parrocontrol`, `DTSTAMP:${marca}`);
    if (e.todo_el_dia) lineas.push(`DTSTART;VALUE=DATE:${dia(e.inicio)}`);
    else lineas.push(`DTSTART;TZID=${ZONA}:${local(e.inicio)}`, `DTEND;TZID=${ZONA}:${local(e.fin)}`);
    lineas.push(`SUMMARY:${escapar(e.titulo)}`);
    if (e.lugar) lineas.push(`LOCATION:${escapar(e.lugar)}`);
    if (e.celebrante) lineas.push(`DESCRIPTION:${escapar(`Celebrante: ${e.celebrante}`)}`);
    lineas.push(`STATUS:${e.estado === 'CANCELADA' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT');
  }
  lineas.push('END:VCALENDAR');
  return `${lineas.map(plegar).join('\r\n')}\r\n`;
};
