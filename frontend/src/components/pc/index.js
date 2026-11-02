// Registra todos los componentes Pc* de forma global: cualquier página los usa sin importarlos.
const componentes = import.meta.glob('./Pc*.vue', { eager: true });

export const registrarComponentes = (app) => {
  for (const [ruta, modulo] of Object.entries(componentes)) {
    app.component(ruta.match(/(Pc\w+)\.vue$/)[1], modulo.default);
  }
};
