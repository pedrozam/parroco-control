import { useRouter } from 'vue-router';

// Las fichas abren en un dialog sobre su listado y tienen ruta propia, para que un enlace las abra
// directo. Al cerrar se vuelve de donde se vino; si se entró por el enlace, al listado.
export const useCerrarDialogo = (listado) => {
  const router = useRouter();
  return () => (window.history.state?.back ? router.back() : router.push(listado));
};
