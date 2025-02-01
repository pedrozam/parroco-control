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
    component: () => import("pages/pagina_principal/TutorialesPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Tutoriales",
    },
  },
  {
    path: "noticias",
    component: () => import("pages/pagina_principal/NoticiasPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Noticias",
    },
  },
  {
    path: "sync",
    component: () => import("pages/pagina_principal/ActualizacionesPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Actualizaciones",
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
  {
    path: "contactanos",
    component: () => import("pages/pagina_principal/ContactanosPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Contactanos",
    },
  },
  {
    path: "soporte",
    component: () => import("pages/pagina_principal/ContactanosPage.vue"),
    meta: {
      requiresAuth: true,
      title: "Soporte",
    },
  },

];

