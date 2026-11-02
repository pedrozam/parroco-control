import { ref } from 'vue';
import { useToasts } from '@/stores/toasts';

// Estado de carga y manejo de errores común a todas las pantallas.
export const useCarga = () => {
  const cargando = ref(false);
  const toasts = useToasts();

  const ejecutar = async (accion) => {
    cargando.value = true;
    try {
      return await accion();
    } catch (e) {
      toasts.error(e.message);
      return undefined;
    } finally {
      cargando.value = false;
    }
  };

  return { cargando, ejecutar };
};
