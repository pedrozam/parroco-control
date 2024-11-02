<template>

  <div v-for="menu in dataPrincipal.listMenu" :key="menu.nro_menu">
    <q-expansion-item
      :icon="menu.icono"
      :label="menu.nombre.toUpperCase()"
      v-if="menu.expand"
      class="c1"
      group="grupMenu"
      expand-separator
      default-closed

    >
      <div v-for="sm in dataPrincipal.listMenu" :key="sm.nro_menu">
        <q-item
          clickable
          @click="abrirMenu(sm.ruta)"
          v-if="sm.nro_menu_padre >0 && sm.nro_menu_padre===menu.nro_menu"
          class="c1 bg3"
        >
          <q-item-section v-if="sm.icono" avatar>
            <q-icon :name="sm.icono" class="text-blue-7" />
          </q-item-section>
          <q-item-section >
            <q-item-label> {{ sm.nombre }}</q-item-label>
            <q-item-label caption class="text-blue-7">{{
                sm.descripcion
              }}</q-item-label>
          </q-item-section>

        </q-item>
      </div>

    </q-expansion-item>

    <q-item clickable @click="abrirMenu(menu.ruta)" v-if="!menu.nro_menu_padre && !menu.expand">
      <q-item-section v-if="menu.icono" avatar>
        <q-icon :name="menu.icono" class="c1" />
      </q-item-section>
      <q-item-section>
        <q-item-label class="c1">{{ menu.nombre.toUpperCase() }}</q-item-label>
        <q-item-label caption class="c2">{{
            menu.descripcion
          }}</q-item-label>
      </q-item-section>
    </q-item>

  </div>
</template>

<script setup>

import {onMounted, ref, toRefs} from "vue";
import usePaginaPrincipal from "src/composables/principal/usePaginaPrincipal";
import {useRouter} from "vue-router";

const router = useRouter();

const { dataPrincipal, obtenerMenusPrincipal } = usePaginaPrincipal();
const subMenu=ref([]);
const props = defineProps({
  leftDrawerOpen: Boolean,
});
const { leftDrawerOpen} = toRefs(props);
onMounted(() => {
  obtenerDatos();
})

const obtenerDatos =async()=>{
  await obtenerMenusPrincipal();
  subMenu.value=dataPrincipal.value.listMenu;

}


const abrirMenu=(ruta)=>{
  leftDrawerOpen.value=!leftDrawerOpen.value;
  router.push(ruta);

}

</script>
