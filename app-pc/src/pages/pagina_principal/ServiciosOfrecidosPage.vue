<template>
  <div class="section-title animated-title">Servicios ofrecidos</div>
  <p style="margin: 1rem;">Todas las parroquias que se suscriben al sistema, pueden solicitar servicios externos a la parroquia, pudiendo contactarlos de nuestro banco de servicios existente.</p>
  <div class="q-pa-md">
    <q-btn
      label="Regístrate como servicio externo"
      color="primary"
      flat
      class="register-button"
      @click="onRegisterClick"
      icon="person_add"
    />

    <div class="q-gutter-md q-mt-md row justify-center">
      <q-card v-for="service in services" :key="service.title" class="my-card" :style="{ backgroundColor: service.color }">
        <q-card-section>
          <q-icon :name="service.icon" size="50px" class="q-mb-md" />
          <div class="text-h6">{{ service.title }}</div>
          <div class="text-caption">{{ service.description }}</div>
        </q-card-section>
      </q-card>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';

const services = ref([
  {
    title: 'Mantenimiento y Reparaciones',
    description: 'Servicios de plomería, electricidad y carpintería.',
    icon: 'build',
    color: '#81C784', // Verde claro
  },
  {
    title: 'Servicios de Limpieza',
    description: 'Limpieza de instalaciones y mantenimiento general.',
    icon: 'cleaning_services',
    color: '#64B5F6', // Azul claro
  },
  {
    title: 'Asesoría Legal',
    description: 'Servicios legales para asuntos civiles y eclesiásticos.',
    icon: 'gavel',
    color: '#FFB74D', // Amarillo
  },
  {
    title: 'Imprenta y Publicidad',
    description: 'Diseño e impresión de materiales promocionales.',
    icon: 'print',
    color: '#F06292', // Rosa
  },
  {
    title: 'Tecnología de la Información',
    description: 'Soporte técnico y desarrollo de sistemas informáticos.',
    icon: 'computer',
    color: '#64B5F6', // Azul claro
  },
  {
    title: 'Marketing y Comunicación',
    description: 'Consultoría en estrategias de comunicación.',
    icon: 'campaign',
    color: '#FFD54F', // Amarillo claro
  },
  {
    title: 'Seguridad',
    description: 'Servicios de seguridad privada para eventos.',
    icon: 'security',
    color: '#E57373', // Rojo claro
  },
  {
    title: 'Eventos y Catering',
    description: 'Servicios de catering y organización de eventos.',
    icon: 'local_dining',
    color: '#81D4FA', // Azul más claro
  },
  {
    title: 'Transporte',
    description: 'Servicios de transporte para actividades.',
    icon: 'directions_car',
    color: '#F48FB1', // Rosa claro
  },
  {
    title: 'Formación y Capacitación',
    description: 'Talleres y cursos de formación.',
    icon: 'school',
    color: '#B2DFDB', // Verde agua
  },
  {
    title: 'Servicios de Salud',
    description: 'Consultas médicas o psicológicas.',
    icon: 'local_hospital',
    color: '#FFAB91', // Naranja claro
  },
  {
    title: 'Proyectos de Desarrollo Comunitario',
    description: 'Asesoría en la implementación de proyectos sociales.',
    icon: 'groups',
    color: '#C5E1A5', // Verde claro
  },
]);

const onRegisterClick = () => {
  // Acción al hacer clic en el botón de registro
  console.log("Registro como servicio externo");
};
</script>

<style scoped>
.my-card {
  width: 300px;
  transition: transform 0.3s;
}

.my-card:hover {
  transform: scale(1.05); /* Efecto de zoom al pasar el mouse */
}

.register-button {
  margin: 0 auto;
  display: block;
  transition: background-color 0.3s;
}

.register-button:hover {
  background-color: rgba(0, 0, 0, 0.1); /* Efecto hover */
}
</style>
