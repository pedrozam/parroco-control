// Texto de las intenciones de una misa para el celebrante: datos de la misa y, por tipo, un nombre por renglón.
// Recibe el detalle de la misa (GET /misas/:id).
const nombreDia = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString('es-BO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const nombresDe = (t) => String(t ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

export const textoIntenciones = (m) => {
  const dia = nombreDia(m.fecha);
  const lineas = [
    '*Intenciones de la misa*',
    `${dia.charAt(0).toUpperCase()}${dia.slice(1)}, ${String(m.hora).slice(0, 5)}`,
    m.fuera_templo ? m.direccion : m.templo,
    m.celebrante ? `Celebrante: ${m.celebrante}` : null,
  ].filter(Boolean);
  const grupos = new Map();
  for (const i of m.intenciones ?? []) grupos.set(i.tipo_nombre, [...(grupos.get(i.tipo_nombre) ?? []), ...nombresDe(i.nombres)]);
  if (!grupos.size) lineas.push('', 'Sin intenciones anotadas.');
  for (const [tipo, nombres] of grupos) {
    lineas.push('', `*${tipo}* (${nombres.length})`);
    nombres.forEach((n) => lineas.push(`• ${n}`));
  }
  return lineas.join('\n');
};

// Enlace de WhatsApp (wa.me) al celular del celebrante con el texto ya escrito. Celulares de Bolivia: se antepone 591.
export const enlaceWhatsappIntenciones = (m) => (m.celular_celebrante
  ? `https://wa.me/591${m.celular_celebrante}?text=${encodeURIComponent(textoIntenciones(m))}`
  : null);
