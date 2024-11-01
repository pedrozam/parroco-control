<template>
  <div v-for="menu in dataPrincipal.listMenu" :key="menu.nro_menu">
    <q-expansion-item
      :icon="menu.icono"
      :label="menu.nombre.toUpperCase()"
      v-if="menu.expand"
      :class="clase1"
      group="grupMenu"
      expand-separator
      default-closed

    >
      <div v-for="sm in dataPrincipal.listMenu" :key="sm.nro_menu">
        <q-item
          clickable
          :to="sm.ruta"
          v-if="sm.nro_menu_padre >0 && sm.nro_menu_padre===menu.nro_menu"
          class="bg3-mospa"
        >
          <q-item-section v-if="sm.icono" avatar>
            <q-icon :name="sm.icono" :class="clase1" />
          </q-item-section>
          <q-item-section>
            <q-item-label :class="clase1">>> {{ sm.nombre }}</q-item-label>
            <q-item-label caption :class="clase2">{{
                sm.descripcion
              }}</q-item-label>
          </q-item-section>

        </q-item>
      </div>

    </q-expansion-item>

    <q-item clickable :to="menu.ruta" v-if="!menu.nro_menu_padre && !menu.expand">
      <q-item-section v-if="menu.icono" avatar>
        <q-icon :name="menu.icono" :class="clase1" />
      </q-item-section>
      <q-item-section>
        <q-item-label :class="clase1">{{ menu.nombre.toUpperCase() }}</q-item-label>
        <q-item-label caption :class="clase2">{{
            menu.descripcion
          }}</q-item-label>
      </q-item-section>
    </q-item>

  </div>
</template>

<script setup>

import {onMounted, ref, toRefs} from "vue";
import usePaginaPrincipal from "src/composables/principal/usePaginaPrincipal";

const { dataPrincipal, obtenerMenusPrincipal } = usePaginaPrincipal();
const subMenu=ref([]);

onMounted(() => {
  obtenerDatos();
})

const obtenerDatos =async()=>{
  await obtenerMenusPrincipal();
  subMenu.value=dataPrincipal.value.listMenu;

}


</script>
