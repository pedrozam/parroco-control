<template>
  <q-page class="flex flex-center row">
    <slide-pagina-principal class="col-12"/>
  </q-page>
</template>

<script>
import { defineComponent } from 'vue'
import SlidePaginaPrincipal from "components/slides/SlidePaginaPrincipal.vue";


export default defineComponent({
  name: 'IndexPage',
  components: { SlidePaginaPrincipal}
})
</script>
