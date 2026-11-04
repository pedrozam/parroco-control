<template>
  <PcDialog :model-value="Boolean(clave)" titulo="Entregue esta contraseña" @update:model-value="clave = null">
    <p class="text-sm text-suave">El usuario quedó creado, pero no se pudo enviar el correo. Entréguele esta contraseña temporal: deberá cambiarla al entrar. No se volverá a mostrar.</p>
    <div class="mt-3 flex items-center gap-2 rounded-xl bg-elevada p-3">
      <code class="min-w-0 flex-1 font-mono text-lg break-all select-all">{{ clave }}</code>
      <PcBoton variante="secundario" icono="content_copy" @click="copiar">{{ copiada ? 'Copiada' : 'Copiar' }}</PcBoton>
    </div>
    <template #pie><PcBoton @click="clave = null">Listo</PcBoton></template>
  </PcDialog>
</template>

<script setup>
import { ref, watch } from 'vue';

const clave = defineModel({ type: String, default: null });
const copiada = ref(false);

watch(clave, () => { copiada.value = false; });

const copiar = async () => {
  await navigator.clipboard?.writeText(clave.value).catch(() => {});
  copiada.value = true;
};
</script>
