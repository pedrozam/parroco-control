<template>
  <q-footer class="bg-dark text-white" padded style="position:relative;">
    <div class="q-gutter-md row" style="padding: 2rem;">
      <div class="col-12 col-sm-2">
        <div style="margin: 0 0.5rem 0.5rem 0">Contáctanos</div>
        <q-separator class="bg2" style="width: 40%; margin: 0 0 1.5rem 0"/>
        <q-list class="row">
          <q-item to="/" clickable class="col-4">
            <q-item-section >
              <img
                src="~src/assets/rrss/whatsaap.png"
                alt="Logo"
                style="width: 40px; height: 40px; "
              />
            </q-item-section>
          </q-item>
          <q-item to="/" clickable class="col-4">
            <q-item-section >
              <img
                src="~src/assets/rrss/telegram.png"
                alt="Logo"
                style="width: 32px; height: 32px; "
              />
            </q-item-section>
          </q-item>
          <q-item to="/" clickable class="col-4">
            <q-item-section >
              <img
                src="~src/assets/rrss/gmail.png"
                alt="Logo"
                style="width: 32px; height: 32px; "
              />
            </q-item-section>
          </q-item>

        </q-list>
      </div>

      <div class="col-12 col-sm-3">
        <div style="margin: 0 0.5rem 0.5rem 0">Nuestras redes sociales</div>
        <q-separator class="bg2" style="width: 40%; margin: 0 0 1.5rem 0"/>
        <q-list class="row">
          <q-item to="/" clickable class="col-12" style="padding: 0;">
            <q-item-section class="row" >
              <img
                src="~src/assets/rrss/facebook.png"
                alt="Logo"
                style="width: 50px; height: 50px; "
                class="col-2"
              />
              <div class="col-10" style="position: absolute; left:18%; top: 30%;">Facebook: @parrocontrol</div>
            </q-item-section>
          </q-item>
          <q-item to="/" clickable class="col-12" style="padding: 0;">
            <q-item-section class="row" >
              <img
                src="~src/assets/rrss/twitter-x.png"
                alt="Logo"
                style="width: 50px; height: 50px; "
                class="col-2"
              />
              <div class="col-10" style="position: absolute; left:18%; top: 30%;">X: @parrocontrol</div>
            </q-item-section>
          </q-item>
          <q-item to="/" clickable class="col-12" style="padding: 0;">
            <q-item-section class="row" >
              <img
                src="~src/assets/rrss/instagram.png"
                alt="Logo"
                style="width: 50px; height: 50px; "
                class="col-2"
              />
              <div class="col-10" style="position: absolute; left:18%; top: 30%;">Instagram: @parrocontrol</div>
            </q-item-section>
          </q-item>

        </q-list>
      </div>

      <div class="col-12 col-sm-3">
        <div style="margin: 0 0.5rem 0.5rem 0">
          <q-separator class="bg2" style="height: 30px; width: 2px; position:absolute;"/>
          <div style="margin: 0 0 0 1rem;">Documentación importante</div>
        </div>

        <q-list class="row">
          <q-item to="/" clickable class="col-12" style="padding: 0;">
            <q-item-section class="row" >
              <div class="col-12" style="position: absolute; left:0; top: 20%;"><q-icon name="local_police" style=" color:#52cbbe; font-size: 1.2rem; margin: 0.5rem;"/>Política de privacidad</div>
            </q-item-section>
          </q-item>
          <q-item to="/" clickable class="col-12" style="padding: 0;">
            <q-item-section class="row" >
              <div class="col-12" style="position: absolute; left:0; top: 20%;"><q-icon name="local_police" style=" color:#52cbbe; font-size: 1.2rem; margin: 0.5rem;"/>Política sobre uso de cookies</div>
            </q-item-section>
          </q-item>
          <q-item to="/" clickable class="col-12" style="padding: 0;">
            <q-item-section class="row" >
              <div class="col-12" style="position: absolute; left:0; top: 20%;"><q-icon name="local_police" style=" color:#52cbbe; font-size: 1.2rem; margin: 0.5rem;"/>Aviso legal</div>
            </q-item-section>

          </q-item>

        </q-list>
      </div>
    </div>
    <q-separator class="bg2" style="width: 95%; margin: 1rem;"/>
    <div class="text-center q-mt-md q-mb-xs" style="height: 50px; margin: 1rem;">
      <p>Copyright © 2024 Pedro Zambrana Rivera, Taller de Grado 2, Universidad Salesiana de Bolivia</p>
    </div>
  </q-footer>
</template>
