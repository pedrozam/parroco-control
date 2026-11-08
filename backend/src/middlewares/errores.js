import { ErrorApi } from '../utils/ErrorApi.js';

// Nunca se devuelve el detalle interno: se registra y el cliente recibe un mensaje genérico.
export const manejarErrores = (error, req, res, _next) => {
  if (error instanceof ErrorApi) return res.status(error.estado).json({ mensaje: error.message });
  // P0002: rechazo de negocio que la base lanza para deshacer lo que ya había escrito; su mensaje es para el usuario.
  if (error.code === 'P0002') return res.status(400).json({ mensaje: error.message });
  if (error.type === 'entity.too.large') return res.status(413).json({ mensaje: 'El contenido es demasiado grande' });
  if (error.code === '23514' && /_telefono$/.test(error.constraint)) {
    return res.status(400).json({ mensaje: 'El teléfono debe tener 8 dígitos y no iniciar en 0' });
  }
  if (error.code === '23514' && /_correo$/.test(error.constraint)) {
    return res.status(400).json({ mensaje: 'Indique un correo válido' });
  }
  console.error(`${req.method} ${req.originalUrl}:`, error.message);
  res.status(500).json({ mensaje: 'Ocurrió un error interno. Intente nuevamente.' });
};
