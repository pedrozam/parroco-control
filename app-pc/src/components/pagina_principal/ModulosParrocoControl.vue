<template>
  <div class="row">
    <ModuleCard
      v-for="(module, index) in modules"
      :key="index"
      :imgSrc="module.imgSrc"
      :title="module.title"
      :caption="module.caption"
      :items="module.items"
    />
  </div>
</template>

<script setup>
import ModuleCard from './ModuleCard.vue';
const abririmg=(img)=>{
  return process.env.API_URL + "public/imagenes/modulos/"+img;
}



const modules = [
  {
    imgSrc: abririmg('sacramentos.jpg'),
    title: 'Sacramentos',
    caption: 'Para el registro de solicitudes de sacramentos de la parroquia, según los requisitos que se solicite.',
    items: [
      'Crear sacramentos',
      'Establecer los requisitos para acceder al sacramento',
      'Migración de registros antiguos, según libros u otro registro',
      'Programar la fecha de los sacramentos',
      'Notificaciones por correo o WhatsApp, para pedir requisitos u otros',
      'Crear y organizar los cursos sacramentales o catequesis.'
    ]
  },
  {
    imgSrc: abririmg('web.jpg'),
    title: 'Web y redes sociales',
    caption: 'Gestión de tu sitio web oficial y redes sociales, tu vista en la internet de tu parroquia.',
    items: [
      'Crear y administrar la publicación de noticias de la parroquia',
      'Publicar homilias importantes.',
      'Gestionar las redes sociales',
      'Crear las rutas para poder recibir apoyos y donativos',
      'Publicar mecanismos de contacto y Horarios de Atención',
      'Publicar las actividades de la parroquia'
    ]
  },
  {
    imgSrc: abririmg('infraestructura.jpeg'),
    title: 'Infraestructura y activos',
    caption: 'Te permite gestionar la infraestructura con la que cuenta la parroquia, pudiendo crear inventarios y control de activos.',
    items: [
      'Tener un registro de los activos',
      'Crear obligaciones y gastos recurrentes',
      'Controlar construcciones y arreglos',
      'Solicitar servicios externos'
    ]
  },
  {
    imgSrc: abririmg('misas.jpg'),
    title: 'Organización de misas',
    caption: 'Para registrar el cronograma de misas habitual, y tener un registro de intenciones para cada misa, además de asignar el sacerdote responsable.',
    items: [
      'Anotar los horarios de misa regular',
      'Registrar las intenciones para las misas.',
      'Asignar responsables, como el sacerdote, lectores, cantores.',
      'Llevar tu registro de colectas o aportes en especie.'
    ]
  },
  {
    imgSrc: abririmg('grupos.jpeg'),
    title: 'Grupos de la parroquia',
    caption: 'Podrás tener un registro de los grupos o ministerios con los que cuenta la parroquia, lo que te ayudará en tu plan pastoral.',
    items: [
      'Registro de grupos e identificación del o los responsables.',
      'Responsabilidades que llevan',
      'Ellos podrán registrar su movimiento.',
      'Sus miembros podrán registrarse como parte de cada grupo.'
    ]
  },
  {
    imgSrc: abririmg('clero.jpg'),
    title: 'Clero',
    caption: 'Te permitirá crear a los miembros del clero que son parte de la parroquia, así como realizar las asignaciones de trabajos que correspondan.',
    items: [
      'Asignar misas, confesiones, sacramentos o catequesis',
      'Configurar los horarios de disponibilidad de cada miembro.',
      'Asignación de responsabilidades'
    ]
  },
  {
    imgSrc: abririmg('actividades.jpg'),
    title: 'Actividades',
    caption: 'Para gestionar eventos, actividades, festividades o fechas importantes de la parroquia.',
    items: [
      'Crear y configurar actividades',
      'Llevar un control de las recaudaciones y/o ventas',
      'Asignar beneficiarios',
      'Tener un control de los resultados y logros alcanzados.'
    ]
  },
  {
    imgSrc: abririmg('contabilidad.jpeg'),
    title: 'Control de gastos e ingresos',
    caption: 'Gestión económica de la parroquia, donde se establece el alcance de la oficina parroquial.',
    items: [
      'Configurar tus cuentas, sean bancarias, caja chica, o en efectivo.',
      'Asignar cajas chicas a responsables.',
      'Controlar los ingresos de la parroquia.',
      'Controlar los gastos recurrentes y que se generen a diario.'
    ]
  }
];
</script>

<style scoped>
.row {
  display: flex;
  flex-wrap: wrap;
}
</style>
