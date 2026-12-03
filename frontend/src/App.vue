<template>
  <RouterView />
  <PcToasts />
  <PcVisorArchivo />
  <PcSinConexion />
  <PcMantenimiento />
  <PcActualizacionApp v-if="enApp" />
</template>

<script setup>
import { esApp } from '@/services/base';

const enApp = esApp();
</script>
