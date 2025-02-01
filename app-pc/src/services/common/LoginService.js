import { api } from "src/boot/axios";

class LoginService {
  async login(ci_usuario, password) {
    try {
      const { data } = await api.post("api/auth/login", {
        ci_usuario,
        password,
      });
      return await data;
    } catch (error) {
      return error.response.data;
    }
  }

  async loginPublic() {
    try {
      const { data } = await api.post("api/auth/loginPublic");
      return await data;
    } catch (error) {
      return error.response.data;
    }
  }

  async loginPublicUsr() {
    try {
      const { data } = await api.post("api/auth/loginPublicUsr");
      return await data;
    } catch (error) {
      return error.response.data;
    }
  }

  async me() {
    try {
      const { data } = await api.get("api/auth/me");
      return await data;
    } catch (error) {
      return error.response.data;
    }
  }
}

export default LoginService;
