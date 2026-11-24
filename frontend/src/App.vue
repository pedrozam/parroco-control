<template>
  <RouterView />
  <PcToasts />
  <PcVisorArchivo />
  <PcSinConexion />
  <PcActualizacionApp v-if="enApp" />
</template>

<script setup>
import { esApp } from '@/services/base';

const enApp = esApp();
</script>
