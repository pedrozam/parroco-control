<template>
  <q-card class="my-card" flat bordered>
    <q-img :src="imgSrc" class="imagen_card" />
    <q-card-section>
      <div class="text-overline text-orange-9">Módulo</div>
      <div class="text-h5 q-mt-sm q-mb-xs">{{ title }}</div>
      <div class="text-caption text-grey">{{ caption }}</div>
    </q-card-section>
    <q-card-actions>
      <q-space />
      <q-btn
        color="grey"
        flat
        dense
        :label="expanded ? 'Ver menos' : 'Ver más'"
        :icon="expanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down'"
        @click="toggleExpand"
      />
    </q-card-actions>
    <q-slide-transition>
      <div v-show="expanded" class="bg-brown-14" style="margin: 1rem; padding: 0.2rem;">
        <q-separator />
        <q-card-section class="expanded-content text-white">
          <div>Podrás:</div>
          <div v-for="(item, index) in items" :key="index" class="description">
            <q-icon name="check_circle" size="20px" style="margin: 0.5rem;" /> {{ item }}
          </div>
        </q-card-section>
      </div>
    </q-slide-transition>
  </q-card>
</template>

<script setup>
import { ref } from 'vue';

const props = defineProps({
  imgSrc: String,
  title: String,
  caption: String,
  items: Array,
});

const expanded = ref(false);
const toggleExpand = () => {
  expanded.value = !expanded.value;
};
</script>

<style scoped>
.my-card:hover {
  transform: scale(1.05); /* Efecto de zoom al pasar el mouse */
}

.expanded-content {
  background-color: rgba(255, 255, 255, 0.1); /* Fondo más claro para el contenido expandido */
  padding: 10px; /* Espaciado alrededor del contenido */
  border-radius: 5px; /* Bordes redondeados */
  margin: 1rem;
}

.description {
  margin-top: 10px;
  display: flex;
  align-items: center; /* Alineación vertical */
}

.imagen_card {
  height: 250px;
}

.my-card {
  width: 30%;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.2); /* Sombra para las tarjetas */
  transition: transform 0.2s; /* Animación al pasar el mouse */
  margin: 0.5rem;
}
</style>
