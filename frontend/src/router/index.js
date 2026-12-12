import { START_LOCATION, createRouter, createWebHistory } from 'vue-router';
import { leerPaginaInicio, useSesion } from '@/stores/sesion';
import { esAppInstalada } from '@/services/base';
import { cargarInstalacion } from '@/composables/useInstalacion';

const routes = [
  { path: '/', component: () => import('@/pages/PortalPage.vue'), meta: { publica: true } },
  { path: '/login', component: () => import('@/pages/LoginPage.vue'), meta: { publica: true } },
  { path: '/restablecer', component: () => import('@/pages/RestablecerPage.vue'), meta: { publica: true } },
  { path: '/privacidad', component: () => import('@/pages/PrivacidadPage.vue'), meta: { publica: true } },
  { path: '/quienes-somos', component: () => import('@/pages/QuienesSomosPage.vue'), meta: { publica: true } },
  { path: '/parroquias', component: () => import('@/pages/DirectorioPage.vue'), meta: { publica: true } },
  { path: '/centro-de-ayuda', component: () => import('@/pages/CentroAyudaPage.vue'), meta: { publica: true } },
  { path: '/soporte/seguimiento/:token', component: () => import('@/pages/SeguimientoTicketPage.vue'), meta: { publica: true } },
  { path: '/donacion/:token', component: () => import('@/pages/DonacionPage.vue'), meta: { publica: true } },
  { path: '/p/:slug', component: () => import('@/pages/ParroquiaPublicaPage.vue'), meta: { publica: true } },
  { path: '/p/:slug/campana/:id', component: () => import('@/pages/CampanaPublicaPage.vue'), meta: { publica: true } },
  { path: '/p/:slug/compra/:codigo', component: () => import('@/pages/CompraPublicaPage.vue'), meta: { publica: true } },
  { path: '/sin-conexion', component: () => import('@/pages/SinConexionPage.vue'), meta: { publica: true } },
  { path: '/peregrinacion/aporte/:token', component: () => import('@/pages/AportePage.vue'), meta: { publica: true } },
  { path: '/peregrinacion/:viaje/compra/:codigo', component: () => import('@/pages/CompraViajePage.vue'), meta: { publica: true } },
  { path: '/peregrinacion/:codigo', component: () => import('@/pages/ViajePublicoPage.vue'), meta: { publica: true } },
  { path: '/cambiar-password', component: () => import('@/pages/CambiarPasswordPage.vue') },
  { path: '/elegir-parroquia', component: () => import('@/pages/ElegirParroquiaPage.vue') },
  { path: '/confidencialidad', component: () => import('@/pages/ConfidencialidadPage.vue') },
  // Afiche para imprimir de la página de una parroquia: fuera del marco de la aplicación para que se imprima sólo la hoja.
  { path: '/afiche/:id(\\d+)', component: () => import('@/pages/empresa/AfichePage.vue'), meta: { empresa: true } },
  {
    path: '/',
    component: () => import('@/layouts/AppLayout.vue'),
    children: [
      // Los registros rápidos abren los mismos formularios de cada módulo sobre el Inicio.
      { path: 'inicio', component: () => import('@/pages/InicioPage.vue'), children: [
        { path: 'sacramento/:id(nuevo|\\d+)', component: () => import('@/pages/sacramentos/SacramentoFormPage.vue'), meta: { parroquia: true } },
        { path: 'misa/:id(nueva|\\d+)', component: () => import('@/pages/misas/MisaFormPage.vue'), meta: { parroquia: true } },
        { path: 'certificado/:id(nuevo|\\d+)', component: () => import('@/pages/certificados/CertificadoFormPage.vue'), meta: { parroquia: true } },
      ] },
      { path: 'estadisticas', component: () => import('@/pages/EstadisticasPage.vue') },
      // Sólo lo atiende la guarda de abajo, que cambia de lugar y lleva a la contabilidad.
      { path: 'contabilidad-empresa', component: { render: () => null } },
      { path: 'mi-cuenta', component: () => import('@/pages/MiCuentaPage.vue') },
      { path: 'licencia', component: () => import('@/pages/LicenciaLocalPage.vue') },
      { path: 'ayuda', component: () => import('@/pages/ayuda/AyudaPage.vue') },
      { path: 'manuales', component: () => import('@/pages/ManualesPage.vue') },
      { path: 'ayuda/tickets', component: () => import('@/pages/ayuda/MisTicketsPage.vue'), meta: { parroquia: true } },
      { path: 'ayuda/tickets/:id(\\d+)', component: () => import('@/pages/ayuda/TicketPage.vue'), meta: { parroquia: true } },
      { path: 'feligreses', component: () => import('@/pages/feligreses/FeligresesPage.vue'), meta: { parroquia: true }, children: [
        { path: ':id(nuevo|\\d+)', component: () => import('@/pages/feligreses/FeligresFormPage.vue'), meta: { parroquia: true } },
      ] },
      { path: 'feligreses/duplicados', component: () => import('@/pages/feligreses/DuplicadosPage.vue'), meta: { parroquia: true } },
      { path: 'sacramentos', component: () => import('@/pages/sacramentos/SacramentosPage.vue'), meta: { parroquia: true }, children: [
        { path: ':id(nuevo|\\d+)', component: () => import('@/pages/sacramentos/SacramentoFormPage.vue'), meta: { parroquia: true } },
      ] },
      { path: 'sacramentos/importar', component: () => import('@/pages/sacramentos/ImportarPage.vue'), meta: { parroquia: true } },
      { path: 'sacramentos/libros', component: () => import('@/pages/sacramentos/LibrosPage.vue'), meta: { parroquia: true } },
      { path: 'sacramentos/requisitos', component: () => import('@/pages/sacramentos/PreparacionPage.vue'), meta: { parroquia: true } },
      { path: 'catequesis', component: () => import('@/pages/catequesis/CatequesisPage.vue'), meta: { parroquia: true } },
      { path: 'catequesis/:id', component: () => import('@/pages/catequesis/CursoPage.vue'), meta: { parroquia: true } },
      { path: 'comunion-domicilio', component: () => import('@/pages/sacramentos/ComunionPage.vue'), meta: { parroquia: true } },
      { path: 'misas', component: () => import('@/pages/misas/MisasPage.vue'), meta: { parroquia: true }, children: [
        { path: ':id(nueva|\\d+)', component: () => import('@/pages/misas/MisaFormPage.vue'), meta: { parroquia: true } },
      ] },
      { path: 'misas/horarios', component: () => import('@/pages/misas/HorariosPage.vue'), meta: { parroquia: true } },
      { path: 'agenda', component: () => import('@/pages/misas/AgendaPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/templos', component: () => import('@/pages/parroquia/TemplosPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/eliminados', component: () => import('@/pages/parroquia/EliminadosPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/pagina', component: () => import('@/pages/parroquia/PaginaWebPage.vue'), meta: { parroquia: true } },
      { path: 'campanas', component: () => import('@/pages/campanas/CampanasPage.vue'), meta: { parroquia: true } },
      { path: 'campanas/bolsa', component: () => import('@/pages/campanas/BolsaPage.vue'), meta: { parroquia: true } },
      { path: 'campanas/:id(\\d+)', component: () => import('@/pages/campanas/CampanaPage.vue'), meta: { parroquia: true } },
      { path: 't/:codigo', component: () => import('@/pages/campanas/TicketPage.vue'), meta: { parroquia: true } },
      { path: 'tv/:codigo', component: () => import('@/pages/campanas/TicketPage.vue'), meta: { parroquia: true, ticketsDeViaje: true } },
      { path: 'peregrinaciones', component: () => import('@/pages/peregrinaciones/PeregrinacionesPage.vue'), meta: { parroquia: true } },
      { path: 'peregrinaciones/:id(\\d+)', component: () => import('@/pages/peregrinaciones/ViajePage.vue'), meta: { parroquia: true } },
      { path: 'grupo-viaje/:id(\\d+)', component: () => import('@/pages/peregrinaciones/GrupoViajePage.vue'), meta: { parroquia: true } },
      { path: 'mi-peregrinacion', component: () => import('@/pages/peregrinaciones/MiPeregrinacionPage.vue'), meta: { parroquia: true } },
      { path: 'cobros', component: () => import('@/pages/cobros/CobrosPage.vue'), meta: { parroquia: true } },
      { path: 'cobros/ajustes', component: () => import('@/pages/cobros/AjustesPage.vue'), meta: { parroquia: true } },
      { path: 'cobros/talonarios', component: () => import('@/pages/cobros/TalonariosPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad', component: () => import('@/pages/contabilidad/MovimientosPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/cajas', component: () => import('@/pages/contabilidad/CajasPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/conciliacion', component: () => import('@/pages/contabilidad/ConciliacionPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/cajitas', component: () => import('@/pages/contabilidad/CajitasPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/cuentas', component: () => import('@/pages/contabilidad/CuentasPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/catalogos', component: () => import('@/pages/contabilidad/CatalogosPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/cierres', component: () => import('@/pages/contabilidad/CierresPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/permisos', component: () => import('@/pages/contabilidad/PermisosPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/reportes', component: () => import('@/pages/contabilidad/ReportesPage.vue'), meta: { parroquia: true } },
      { path: 'contabilidad/reinicio', component: () => import('@/pages/contabilidad/ReinicioPage.vue'), meta: { parroquia: true } },
      { path: 'empresa-contable/sostenibilidad', component: () => import('@/pages/empresaContable/SostenibilidadPage.vue'), meta: { parroquia: true } },
      { path: 'empresa-contable/programados', component: () => import('@/pages/empresaContable/ProgramadosPage.vue'), meta: { parroquia: true } },
      { path: 'empresa-contable/comisiones', component: () => import('@/pages/empresaContable/ComisionesPage.vue'), meta: { parroquia: true } },
      { path: 'arquidiocesis/reportes', component: () => import('@/pages/arquidiocesis/ReportesPage.vue'), meta: { parroquia: true } },
      { path: 'arquidiocesis/colectas', component: () => import('@/pages/arquidiocesis/ColectasPage.vue'), meta: { parroquia: true } },
      { path: 'arquidiocesis/estipendio', component: () => import('@/pages/arquidiocesis/EstipendioPage.vue'), meta: { parroquia: true } },
      { path: 'certificados', component: () => import('@/pages/certificados/CertificadosPage.vue'), meta: { parroquia: true }, children: [
        { path: ':id(nuevo|\\d+)', component: () => import('@/pages/certificados/CertificadoFormPage.vue'), meta: { parroquia: true } },
      ] },
      { path: 'certificados/plantillas', component: () => import('@/pages/certificados/PlantillasPage.vue'), meta: { parroquia: true } },
      { path: 'clero/:id', component: () => import('@/pages/parroquia/CleroDetallePage.vue'), meta: { parroquia: true } },
      { path: 'colaboraciones', component: () => import('@/pages/misas/ColaboracionesPage.vue') },
      { path: 'clero', component: () => import('@/pages/parroquia/CleroPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/parametros', component: () => import('@/pages/parroquia/ParametrosPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/usuarios', component: () => import('@/pages/parroquia/UsuariosPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/perfiles', component: () => import('@/pages/parroquia/PerfilesPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/clasificadores', component: () => import('@/pages/parroquia/ClasificadoresPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/clave-cifrado', component: () => import('@/pages/parroquia/ClaveCifradoPage.vue'), meta: { parroquia: true } },
      { path: 'empresa/parroquias', component: () => import('@/pages/empresa/ParroquiasPage.vue') },
      { path: 'parroquia/aranceles', component: () => import('@/pages/parroquia/ArancelesPage.vue'), meta: { parroquia: true } },
      { path: 'empresa/aranceles', component: () => import('@/pages/empresa/EscalasPage.vue') },
      { path: 'empresa/transcripciones', component: () => import('@/pages/empresa/TranscripcionesPage.vue') },
      { path: 'mis-trabajos', component: () => import('@/pages/transcripcion/MisTrabajosPage.vue'), meta: { empresa: true } },
      { path: 'transcripcion', component: () => import('@/pages/transcripcion/TranscribirPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/transcripcion', component: () => import('@/pages/parroquia/TranscripcionPage.vue'), meta: { parroquia: true } },
      { path: 'empresa/planes', component: () => import('@/pages/empresa/PlanesPage.vue') },
      { path: 'empresa/colaboradores', component: () => import('@/pages/empresa/ColaboradoresPage.vue') },
      { path: 'empresa/configuracion', component: () => import('@/pages/empresa/ConfiguracionPage.vue') },
      { path: 'empresa/solicitudes', component: () => import('@/pages/empresa/SolicitudesPage.vue') },
      { path: 'empresa/suscripciones', component: () => import('@/pages/empresa/SuscripcionesPage.vue') },
      { path: 'empresa/pagos', component: () => import('@/pages/empresa/PagosPage.vue') },
      { path: 'empresa/donaciones', component: () => import('@/pages/empresa/DonacionesPage.vue') },
      { path: 'empresa/portal', component: () => import('@/pages/empresa/PortalAdminPage.vue') },
      { path: 'bienes/inmuebles', component: () => import('@/pages/bienes/InmueblesPage.vue'), meta: { parroquia: true } },
      { path: 'bienes/activos', component: () => import('@/pages/bienes/ActivosPage.vue'), meta: { parroquia: true } },
      { path: 'bienes/mejoras', component: () => import('@/pages/bienes/MejorasPage.vue'), meta: { parroquia: true } },
      { path: 'personal', component: () => import('@/pages/personal/PersonalPage.vue'), meta: { parroquia: true } },
      { path: 'grupos', component: () => import('@/pages/grupos/GruposPage.vue'), meta: { parroquia: true } },
      { path: 'calendario', component: () => import('@/pages/CalendarioPage.vue'), meta: { parroquia: true } },
      { path: 'pastoral', component: () => import('@/pages/pastoral/PlanPastoralPage.vue'), meta: { parroquia: true } },
      { path: 'personal/planillas', component: () => import('@/pages/personal/PlanillasPage.vue'), meta: { parroquia: true } },
      { path: 'personal/turnos', component: () => import('@/pages/personal/TurnosPage.vue'), meta: { parroquia: true } },
      { path: 'empresa/entregas', component: () => import('@/pages/empresa/EntregasPage.vue') },
      { path: 'parroquia/entrega', component: () => import('@/pages/parroquia/EntregaPage.vue'), meta: { parroquia: true } },
      { path: 'entregas', component: () => import('@/pages/EntregasRecibidasPage.vue') },
      { path: 'empresa/contratos', component: () => import('@/pages/empresa/ContratosPage.vue') },
      { path: 'empresa/privacidad', component: () => import('@/pages/empresa/PrivacidadPage.vue') },
      { path: 'empresa/movimientos', component: () => import('@/pages/empresa/MovimientosPage.vue') },
      { path: 'empresa/soporte', component: () => import('@/pages/empresa/SoportePage.vue') },
      { path: 'empresa/usuarios', component: () => import('@/pages/empresa/UsuariosPage.vue'), meta: { empresa: true } },
      { path: 'empresa/avisos', component: () => import('@/pages/empresa/AvisosPage.vue'), meta: { empresa: true } },
      { path: 'empresa/clasificadores', component: () => import('@/pages/empresa/ClasificadoresPage.vue'), meta: { empresa: true } },
      { path: 'empresa/respaldos', component: () => import('@/pages/empresa/RespaldosPage.vue'), meta: { empresa: true } },
      { path: 'empresa/confidencialidad', component: () => import('@/pages/empresa/ConfidencialidadPage.vue'), meta: { empresa: true } },
      { path: 'empresa/tickets', component: () => import('@/pages/empresa/TicketsPage.vue'), meta: { empresa: true } },
      { path: 'empresa/tickets/:id(\\d+)', component: () => import('@/pages/empresa/TicketPage.vue'), meta: { empresa: true } },
      { path: 'empresa/instalaciones', component: () => import('@/pages/empresa/InstalacionesPage.vue'), meta: { empresa: true } },
      { path: 'empresa/ayuda', component: () => import('@/pages/empresa/AyudaAdminPage.vue'), meta: { empresa: true } },
      { path: 'empresa/manuales', component: () => import('@/pages/empresa/DocumentosPage.vue'), meta: { empresa: true } },
      { path: 'empresa/auditoria', component: () => import('@/pages/AuditoriaPage.vue'), meta: { empresa: true } },
      { path: 'parroquia/auditoria', component: () => import('@/pages/AuditoriaPage.vue'), meta: { parroquia: true } },
      { path: 'parroquia/suscripcion', component: () => import('@/pages/parroquia/SuscripcionPage.vue'), meta: { parroquia: true } },
    ],
  },
  { path: '/:ruta(.*)*', component: () => import('@/pages/NoEncontradaPage.vue'), meta: { publica: true } },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to) => (to.hash ? { el: to.hash } : { top: 0 }),
});

router.beforeEach(async (to, from) => {
  const sesion = useSesion();
  await sesion.cargar();

  // La app (la de Android o la instalada en el equipo) abre en el portal: con sesión entra directo al sistema y, si no,
  // a la página de la parroquia de quien trabaja en este equipo. Sólo al abrir: después el portal se visita normal.
  // En una instalación local no hay portal de la empresa: se entra directo al ingreso.
  if (to.path === '/' && (await cargarInstalacion()).local) return sesion.usuario ? '/inicio' : '/login';
  if (from === START_LOCATION && to.path === '/' && esAppInstalada() && !sesion.sinRed) {
    if (sesion.usuario) return '/inicio';
    const inicio = leerPaginaInicio();
    if (inicio) return `/p/${inicio.slug}`;
  }
  if (to.meta.publica) return to.path === '/login' && sesion.usuario ? '/inicio' : true;
  // Sin internet no se puede validar la sesión: se abre lo que la persona guardó en su dispositivo.
  if (!sesion.usuario && sesion.sinRed) return '/sin-conexion';
  if (!sesion.usuario) return { path: '/login', query: { volver: to.fullPath } };
  if (sesion.debeCambiarPassword) return to.path === '/cambiar-password' ? true : '/cambiar-password';
  // Un acuerdo de confidencialidad publicado y sin aceptar va antes que todo lo demás.
  if (sesion.confidencialidadPendiente) return to.path === '/confidencialidad' ? true : '/confidencialidad';
  if (to.path === '/confidencialidad') return '/inicio';
  // Un sucesor sin parroquias todavía entra a responder la entrega. Mi cuenta es de la persona: no depende de un lugar.
  if (['/cambiar-password', '/elegir-parroquia', '/entregas', '/mi-cuenta'].includes(to.path)) return true;
  // Acceso directo a la contabilidad de la empresa: entra a su lugar interno sin pasar por el cambio de lugar.
  if (to.path === '/contabilidad-empresa') {
    const lugar = sesion.parroquias.find((p) => p.tipo === 'EMPRESA');
    if (!lugar) return '/inicio';
    sesion.elegirParroquia(lugar.id_parroquia);
    return '/contabilidad';
  }
  if (!sesion.idParroquia && !sesion.esEmpresa) return '/elegir-parroquia';
  if (to.meta.parroquia && !sesion.idParroquia) return '/inicio';
  // Las páginas de empresa listan datos de todas las parroquias: se ven fuera de la parroquia activa.
  if (to.meta.empresa && sesion.idParroquia && sesion.esEmpresa) sesion.elegirParroquia(null);
  return true;
});
