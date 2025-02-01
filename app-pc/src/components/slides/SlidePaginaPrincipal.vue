<template>

  <div class="q-pa-md" style="border: 1px solid #dcd6d6;  margin: 2rem;">

    <div class="text-h6 titulo-pp">

      PARROQUIAS QUE CONFIAN EN NOSOTROS:
    </div>
    <q-carousel
      v-model="slide"
      animated
      infinite
      height="400px"
      :interval="9000"
      :autoplay="true"

    >
      <q-carousel-slide
        v-for="(image, index) in images"
        :key="index"
        :name="index"
      >
        <div class="row">
<!--          <q-input
            borderless
            dense
            debounce="300"
            filled
            placeholder="Buscar"
            class="col-12"
          >
            <template v-slot:append>
              <q-icon name="search" />
            </template>
          </q-input>-->
          <q-img class="col-12 col-sm-6 comunicado-dash" :src="image.foto" :alt="'Image ' + (index + 1)"   />

          <div class=" col-12 col-sm-4 comunicado-dash">
            <div class="text-bold">
              Parroquia {{ image.nombre}}
              <br><small>Fecha de creación: {{image.fecha_creacion}}</small>

            </div>
            <div style="margin: 0.5rem 0 1rem 0; text-align: justify;">{{image.descripcion}}</div>
            <q-separator/>
            <div style="padding: 0.5rem;">Zona diocesana: {{image.zona}}



            </div>
          </div>

        </div>
      </q-carousel-slide>

      <!-- Controles personalizados -->
      <q-carousel-control position="top-left" color="primary" :size="140" />
      <q-carousel-control position="bottom-right" color="primary" :size="40" />
    </q-carousel>
  </div>
</template>

<script setup>

import {ref} from "vue";

const slide=ref(0);
const abririmg=(img)=>{

  return process.env.API_URL + "public/imagenes/parroquias/"+img;
}
const images=ref([
  {
    foto:abririmg('2.jpg'),
    nombre:'Nuestra Señora de Copacabana',
    zona:'Las Villas',
    fecha_creacion:'01-01-1980',
    descripcion:'La iglesia, dedicada a la Virgen de Copacabana, patrona de Bolivia, tiene un diseño modesto pero significativo, acorde a las características de un barrio popular. Si bien no se compara en magnitud ni en ornamentación con la Basílica de Copacabana a orillas del Lago Titicaca, es un lugar de devoción muy querido por los feligreses locales.',
  },
  {
    foto:abririmg('3.jpg'),
    nombre:'El Salvador (El tejar)',
    zona:'Munaypata',
    fecha_creacion:'01-01-1976',
    descripcion: 'La parroquia de “El Salvador”, tiene una historia profundamente ligada al desarrollo de la comunidad y al crecimiento de la fe católica en esta área. El Tejar, una zona tradicional y popular de La Paz, ha experimentado cambios significativos a lo largo de los años, y la parroquia ha sido un centro espiritual y social para los habitantes.',
  },

]);



</script>

<style scoped>
/* Puedes agregar estilos personalizados aquí */

.comunicado-dash{
  height: 350px;
  margin: 1rem;
  overflow: hidden;

}

.dirigido-a{
  border-radius: 0.5rem;
  margin: 0 0.5rem 0 0.5rem;
  padding: 0.2rem;
}

</style>
