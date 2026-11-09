<template>
  <div>
    <p v-if="f.grupo_sanguineo_nombre"><b>Sangre:</b> {{ f.grupo_sanguineo_nombre }}</p>
    <p v-if="f.alergias"><b>Alergias:</b> {{ f.alergias }}</p>
    <p v-if="f.enfermedades"><b>Enfermedades:</b> {{ f.enfermedades }}</p>
    <p v-if="f.medicamentos"><b>Medicamentos:</b> {{ f.medicamentos }}</p>
    <p v-if="f.seguro"><b>Seguro:</b> {{ f.seguro }}</p>
    <p v-if="f.observaciones"><b>Observaciones:</b> {{ f.observaciones }}</p>
    <p v-for="(c, k) in f.contactos ?? []" :key="k">{{ c.nombre }} ({{ c.parentesco_nombre }}): <a :href="`tel:${c.celular}`" class="text-acento">{{ c.celular }}</a></p>
  </div>
</template>

<script setup>
defineProps({ f: { type: Object, required: true } });
</script>
