import { urlApi } from '@/services/base';

// Dirección de una foto del portal: las incluidas vienen con la página; las subidas, de la API.
export const urlImagenPortal = (i) => (i.incluida ? i.archivo : urlApi(`/publico/imagenes/${i.archivo}`));

// Las que vienen con el sistema: se usan si el portal no responde o si un lugar se quedó sin fotos.
const DEFECTO = {
  PORTADA: { archivo: '/img/portal/parroquia-plaza.webp', descripcion: 'Patio y templo de una parroquia en La Paz' },
  PEREGRINACIONES: { archivo: '/img/portal/galeria-1.webp', descripcion: 'Iglesia celeste con torre entre montañas verdes' },
  SEGURIDAD: { archivo: '/img/portal/parroquia-fachada.webp', descripcion: 'Fachada de un templo con una gran cruz blanca' },
  INGRESO: { archivo: '/img/portal/parroquia-fachada.webp', descripcion: 'Fachada de un templo con una gran cruz blanca' },
};

const barajar = (lista) => {
  const x = [...lista];
  for (let i = x.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [x[i], x[j]] = [x[j], x[i]];
  }
  return x;
};

// Elige al azar las fotos de esta visita: { PORTADA: {src, alt}, ..., GALERIA: [{src, alt}] }. `lugares` es lo que
// devuelve la API ({ LUGAR: { muestra, imagenes } }), o null si no respondió.
export const elegirFotos = (lugares) => {
  const foto = (i) => ({ src: urlImagenPortal(i), alt: i.descripcion });
  const elegidas = (lugar, cantidad) => barajar(lugares?.[lugar]?.imagenes ?? []).slice(0, cantidad).map(foto);
  const una = (lugar) => elegidas(lugar, 1)[0] ?? foto({ ...DEFECTO[lugar], incluida: true });
  return {
    PORTADA: una('PORTADA'),
    PEREGRINACIONES: una('PEREGRINACIONES'),
    SEGURIDAD: una('SEGURIDAD'),
    INGRESO: una('INGRESO'),
    GALERIA: lugares ? elegidas('GALERIA', lugares.GALERIA?.muestra ?? 5)
      : ['galeria-1', 'galeria-2', 'galeria-3', 'galeria-4', 'galeria-5'].map((g) => ({ src: `/img/portal/${g}.webp`, alt: '' })),
  };
};

// Achica una foto en el navegador antes de subirla: el lado mayor queda en `lado` píxeles como máximo y se guarda en WebP
// (o en JPG si el navegador no sabe escribir WebP). Respeta la orientación que trae la foto del celular.
export const achicarImagen = async (archivo, { lado = 1920, calidad = 0.82 } = {}) => {
  const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
  const ancho = Math.round(bitmap.width * escala);
  const alto = Math.round(bitmap.height * escala);
  const lienzo = document.createElement('canvas');
  Object.assign(lienzo, { width: ancho, height: alto });
  lienzo.getContext('2d').drawImage(bitmap, 0, 0, ancho, alto);
  bitmap.close();
  const comoBlob = (tipo) => new Promise((resolver) => { lienzo.toBlob(resolver, tipo, calidad); });
  let blob = await comoBlob('image/webp');
  if (blob?.type !== 'image/webp') blob = await comoBlob('image/jpeg');
  if (!blob) throw new Error('No se pudo preparar la foto');
  return { blob, ancho, alto };
};

// Logotipo para documentos impresos: PNG (conserva el fondo transparente), con el lado mayor en `lado` píxeles como máximo.
// Los PDF no aceptan WebP.
export const prepararLogo = async (archivo, { lado = 600 } = {}) => {
  const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' });
  const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
  const lienzo = document.createElement('canvas');
  Object.assign(lienzo, { width: Math.round(bitmap.width * escala), height: Math.round(bitmap.height * escala) });
  lienzo.getContext('2d').drawImage(bitmap, 0, 0, lienzo.width, lienzo.height);
  bitmap.close();
  const blob = await new Promise((resolver) => { lienzo.toBlob(resolver, 'image/png'); });
  if (!blob) throw new Error('No se pudo preparar el logotipo');
  return blob;
};
