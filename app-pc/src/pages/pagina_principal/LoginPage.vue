<template>
  <q-page class="flex flex-center" >
    <q-card class="login-wrap">
      <div class="login-html">
        <q-tabs v-model="activeTab" class="q-mb-md" dense>
          <q-tab name="signIn" label="Ingresar al sistema"  class="text-white" icon="login" v-if="activeTab!=='passw'"/>
          <q-tab name="signUp" label="Registrarse" class="text-blue-7" icon="person_add" v-if="activeTab!=='passw'"/>
          <q-tab name="passw" label="Recuperar contraseña" class="text-red-10" icon="lock_reset" v-if="activeTab==='passw'"/>
        </q-tabs>

        <div class="login-form">
          <div class="sign-in-htm row" v-show="activeTab === 'passw'">
            <div class="foot-lnk">
              <q-btn flat @click="activeTab = 'signIn'" label="¿Ya tienes usuario?" />
            </div>
          </div>

          <div class="sign-in-htm row" v-show="activeTab === 'signIn'">
            <div class="col-12 col-sm-6">
              <div class="group">
                <q-input
                  v-model="fgLogin.ci_usuario"
                  outlined
                  no-error-icon
                  dense
                  label="Cédula de identidad"
                  lazy-rules
                  @input="validateInput"
                  :rules="[
                    (val) => !!val || 'Campo requerido',
                    (val) => validateCedula(val) || 'Formato inválido, 10 numeros maximo y opcional -#A para duplicados. Puede empezar con E- para extrangeros'
                  ]"
                  style="margin: 3rem 0 1.5rem 0"
                />
              </div>
              <div class="group">
                <q-input
                  v-model="fgLogin.password"
                  outlined
                  dense
                  no-error-icon
                  :type="showPassword ? 'text' : 'password'"
                  class="q-mb-md "
                  label="Contraseña"
                  lazy-rules
                  :rules="[(val) => !!val || 'Campo requerido']"
                  style="color: white; "
                >
                  <template v-slot:append>
                    <q-icon
                      :name="showPassword ? 'visibility_off' : 'visibility'"
                      @click="togglePasswordVisibility"
                      class="cursor-pointer"
                    />
                  </template>

                </q-input>
              </div>
              <div class="group">
                <q-btn @click="handleLogin" class="button" label="Iniciar Sesión" />
              </div>
              <div class="hr"></div>
              <div class="foot-lnk">
                <q-btn
                  flat
                  label="¿Olvidaste tu contraseña?"
                  @click="recuperarPass"
                />
              </div>
            </div>
            <div class="col-12 col-sm-6 text-white">
              <div style="margin: 4rem 0 1rem 1rem; text-align: justify; font-size: 1rem;">Bienvenido(a) al sistema, todos nuestros usuarios estan protegidos con la tecnología JWT, para iniciar sesión. </div>
              <div class="soporte"><q-icon name="support_agent" style="font-size: 3rem;"/>Soporte técnico.</div>
            </div>
          </div>

          <div class="sign-up-htm" v-show="activeTab === 'signUp'">
            <div class="group">
              <label for="signup-user" class="label">Usuario</label>
              <q-input id="signup-user" v-model="signupUser" type="text" class="input" />
            </div>
            <div class="group">
              <label for="signup-pass" class="label">Contraseña</label>
              <q-input id="signup-pass" v-model="signupPassword" type="password" class="input" />
            </div>
            <div class="group">
              <label for="signup-pass-confirm" class="label">Repetir Contraseña</label>
              <q-input id="signup-pass-confirm" v-model="signupPasswordConfirm" type="password" class="input" />
            </div>
            <div class="group">
              <label for="signup-email" class="label">Correo Electrónico</label>
              <q-input id="signup-email" v-model="signupEmail" type="text" class="input" />
            </div>
            <div class="group">
              <q-btn @click="handleSignUp" class="button" label="Registrarse" />
            </div>
            <div class="hr"></div>
            <div class="foot-lnk">
              <q-btn flat @click="activeTab = 'signIn'" label="¿Ya tienes usuario?" />
            </div>
          </div>
        </div>
      </div>
    </q-card>
  </q-page>
