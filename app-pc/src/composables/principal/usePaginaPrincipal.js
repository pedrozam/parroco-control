import { onMounted, reactive, toRefs } from "vue";
import { useQuasar } from "quasar";

import PaginaPrincipalService from "src/services/principal/paginaPrincipalService";

export default function (dat) {
  const service = new PaginaPrincipalService();
  const $q = useQuasar();

  const state = reactive({
    dataPrincipal: {
      listMenu: [],
    },
  });

  onMounted(async () => {

  });

  const obtenerMenusPrincipal = async () => {
    console.log($q);
    //$q.loading.show();
    const resp = await service.obtenerMenusPrincipal();
    state.dataPrincipal.listMenu = resp.data;
    $q.loading.hide();

    $q.notify({
      message:
        "Datos obtenidos del sistema",
      color: "positive",
      icon: "done",
    });
  };


  return {
    ...toRefs(state),
    obtenerMenusPrincipal,
  };
}
