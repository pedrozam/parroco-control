<template>
  <div class="full-width">
    <q-img
      v-if="imageSaveComputed"
      :src="imageSaveComputed"
      style="border-radius: 50%; width: 200px"
    />
    <q-img
      v-else
      src="~/assets/foto.png"
      style="border-radius: 50%; width: 200px"
    />
    <q-file
      class="q-pt-md"
      v-model="image"
      label="Cargar fotografía"
      filled
      dense
      accept=".jpg, image/*"
      @update:model-value="handleUpload()"
    >
      <template v-if="image" v-slot:append>
        <q-icon
          name="cancel"
          @click.stop.prevent="
            image = null;
            imageSaveComputed = null;
          "
          class="cursor-pointer"
        />
      </template>
      <template v-slot:prepend>
        <q-icon name="attachment" />
      </template>
    </q-file>

    <q-dialog
      v-model="card"
      persistent
      transition-show="scale"
      transition-hide="scale"
      full-width
      full-height

    >
      <q-card class="">
        <q-toolbar style=" width: 98.7%"  class="bg1-mid text-white">
          <q-toolbar-title >
            <q-icon name="photo_size_select_small"/> AJUSTAR IMAGEN
          </q-toolbar-title>
          <q-btn
            flat round  icon="close"
            @click="cancelImage()"
          >
            <q-tooltip
              anchor="bottom middle"
              self="top middle"
              :offset="[10, 10]"
            >
              Cancelar
            </q-tooltip>
          </q-btn>

        </q-toolbar>
        <q-card-section class="scroll" >
          <div class="row">
            <div class="col-12 col-sm-1 text-white row">
              <div class="text-blue">Acciones:</div>
              <q-btn
                square
                icon="rotate_left"
                @click="rotateImage(-90)"
                style="margin: 1rem 1rem 0 1rem; padding: 1rem;"
                class="bg2-mid "
              >
                <q-tooltip
                  anchor="bottom middle"
                  self="top middle"
                  :offset="[10, 10]"
                >
                  Girar 90 grados izquierda
                </q-tooltip>
              </q-btn>
              <q-btn
                square
                icon="rotate_right"
                @click="rotateImage(90)"
                style="margin: 1rem 1rem 0 1rem; padding: 1rem;"
                class="bg2-mid "
              >
                <q-tooltip
                  anchor="bottom middle"
                  self="top middle"
                  :offset="[10, 10]"
                >
                  Girar 90 grados derecha
                </q-tooltip>
              </q-btn>

              <q-btn
                square
                icon="done"
                @click="okImage()"
                style="margin: 1rem 1rem 0 1rem; padding: 1rem;"
                class="bg2-mid "
              >
                <q-tooltip
                  anchor="bottom middle"
                  self="top middle"
                  :offset="[10, 10]"
                >
                  Aceptar
                </q-tooltip>
              </q-btn>
            </div>
            <cropper
              style="height: 450px"
              ref="cropperRef"
              :src="imageUrl"
              :stencil-component="CircleStencil"
              :transitions="true"
              image-restriction="fit-area"
              class="col-12 col-sm-10"
            ></cropper>
          </div>
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>
<script setup>
import { computed, ref, toRefs } from "vue";
import { Cropper, CircleStencil } from "vue-advanced-cropper";
import "vue-advanced-cropper/dist/style.css";

const props = defineProps({
  imageSave: String,
});

const emit = defineEmits(["update:imageSave"]);

const { imageSave } = toRefs(props);

const image = ref(null);
const imageUrl = ref("");
const card = ref(false);
const cropperRef = ref(null);

const imageSaveComputed = computed({
  get: () => imageSave.value,
  set: (val) => emit("update:imageSave", val),
});

const handleUpload = () => {
  if (image.value) {
    card.value = true;
    imageUrl.value = URL.createObjectURL(image.value);
  }
};
const rotateImage = (angle) => {
  cropperRef.value.rotate(angle);
};
const cancelImage = () => {
  card.value = false;
  image.value = null;
};
const okImage = () => {
  card.value = false;
  const { canvas } = cropperRef.value.getResult();
  imageSaveComputed.value = canvas.toDataURL();
};
</script>
