export default [
  {
    path: "caracteristicas",
    component: () => import("pages/pagina_principal/CaracteristicasPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Características",
    },
  },
  {
    path: "quienes-somos",
    component: () => import("pages/pagina_principal/QuienesSomosPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Quienes somos",
    },
  },
  {
    path: "servicios-ofrecidos",
    component: () => import("pages/pagina_principal/ServiciosOfrecidosPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Servicios ofrecidos",
    },
  },
  {
    path: "planes-precios",
    component: () => import("pages/pagina_principal/PlanesPreciosPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Planes y precios",
    },
  },
  {
    path: "tutoriales",
    component: () => import("pages/pagina_principal/PlanesPreciosPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Planes y precios",
    },
  },
  {
    path: "login",
    component: () => import("pages/pagina_principal/LoginPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Entrar al sistema",
    },
  },


];

