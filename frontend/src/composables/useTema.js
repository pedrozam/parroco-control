import { ref } from 'vue';

const tema = ref(document.documentElement.dataset.tema === 'claro' ? 'claro' : 'oscuro');

export const useTema = () => {
  const alternar = () => {
    tema.value = tema.value === 'claro' ? 'oscuro' : 'claro';
    if (tema.value === 'claro') document.documentElement.dataset.tema = 'claro';
    else delete document.documentElement.dataset.tema;
    try {
      localStorage.setItem('pc-tema', tema.value);
    } catch {
      // Sin almacenamiento, el tema dura lo que dure la página.
    }
  };
  return { tema, alternar };
};
