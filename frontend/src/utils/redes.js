// Dominios que acepta una red social (clasificador RED_SOCIAL): "dominios" si tiene varios, o el "dominio" principal.
// WhatsApp, por ejemplo, acepta el chat (wa.me) y los canales de información (whatsapp.com/channel/…).
export const dominiosDe = (atributos) => atributos?.dominios ?? (atributos?.dominio ? [atributos.dominio] : []);

const EJEMPLOS = { 'whatsapp.com': 'https://whatsapp.com/channel/…' };
export const ayudaDireccion = (atributos) => {
  const lista = dominiosDe(atributos);
  return lista.length ? lista.map((d) => EJEMPLOS[d] ?? `https://${d}/…`).join(' o ') : 'https://…';
};