</template>

<script setup>
import { ref } from 'vue';
import InputText from "components/formularios/InputText.vue";

const activeTab = ref('signIn');
const loginUser = ref('');
const loginPassword = ref('');
const keepSignedIn = ref(false);
const signupUser = ref('');
const signupPassword = ref('');
const signupPasswordConfirm = ref('');
const signupEmail = ref('');
const showPassword = ref(false);
const fgLogin=ref({});
const handleLogin = () => {
  console.log('Iniciar Sesión:', { user: loginUser.value, password: loginPassword.value });
};

const handleSignUp = () => {
  console.log('Registrarse:', {
    user: signupUser.value,
    password: signupPassword.value,
    email: signupEmail.value,
  });
};

function togglePasswordVisibility() {
  showPassword.value = !showPassword.value;
}


const validateInput = (event) => {
  let input = event.target.value;

  // Eliminar caracteres que no son dígitos, guiones, números y letras
  input = input.replace(/[^0-9\-A-Za-z]/g, '');

  // Asegurarse de que no inicie con 0 y limitar a 13 caracteres
  if (input.startsWith('0')) {
    input = input.slice(1); // Eliminar el primer carácter si es 0
  }

  // Permitir "E-" solo al inicio
  if (input.startsWith('E-')) {
    // Verificar que el siguiente carácter sea un número mayor que 0
    if (input.length > 2 && input[2] === '0') {
      input = input.slice(0, 2); // Si es "E-0", eliminar el "0"
    }
  }

  // Limitar a 13 caracteres
  if (input.length > 13) {
    input = input.slice(0, 13);
  }

  // Si hay un guion, limitar la parte posterior
  if (input.includes('-')) {
    const parts = input.split('-');
    if (parts.length > 2) {
      parts.pop(); // Si hay más de dos partes, eliminar la última
    }
    const mainPart = parts[0].slice(0, 10); // Parte principal hasta 10 dígitos
    const suffix = parts[1] ? parts[1].slice(0, 2) : ''; // Hasta 2 caracteres después del guion
    input = `${mainPart}${suffix.length ? '-' : ''}${suffix}`;
  }

  // Permitir que el input comience con "E-"
  data.value.ci_usuario = `E-${input}`; // Actualizar el modelo, manteniendo "E-" si fue permitido
};



const validateCedula = (value) => {
  // Comprobar el formato: 'E-' seguido de un número mayor a 0 o un número normal
  const regex = /^(E-([1-9]\d{0,9})(-\d{0,2}[A-Za-z]?)?|[1-9]\d{0,9}(-\d{0,2}[A-Za-z]?)?)$/;
  return regex.test(value);
};

const recuperarPass=()=>{
  activeTab.value='passw';
}
</script>

<style scoped>

.login-wrap {
  width: 60%;
  min-height: 670px;
  position: relative;
  margin: 4rem;
  background: url('src/assets/fotos_parroquias/foto_login.jpg') no-repeat center;
  box-shadow: 0 12px 15px 0 rgba(0, 0, 0, .24), 0 17px 50px 0 rgba(0, 0, 0, .19);
}
.login-html {
  height: 100%;
  width: 100%;
  position: absolute;

  padding: 90px 70px 50px 70px;
  background: rgba(161, 162, 168, 0.9);
}
.login-form {
  min-height: 345px;
  position: relative;
  perspective: 1000px;
  transform-style: preserve-3d;
}
.group {
  margin-bottom: 15px;
}
.label, .input, .button {
  width: 100%;
  color: #fff;

}
.input, .button {
  border: none;


  background: rgba(255, 255, 255, .1);
}
.button {
  background: #1161ee;
}
.hr {
  height: 2px;
  margin: 1.5rem 0 1.5em 0;
  background: rgba(255, 255, 255, .2);
}
.foot-lnk {
  text-align: center;
}

.soporte{
  cursor: pointer;
  background: #1D1D1D;
  opacity: 0.8;
  margin: 1.5rem 1rem 0 1rem;
  text-align: center;
}

.soporte:hover{
  color: #21BA45;
  background: white;
}
</style>
