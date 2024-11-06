<template>
  <q-layout view="hHh lpr fFf">

    <q-header elevated class="bg-white text-blue-grey">
      <q-toolbar>
        <router-link to="/">
          <img
            :class="{ 'rotate': isRotated }"
            @click="rotateImage"
            src="/src/assets/pc_letras.jpeg"
            alt="Logo"
            style="width: 150px; margin: 0.5rem; cursor: pointer; transition: transform 0.5s;"
          />
        </router-link>

        <div style="margin-left: auto;">
          <q-btn
            @click="toggleModoOscuro"
            :icon="modoOscuro ? 'light_mode' : 'dark_mode'"
            round
            dense
            flat
            :class="{'q-btn-dark': modoOscuro, 'q-btn-light': !modoOscuro}"
            style="font-size: 1rem; margin: 0 1rem 0 0;"
          >
            <q-tooltip>
              {{ modoOscuro ? 'Modo claro' : 'Modo oscuro' }}
            </q-tooltip>
          </q-btn>
          <q-btn dense flat icon="add_home_work"  class="q-mx-sm" @click="onSubscribe"
                 :label="isMobile ? '' : 'Suscríbete'" />
          <q-btn dense flat icon="login" class="q-mx-sm" @click="onLogin"
                 :label="isMobile ? '' : 'Entrar al sistema'" />
          <q-btn dense flat round icon="menu" @click="toggleLeftDrawer" />
        </div>
      </q-toolbar>
    </q-header>

    <q-drawer show-if-above v-model="leftDrawerOpen" side="right" behavior="desktop" bordered>
      <img
        src="/src/assets/logo_pc_bo.png"
        alt="Logo"
        style="width: 100%;"
      />
      <q-separator/>
      <menus-pagina-principal
        @closeMenu="closeMenu"

      />
    </q-drawer>

    <q-page-container>
      <router-view />
    </q-page-container>
    <footer-pagina-principal/>

  </q-layout>
</template>

<script setup>
import {onMounted, ref} from 'vue'
import MenusPaginaPrincipal from "components/menus/menusPaginaPrincipal.vue";
import {useQuasar} from "quasar";
import FooterPaginaPrincipal from "components/footers/FooterPaginaPrincipal.vue";
import {useRouter} from "vue-router";
const $q = useQuasar();
const leftDrawerOpen = ref(false);
const isMobile = ref(window.innerWidth < 600);
const isRotated = ref(false);
const router = useRouter();
const toggleLeftDrawer =() =>{
  leftDrawerOpen.value = !leftDrawerOpen.value
}
const modoOscuro = ref($q.dark.isActive);

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener('resize', () => {
    isMobile.value = window.innerWidth < 600;
  });
  leftDrawerOpen.value=false;
})
const rotateImage = () => {
  isRotated.value = !isRotated.value; // Alterna la rotación
};
const handleBeforeUnload = (event) => {
  const message = '¿Estás seguro de que deseas salir? Los cambios no guardados se perderán.';
  event.returnValue = message; // Para la mayoría de los navegadores
  return message; // Para algunos navegadores como Firefox
};


const toggleModoOscuro = () => {
  modoOscuro.value = !modoOscuro.value;
  $q.dark.set(modoOscuro.value);
};

const onSubscribe = () => {
  // Lógica para suscribirse
  router.push('/pp/planes-precios');
  leftDrawerOpen.value=false;
};

const onLogin = () => {
  // Lógica para entrar al sistema
  router.push('/pp/login');
  leftDrawerOpen.value=false;
};

const closeMenu=()=>{
  leftDrawerOpen.value=false;
}
</script>



<style scoped>
.bg-dark {
  background-color: #1a1a1a; /* Color de fondo oscuro */
}
.text-white {
  color: white; /* Color del texto */
}
.rotate {
  transform: rotateY(360deg); /* Rotación vertical */

}
</style>
