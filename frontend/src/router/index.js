import { createRouter, createWebHistory } from 'vue-router';
import { useSesion } from '@/stores/sesion';

const routes = [
  { path: '/', component: () => import('@/pages/PortalPage.vue'), meta: { publica: true } },
  { path: '/login', component: () => import('@/pages/LoginPage.vue'), meta: { publica: true } },
  { path: '/cambiar-password', component: () => import('@/pages/CambiarPasswordPage.vue') },
  { path: '/elegir-parroquia', component: () => import('@/pages/ElegirParroquiaPage.vue') },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      { path: 'inicio', component: () => import('@/pages/InicioPage.vue') },
      { path: 'feligreses', component: () => import('@/pages/feligreses/FeligresesPage.vue'), meta: { parroquia: true } },
      { path: 'feligreses/duplicados', component: () => import('@/pages/feligreses/DuplicadosPage.vue'), meta: { parroquia: true } },
      { path: 'feligreses/:id', component: () => import('@/pages/feligreses/FeligresFormPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/usuarios', component: () => import('@/pages/parroquia/UsuariosPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/clasificadores', component: () => import('@/pages/parroquia/ClasificadoresPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/clave-cifrado', component: () => import('@/pages/parroquia/ClaveCifradoPage.vue'), meta: { parroquia: true } },
      { path: 'empresa/parroquias', component: () => import('@/pages/empresa/ParroquiasPage.vue') },
      { path: 'empresa/configuracion', component: () => import('@/pages/empresa/ConfiguracionPage.vue') },
      { path: 'empresa/solicitudes', component: () => import('@/pages/empresa/SolicitudesPage.vue') },
    ],
  },
  { path: '/:ruta(.*)*', component: () => import('@/pages/NoEncontradaPage.vue'), meta: { publica: true } },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to) => (to.hash ? { el: to.hash } : { top: 0 }),
});

router.beforeEach(async (to) => {
  const sesion = useSesion();
  await sesion.cargar();

  if (to.meta.publica) return to.path === '/login' && sesion.usuario ? '/inicio' : true;
  if (!sesion.usuario) return { path: '/login', query: { volver: to.fullPath } };
  if (sesion.debeCambiarPassword) return to.path === '/cambiar-password' ? true : '/cambiar-password';
  if (to.path === '/cambiar-password' || to.path === '/elegir-parroquia') return true;
  if (!sesion.idParroquia && !sesion.esEmpresa) return '/elegir-parroquia';
  if (to.meta.parroquia && !sesion.idParroquia) return '/inicio';
  return true;
});
