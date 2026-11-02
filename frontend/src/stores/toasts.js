import { ref } from 'vue';
import { defineStore } from 'pinia';

let siguiente = 1;

export const useToasts = defineStore('toasts', () => {
  const lista = ref([]);

  const quitar = (id) => {
    lista.value = lista.value.filter((t) => t.id !== id);
  };

  const mostrar = (texto, tono = 'exito') => {
    const id = siguiente++;
    lista.value.push({ id, texto, tono });
    setTimeout(() => quitar(id), 5000);
  };

  return { lista, quitar, exito: (t) => mostrar(t, 'exito'), error: (t) => mostrar(t, 'peligro') };
});
