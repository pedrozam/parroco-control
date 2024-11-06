<template>
  <div class="full-width">
    <q-img :src="imageSaveComputed" style="width: 100%; height: 80%;border-radius: 50%;" />
    <q-file
      class="q-pt-md "
      v-model="image"
      :label="label"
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
    >


      <q-card class="my-card " >

        <q-toolbar-title style="padding: 1rem">Ajusta la imagen</q-toolbar-title>
        <cropper
          style="height: 450px; width: 700px; padding: 4rem"
          ref="cropperRef"
          :src="imageUrl"
          :transitions="true"
          image-restriction="fit-area"
        ></cropper>
        <q-card-section class="q-pa-none flex flex-center">
          <q-btn
            square
            icon="rotate_left"
            @click="rotateImage(-90)"
            style="margin: 1rem 1rem 0 1rem; padding: 1rem;"
            class="bg2-mid"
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
            class="bg2-mid"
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
            icon="cancel"
            @click="cancelImage()"
            style="margin: 1rem 1rem 0 1rem; padding: 1rem;"
            class="bg1-mid text-white"
          >
            <q-tooltip
              anchor="bottom middle"
              self="top middle"
              :offset="[10, 10]"
            >
              Cancelar
            </q-tooltip>
          </q-btn>
          <q-btn
            square
            icon="done"
            @click="okImage()"
            style="margin: 1rem 1rem 0 1rem; padding: 1rem;"
            class="bg2-mid"
          >
            <q-tooltip
              anchor="bottom middle"
              self="top middle"
              :offset="[10, 10]"
            >
              Aceptar
            </q-tooltip>
          </q-btn>
        </q-card-section>
      </q-card>
    </q-dialog>
  </div>
</template>
<script setup>
import { computed, ref, toRefs } from "vue";
import {Cropper, CircleStencil, RectangleStencil} from "vue-advanced-cropper";
import "vue-advanced-cropper/dist/style.css";

const props = defineProps({
  imageSave: String,
  label:String,
});

const emit = defineEmits(["update:imageSave"]);

const { imageSave, label } = toRefs(props);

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
