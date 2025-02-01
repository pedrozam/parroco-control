import { defineStore } from "pinia";
import LoginService from "src/services/common/LoginService";
import { computed, ref } from "vue";

export const useAuthStore = defineStore("auth", () => {
  const service = new LoginService();

  const loading = ref(false);
  const loggedIn = ref(false);
  const user = ref({});
  const respError = ref({
    mensaje: "Ocurrio un error. Comunicarse con el administrador del sistema",
    cod: 500,
  });

  //getters
  const isLoading = computed(() => loading.value);
  const isLoggedIn = computed(() => loggedIn.value);
  const isUser = computed(() => user.value);

  const onLogin = async (ci_usuario, password) => {
    try {
      loading.value = true;
      const resp = await service.login(ci_usuario, password);
      if (resp.cod === 200) {
        localStorage.setItem("token", resp.datoAdicional.token);
        user.value = resp.datoAdicional.user;
        loggedIn.value = true;
      } else {
        localStorage.removeItem("token");
        user.value = {};
        loggedIn.value = false;
      }
      return resp;
    } catch (error) {
      return respError.value;
    } finally {
      loading.value = false;
    }
  };

  const onLoginPublic = async () => {
    try {
      loading.value = true;
      const resp = await service.loginPublic();
      if (resp.cod === 200) {
        localStorage.setItem("token", resp.datoAdicional.token);
        user.value = resp.datoAdicional.user;
        loggedIn.value = true;
      } else {
        localStorage.removeItem("token");
        user.value = {};
        loggedIn.value = false;
      }
      return resp;
    } catch (error) {
      return respError.value;
    } finally {
      loading.value = false;
    }
  };

  const onLoginPublicUsr = async () => {
    try {
      loading.value = true;

      const resp = await service.loginPublicUsr();
      if (resp.cod === 200) {
        localStorage.setItem("token", resp.datoAdicional.token);
        user.value = resp.datoAdicional.user;
        loggedIn.value = true;
      } else {
        localStorage.removeItem("token");
        user.value = {};
        loggedIn.value = false;
      }
      return resp;
    } catch (error) {
      return respError.value;
    } finally {
      loading.value = false;
    }
  };


  const onMe = async () => {
    try {
      const resp = await service.me();
      if (resp.cod === 200) {
        user.value = resp.datoAdicional;
        loggedIn.value = true;
      } else loggedIn.value = false;
      return resp;
    } catch (error) {
      return respError;
    }
  };

  const onLogout = () => {
    loading.value = true;
    localStorage.removeItem("token");
    loggedIn.value = false;
    user.value = {};
  };

  return {
    isLoading,
    isLoggedIn,
    isUser,
    onLogin,
    onLogout,
    onMe,
    onLoginPublic,
    onLoginPublicUsr,
  };
});
