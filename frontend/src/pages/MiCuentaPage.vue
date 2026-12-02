<template>
  <PcPageHeader titulo="Mi cuenta" descripcion="Sus datos de acceso a Párroco Control" />

  <div v-if="cuenta" class="max-w-2xl space-y-4">
    <section class="rounded-2xl border border-borde bg-superficie p-5">
      <h2 class="font-semibold">{{ cuenta.nombre }}</h2>
      <p class="mt-1 text-sm break-all text-suave">{{ cuenta.correo }}</p>
    </section>

    <section class="flex flex-col gap-3 rounded-2xl border border-borde bg-superficie p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 class="font-semibold">Contraseña</h2>
        <p class="mt-1 text-sm text-suave">Al cambiarla se cierran sus sesiones en otros dispositivos.</p>
      </div>
      <PcBoton variante="secundario" icono="key" class="shrink-0" @click="abrirPassword">Cambiar</PcBoton>
    </section>

    <section class="flex flex-col gap-3 rounded-2xl border border-borde bg-superficie p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="font-semibold">Verificación en dos pasos</h2>
          <PcEstadoBadge :texto="cuenta.mfaActivo ? 'Activada' : 'Desactivada'" :tono="cuenta.mfaActivo ? 'exito' : 'neutro'" />
        </div>
        <p class="mt-1 text-sm text-suave">
          {{ cuenta.mfaObligatorio
            ? 'Su perfil la exige: cada vez que ingrese le enviaremos un código a su correo.'
            : 'Además de su contraseña, cada vez que ingrese le pediremos un código enviado a su correo.' }}
        </p>
      </div>
      <PcBoton v-if="!cuenta.mfaObligatorio" variante="secundario" icono="shield" class="shrink-0" @click="abrirMfa">{{ cuenta.mfaActivo ? 'Desactivar' : 'Activar' }}</PcBoton>
    </section>

    <section v-if="cuenta.googleDisponible && !enApp" class="rounded-2xl border border-borde bg-superficie p-5">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="font-semibold">Ingreso con Google</h2>
        <PcEstadoBadge :texto="cuenta.googleVinculado ? 'En uso' : 'Sin usar'" :tono="cuenta.googleVinculado ? 'exito' : 'neutro'" />
      </div>
      <p class="mt-1 text-sm text-suave">Puede ingresar con la cuenta de Google de {{ cuenta.correo }}, sin escribir su contraseña.</p>
    </section>

    <!-- Calendario de la parroquia en Google Calendar: sólo para quien ve el calendario de la parroquia elegida. -->
    <section v-if="google" id="google-calendar" class="rounded-2xl border border-borde bg-superficie p-5">
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <h2 class="font-semibold">Mi calendario en Google</h2>
        <PcEstadoBadge :texto="google.conexion ? (google.conexion.estado === 'ERROR' ? 'Con error' : 'Conectado') : 'Sin conectar'" :tono="google.conexion ? (google.conexion.estado === 'ERROR' ? 'peligro' : 'exito') : 'neutro'" />
      </div>
      <p class="mb-4 text-sm text-suave">Sus misas, sacramentos y actividades de {{ sesion.parroquia?.nombre ?? 'la parroquia' }} en su Google Calendar y en el celular.</p>
      <PcGoogleCalendar :datos="google" @cambio="(g) => (google = g)" />
    </section>
  </div>

  <PcDialog v-model="dialogoPassword" titulo="Cambiar contraseña">
    <form id="form-password" class="space-y-4" @submit.prevent="guardarPassword">
      <PcInput v-model="pass.actual" etiqueta="Contraseña actual" tipo="password" autocompletar="current-password" requerido />
      <PcInput v-model="pass.nueva" etiqueta="Nueva contraseña" tipo="password" autocompletar="new-password" requerido />
      <PcInput v-model="pass.repetida" etiqueta="Repita la nueva contraseña" tipo="password" autocompletar="new-password" requerido :error="distintas ? 'Las contraseñas no coinciden' : null" />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarPassword" />
      <PcBoton variante="secundario" @click="dialogoPassword = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-password" :cargando="guardando" :deshabilitado="distintas">Guardar</PcBoton>
    </template>
  </PcDialog>

  <PcDialog v-model="dialogoMfa" :titulo="`${cuenta?.mfaActivo ? 'Desactivar' : 'Activar'} la verificación en dos pasos`"
            :descripcion="codigoEnviado ? 'Escriba el código que le enviamos a su correo.' : 'Confirme su contraseña y le enviaremos un código a su correo.'">
    <form id="form-mfa" class="space-y-4" @submit.prevent="enviarMfa">
      <PcInput v-if="!codigoEnviado" v-model="mfa.password" etiqueta="Contraseña" tipo="password" autocompletar="current-password" requerido />
      <PcInput v-else v-model="mfa.codigo" etiqueta="Código" icono="pin" autocompletar="one-time-code" modo-entrada="numeric" requerido />
    </form>
    <template #pie>
      <PcBotonLimpiar class="sm:mr-auto" @click="limpiarMfa" />
      <PcBoton variante="secundario" @click="dialogoMfa = false">Cancelar</PcBoton>
      <PcBoton tipo="submit" form="form-mfa" :cargando="guardando">{{ codigoEnviado ? 'Confirmar' : 'Enviar código' }}</PcBoton>
    </template>
  </PcDialog>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api } from '@/services/api';
