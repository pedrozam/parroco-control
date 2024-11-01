import { api } from "src/boot/axios";

class paginaPrincipalService {


  async obtenerMenusPrincipal(m,e) {
    try {
      const { data } = await api.get(`api/principal/obtenerMenusPrincipal`);
      return data;
    } catch (error) {
      console.log(error);
    }
  }



}

export default paginaPrincipalService;
