<template>
  <q-layout view="hHh lpr fFf">

    <q-header elevated class="bg-white text-blue-grey">
      <q-toolbar>
        <q-btn dense flat round icon="menu" @click="toggleLeftDrawer" />

        <q-toolbar-title>
          <q-avatar style="width: 150px; height: 150px;">
            <img src="src/assets/logo_pc_bo.png"  alt="Logo">
          </q-avatar>

        </q-toolbar-title>
      </q-toolbar>
    </q-header>

    <q-drawer show-if-above v-model="leftDrawerOpen" side="left" behavior="desktop" bordered>
      <menus-pagina-principal/>
    </q-drawer>

    <q-page-container>
      <router-view />
    </q-page-container>

<!--    <q-footer style="background:#fff; opacity: 0.9; color:#1d1d1d; padding: 0.5rem; overflow: hidden; ">
      <q-toolbar>
        <q-toolbar-title>

          <div> Copyright © 2024 Pedro Zambrana Rivera, Taller de Grado 2, Universidad Salesiana de Bolivia</div>
        </q-toolbar-title>
      </q-toolbar>
    </q-footer>-->
    <q-footer class="bg-dark text-white" padded>
      <div class="q-gutter-md row">
        <div class="col-2">
          <q-list>
            <q-item to="/link1" clickable>
              <q-item-section>Link 1</q-item-section>
            </q-item>
            <q-item to="/link2" clickable>
              <q-item-section>Link 2</q-item-section>
            </q-item>
          </q-list>
        </div>

        <div class="col-2">
          <q-list>
            <q-item to="/link3" clickable>
              <q-item-section>Link 3</q-item-section>
            </q-item>
            <q-item to="/link4" clickable>
              <q-item-section>Link 4</q-item-section>
            </q-item>
          </q-list>
        </div>

        <div class="col-2">
          <q-list>
            <q-item to="/link5" clickable>
              <q-item-section>Link 5</q-item-section>
            </q-item>
            <q-item to="/link6" clickable>
              <q-item-section>Link 6</q-item-section>
            </q-item>
          </q-list>
        </div>
      </div>

      <div class="text-center q-mt-md q-mb-xs">
        <p>Copyright © 2024 Pedro Zambrana Rivera, Taller de Grado 2, Universidad Salesiana de Bolivia</p>
      </div>
    </q-footer>

  </q-layout>
</template>

<script setup>
import {onMounted, ref} from 'vue'
import MenusPaginaPrincipal from "components/menus/menusPaginaPrincipal.vue";
const leftDrawerOpen = ref(false);
const toggleLeftDrawer =() =>{
  leftDrawerOpen.value = !leftDrawerOpen.value
}
onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload);
})

const handleBeforeUnload = (event) => {
  const message = '¿Estás seguro de que deseas salir? Los cambios no guardados se perderán.';
  event.returnValue = message; // Para la mayoría de los navegadores
  return message; // Para algunos navegadores como Firefox
};
</script>



<style scoped>
.bg-dark {
  background-color: #1a1a1a; /* Color de fondo oscuro */
}
.text-white {
  color: white; /* Color del texto */
}

</style>
