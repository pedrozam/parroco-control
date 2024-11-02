import ppRoutes from "./ppRoutes";

const routes = [
  {
    path: '/',
    component: () => import('layouts/PaginaPrincipalLayout.vue'),
    children: [
      { path: '', component: () => import('pages/IndexPage.vue') }
    ]
  },

  // Rutas principales de la aplicación para acceder a los diferentes módulos
  {
    path: "/pp",
    component: () => import("layouts/PaginaPrincipalLayout.vue"),
    children: [...ppRoutes],
  },

  // Always leave this as last one,
  // but you can also remove it
  {
    path: '/:catchAll(.*)*',
    component: () => import('pages/ErrorNotFound.vue')
  }
]

export default routes
