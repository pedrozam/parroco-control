<template>
  <label class="block">
    <span class="mb-1.5 block text-sm font-medium text-suave">{{ etiqueta }}<span v-if="requerido" class="text-peligro"> *</span></span>
    <span class="relative block">
      <PcIcono v-if="icono" :nombre="icono" class="absolute top-1/2 left-3 -translate-y-1/2 text-suave" />
      <input
        ref="campo"
        v-model="valor"
        :type="tipoReal"
        :required="requerido"
        :disabled="deshabilitado"
        :autocomplete="autocompletar"
        :placeholder="ayuda"
        :inputmode="regla?.modo ?? modoEntrada"
        :pattern="regla?.patron"
        :title="regla?.mensaje"
        class="min-h-11 w-full rounded-xl border bg-elevada px-3 text-base text-texto transition outline-none placeholder:text-suave/60 focus:border-acento disabled:opacity-50 sm:text-sm"
        :class="[icono && 'pl-10', tipo === 'password' ? 'pr-20' : 'pr-10', errorVisible ? 'border-peligro' : 'border-borde']"
        @blur="tocado = true"
      />
      <span class="absolute top-1/2 right-1 flex -translate-y-1/2 items-center">
        <button v-if="limpiable && valor && !deshabilitado" type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:text-texto" :aria-label="`Limpiar ${etiqueta}`" @click="limpiar">
          <PcIcono nombre="close" :tamano="18" />
        </button>
        <button v-if="tipo === 'password'" type="button" class="flex size-9 items-center justify-center rounded-lg text-suave hover:text-texto" :aria-label="visible ? 'Ocultar contraseña' : 'Mostrar contraseña'" @click="visible = !visible">
          <PcIcono :nombre="visible ? 'visibility_off' : 'visibility'" />
        </button>
      </span>
    </span>
    <span v-if="errorVisible" class="mt-1 block text-sm text-peligro">{{ errorVisible }}</span>
  </label>
</template>

<script setup>
// tipo="email" y tipo="tel" traen su validación: el formulario no se envía si no se cumple.
import { computed, ref } from 'vue';
import { limpiarTelefono, MENSAJE_CORREO, MENSAJE_TELEFONO, PATRON_CORREO, PATRON_TELEFONO } from '@/utils/validaciones';

const modelo = defineModel({ type: [String, Number], default: '' });

const props = defineProps({
  etiqueta: { type: String, required: true },
  tipo: { type: String, default: 'text' },
  icono: { type: String, default: null },
  ayuda: { type: String, default: null },
  error: { type: String, default: null },
  autocompletar: { type: String, default: 'off' },
  modoEntrada: { type: String, default: null },
  requerido: { type: Boolean, default: false },
  deshabilitado: { type: Boolean, default: false },
  limpiable: { type: Boolean, default: true },
  patron: { type: String, default: null }, // expresión regular, por ejemplo la de un tipo de documento
  mensajePatron: { type: String, default: null },
  mayusculas: { type: Boolean, default: false },
});

const REGLAS = {
  email: { patron: PATRON_CORREO, mensaje: MENSAJE_CORREO, modo: 'email', valido: (v) => new RegExp(`^${PATRON_CORREO}$`).test(v) },
  tel: { patron: PATRON_TELEFONO, mensaje: MENSAJE_TELEFONO, modo: 'numeric', valido: (v) => new RegExp(`^${PATRON_TELEFONO}$`).test(v) },
};

const campo = ref(null);
const visible = ref(false);
const tocado = ref(false);

// El atributo pattern ya compara el valor completo: no lleva ^ ni $.
const regla = computed(() => {
  if (!props.patron) return REGLAS[props.tipo] ?? null;
  const patron = props.patron.replace(/^\^|\$$/g, '');
  return { patron, mensaje: props.mensajePatron, valido: (v) => new RegExp(`^${patron}$`).test(v) };
});
const tipoReal = computed(() => (props.tipo === 'password' && visible.value ? 'text' : props.tipo));

// En un teléfono no se puede escribir nada que no sea un dígito válido.
const valor = computed({
  get: () => modelo.value,
  set: (v) => {
    if (props.tipo === 'tel') modelo.value = limpiarTelefono(v);
    else modelo.value = props.mayusculas ? String(v).toUpperCase() : v;
    if (campo.value && props.tipo === 'tel') campo.value.value = modelo.value;
  },
});

const errorVisible = computed(() => {
  if (props.error) return props.error;
  if (!tocado.value || !modelo.value || !regla.value) return null;
  return regla.value.valido(String(modelo.value)) ? null : regla.value.mensaje;
});

const limpiar = () => {
  modelo.value = '';
  tocado.value = false;
  campo.value?.focus();
};
</script>
