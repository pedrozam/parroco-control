// Archivos que se descargan en la app de Android (PDF, Excel, respaldos): se guardan en el teléfono, en
// Documentos/Parroco Control, y se ofrece abrirlos o enviarlos. Hasta Android 10 se pide el permiso de almacenamiento; desde
// Android 11 la carpeta Documentos no lo necesita. Si no se puede escribir ahí, se guarda en la memoria de la app y se
// comparte igual.
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const CARPETA = 'Parroco Control';

const aBase64 = (blob) => new Promise((resolve, reject) => {
  const lector = new FileReader();
  lector.onload = () => resolve(String(lector.result).split(',')[1]);
  lector.onerror = () => reject(lector.error);
  lector.readAsDataURL(blob);
});

const pedirPermiso = async () => {
  let { publicStorage } = await Filesystem.checkPermissions();
  if (publicStorage !== 'granted') ({ publicStorage } = await Filesystem.requestPermissions());
  return publicStorage === 'granted';
};

const escribir = (nombre, data, directory) => Filesystem.writeFile({ path: `${CARPETA}/${nombre}`, data, directory, recursive: true });

/** Guarda el archivo y abre el menú de Android para abrirlo (Word, lector de PDF) o enviarlo. */
export const guardarYCompartir = async (blob, nombre) => {
  const data = await aBase64(blob);
  let uri;
  let enDocumentos = false;
  try {
    if (!(await pedirPermiso())) throw new Error('sin permiso');
    ({ uri } = await escribir(nombre, data, Directory.Documents));
    enDocumentos = true;
  } catch {
    // Sin permiso o sin acceso a Documentos: queda en la memoria de la app y se comparte desde ahí.
    ({ uri } = await escribir(nombre, data, Directory.Cache));
  }
  try {
    await Share.share({ title: nombre, files: [uri], dialogTitle: 'Abrir o enviar' });
    return 'compartido';
  } catch (e) {
    if (/cancel/i.test(String(e?.message ?? e))) return enDocumentos ? 'guardado' : 'cancelado';
    if (enDocumentos) return 'guardado';
    throw new Error('No se pudo guardar ni compartir el archivo. Revisa el permiso de almacenamiento de Párroco Control.');
  }
};

/** Sólo guarda (sin abrir el menú de compartir): Documentos/Parroco Control o, si no se puede, Descargas de la app. */
export const guardarEnTelefono = async (blob, nombre) => {
  const data = await aBase64(blob);
  try {
    if (!(await pedirPermiso())) throw new Error('sin permiso');
    await escribir(nombre, data, Directory.Documents);
    return 'Documentos/Parroco Control';
  } catch {
    await escribir(nombre, data, Directory.Data);
    throw new Error('No se pudo guardar en Documentos. Revisa el permiso de almacenamiento de Párroco Control o usa Compartir.');
  }
};
