import { storeToRefs } from "pinia";
import { useQuasar } from "quasar";
import { useAuthStore } from "src/stores/auth-store";
import { onMounted, reactive, toRefs } from "vue";
import { useRouter } from "vue-router";

export default function () {
  const authStore = useAuthStore();
  const $q = useQuasar();
  const router = useRouter();

  const state = reactive({
    data: {
      ci_usuario: "",
      password: "",
      loading: false,
      loadingPublic:false
    },
  });

  onMounted(() => {
    authStore.onLogout();
  });

  const onSingIn = async () => {
    try {
      state.data.loading = true;
      const resp = await authStore.onLogin(
        state.data.ci_usuario,
        state.data.password
      );
      if (resp.cod === 200) {
        router.push("/modulos");
        $q.notify({
          message: resp.mensaje,
          color: "positive",
        });
      } else {
        $q.notify({
          message: resp.mensaje,
          color: "negative",
        });
      }
    } catch (error) {
      console.log(error);
    } finally {
      state.data.loading = false;
    }
  };

  const onSingInPublic = async () => {
    try {
      state.data.loadingPublic = true;
      const resp = await authStore.onLoginPublic();
      if (resp.cod === 200) {
        router.push("/viajes-public");
        $q.notify({
          message: resp.mensaje,
          color: "positive",
        });
      } else {
        $q.notify({
          message: resp.mensaje,
          color: "negative",
        });
      }
    } catch (error) {
      console.log(error);
    } finally {
      state.data.loadingPublic = false;
    }
  };

  const onSingInPublicUsr = async () => {
    try {
      state.data.loadingPublic = true;
      const resp = await authStore.onLoginPublicUsr(
      );
      if (resp.cod === 200) {
        router.push("/usuario-public");
        $q.notify({
          message: resp.mensaje,
          color: "positive",
        });
      } else {
        $q.notify({
          message: resp.mensaje,
          color: "negative",
        });
      }
    } catch (error) {
      console.log(error);
    } finally {
      state.data.loadingPublic = false;
    }
  };


  return {
    ...toRefs(state),
    onSingIn,
    onSingInPublic,
    onSingInPublicUsr
  };
}
