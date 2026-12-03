// Datos de contacto del feligrés elegido en un formulario.
import { api } from '@/services/api';

// Ficha del feligrés (GET /personas/:id); null si no se puede consultar.
export const fichaFeligres = async (id) => (id ? api.get(`/personas/${id}`).catch(() => null) : null);

// Llena en el formulario lo que el feligrés tiene registrado. «campos» relaciona el campo del formulario con el de la
// ficha, por ejemplo { telefono: 'celular' }. Lo que no tiene registrado no cambia lo escrito.
export const llenarDesdeFeligres = (form, ficha, campos) => {
  if (!ficha) return;
  for (const [destino, origen] of Object.entries(campos)) {
    if (ficha[origen]) form[destino] = ficha[origen];
  }
};

// Al guardar, lo nuevo que se escribió pasa al registro del feligrés. Devuelve el aviso para mostrar, o null si no
// cambió nada. Si falla (por ejemplo, el perfil no ve a esa persona), el formulario ya se guardó y sólo se avisa.
export const actualizarFeligres = async (id, datos) => {
  if (!id) return null;
  const limpios = Object.fromEntries(Object.entries(datos).filter(([, v]) => String(v ?? '').trim()));
  if (!Object.keys(limpios).length) return null;
  try {
    const { mensaje, id: cambios } = await api.post('/personas/contacto', { id_persona: id, ...limpios });
    return cambios > 0 ? mensaje : null;
  } catch (e) {
    return `No se actualizó el registro del feligrés: ${e.message}`;
  }
};
