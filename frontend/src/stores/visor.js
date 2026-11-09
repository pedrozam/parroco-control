import { ref } from 'vue';
import { defineStore } from 'pinia';

// Archivo que se está viendo dentro del sistema (foto o PDF), en lugar de abrir otra pestaña.
export const useVisor = defineStore('visor', () => {
  const actual = ref(null);

  const cerrar = () => {
    if (actual.value?.propia) URL.revokeObjectURL(actual.value.url);
    actual.value = null;
  };

  // url: dirección del archivo; propia indica que la creó el visor y debe liberarla al cerrar.
  const mostrar = ({ url, tipo, nombre, propia = false }) => {
    cerrar();
    actual.value = { url, tipo: tipo ?? '', nombre: nombre ?? 'archivo', propia };
  };

  const mostrarBlob = (b, nombre) => {
    const ext = b.type === 'application/pdf' ? '.pdf' : b.type.startsWith('image/') ? `.${b.type.split('/')[1].replace('jpeg', 'jpg')}` : '';
    mostrar({ url: URL.createObjectURL(b), tipo: b.type, nombre: nombre ?? `archivo${ext}`, propia: true });
  };

  return { actual, mostrar, mostrarBlob, cerrar };
});
