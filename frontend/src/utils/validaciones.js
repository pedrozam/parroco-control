// Reglas comunes de los campos. La base aplica las mismas con f_correo_valido y f_telefono_valido.
export const PATRON_CORREO = '[^@\\s]+@[^@\\s]+\\.[^@\\s]+';
export const PATRON_TELEFONO = '[1-9][0-9]{7}';
export const LARGO_TELEFONO = 8;

export const MENSAJE_CORREO = 'Ingrese un correo válido, por ejemplo nombre@dominio.com';
export const MENSAJE_TELEFONO = 'Debe tener 8 dígitos y no iniciar en 0';

// Al pegar un número también llegan separadores o el código de país, como +591 601-40028.
export const limpiarTelefono = (valor) =>
  String(valor ?? '').trim().replace(/^\+591/, '').replace(/\D/g, '').replace(/^0+/, '').slice(0, LARGO_TELEFONO);

// Para datos externos: devuelve el teléfono sólo si ya cumple la regla.
export const telefonoValido = (valor) => {
  const t = limpiarTelefono(valor);
  return new RegExp(`^${PATRON_TELEFONO}$`).test(t) ? t : '';
};