import { esApp } from '@/services/base';
import { useCarga } from '@/composables/useCarga';
import { useToasts } from '@/stores/toasts';
import { useSesion } from '@/stores/sesion';

const toasts = useToasts();
// Vincular Google necesita volver a la web: en la app de Android no se ofrece.
const enApp = esApp();
const { cargando: guardando, ejecutar } = useCarga();

const cuenta = ref(null);
const sesion = useSesion();
const google = ref(null);
const dialogoPassword = ref(false);
const dialogoMfa = ref(false);
const codigoEnviado = ref(false);
const pass = reactive({ actual: '', nueva: '', repetida: '' });
const mfa = reactive({ password: '', codigo: '' });
const distintas = computed(() => Boolean(pass.repetida) && pass.nueva !== pass.repetida);

const cargar = () => ejecutar(async () => {
  cuenta.value = await api.get('/auth/cuenta');
  // Sin acceso al calendario de la parroquia (o fuera de una parroquia), la sección no se muestra.
  google.value = sesion.idParroquia ? await api.get('/pastoral/google').catch(() => null) : null;
});

const limpiarPassword = () => Object.assign(pass, { actual: '', nueva: '', repetida: '' });
const limpiarMfa = () => Object.assign(mfa, { password: '', codigo: '' });

const abrirPassword = () => {
  limpiarPassword();
  dialogoPassword.value = true;
};

const guardarPassword = () => ejecutar(async () => {
  const { mensaje } = await api.post('/auth/cambiar-password', { actual: pass.actual, nueva: pass.nueva });
  dialogoPassword.value = false;
  toasts.exito(mensaje);
});

const abrirMfa = () => {
  limpiarMfa();
  codigoEnviado.value = false;
  dialogoMfa.value = true;
};

const enviarMfa = () => ejecutar(async () => {
  if (!codigoEnviado.value) {
    const { mensaje } = await api.post('/auth/mfa/codigo', { password: mfa.password });
    codigoEnviado.value = true;
    toasts.exito(mensaje);
    return;
  }
  const { mensaje } = await api.post('/auth/mfa', { activo: !cuenta.value.mfaActivo, codigo: mfa.codigo });
  dialogoMfa.value = false;
  toasts.exito(mensaje);
  cuenta.value = await api.get('/auth/cuenta');
});

onMounted(cargar);
</script>
