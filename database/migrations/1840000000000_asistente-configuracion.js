// Asistente de configuración para el párroco (pedido del 2026-12-02).
//
// Al entrar, el párroco ve una bienvenida con los pasos que su parroquia necesita para que cada módulo funcione: datos de
// contacto, templos, clero, horarios de misa, aranceles, libros, recibos, su equipo y, según los módulos contratados,
// cuentas, página web y catequesis. El sistema sabe qué está hecho mirando los datos (no se marca a mano). Puede seguir
// paso a paso o elegir «Continuaré luego»: desde entonces no se abre solo, sólo se le recuerda, hasta que toque
// «Continuar configuración».
//
// Los pasos son datos: cada uno tiene la página donde se hace, la función que verifica si está hecho y, si corresponde,
// el módulo comercial. Un paso se muestra sólo si el usuario tiene acceso a esa página en su menú.
export const shorthands = undefined;

const q = (t) => (t === null || t === undefined ? 'NULL' : `'${String(t).replace(/'/g, "''")}'`);
const DEF = 'STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia, misas, sacramentos, cobros, contabilidad, web, catequesis, pastoral, workflow, parametricas';
const P = 'workflow.f_ctx_parroquia()';

// clave, título, descripción, ruta, menú (para saber si tiene acceso), módulo comercial, obligatorio, condición
const PASOS = [
  ['DATOS', 'Datos de la parroquia', 'Dirección, teléfono y correo: aparecen en la página web, los certificados y los recibos.', '/parroquia/parametros?ver=datos', 14, null, true,
    `EXISTS (SELECT 1 FROM parroquia.parroquias WHERE id_parroquia = ${P} AND direccion IS NOT NULL AND (telefono IS NOT NULL OR correo IS NOT NULL))`],
  ['TEMPLOS', 'Templos y capillas', 'Los lugares donde se celebran misas, sacramentos y catequesis.', '/parroquia/templos', 17, null, true,
    `EXISTS (SELECT 1 FROM parroquia.templos WHERE id_parroquia = ${P} AND estado = 'ACTIVO')`],
  ['CLERO', 'Clero', 'Los sacerdotes y diáconos que celebran: así el sistema propone celebrantes y evita choques.', '/clero', 33, null, true,
    `EXISTS (SELECT 1 FROM parroquia.clero c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo WHERE c.id_parroquia = ${P} AND c.estado = 'ACTIVO' AND t.codigo IN ('SACERDOTE', 'OBISPO'))`],
  ['HORARIOS', 'Horarios de misa', 'Con los horarios semanales las misas se programan solas.', '/misas/horarios', 41, null, true,
    `EXISTS (SELECT 1 FROM misas.horarios WHERE id_parroquia = ${P} AND estado = 'ACTIVO')`],
  ['ARANCELES', 'Aranceles', 'Los montos de sacramentos, intenciones y certificados. Puede aceptar la escala de su jurisdicción.', '/parroquia/aranceles', 15, null, true,
    `EXISTS (SELECT 1 FROM parroquia.aranceles WHERE id_parroquia = ${P})`],
  ['LIBROS', 'Libros sacramentales', 'El libro abierto de cada sacramento, para numerar las partidas.', '/sacramentos/libros', 32, null, true,
    `EXISTS (SELECT 1 FROM sacramentos.libros WHERE id_parroquia = ${P} AND estado = 'ABIERTO')`],
  ['RECIBOS', 'Recibos', 'Los talonarios de recibos, preimpresos o automáticos, para cobrar.', '/cobros/talonarios', 49, null, true,
    `EXISTS (SELECT 1 FROM cobros.talonarios WHERE id_parroquia = ${P} AND estado = 'ACTIVO')`],
  ['EQUIPO', 'Su equipo de trabajo', 'Dé acceso a la secretaría, al vicario o al contador, cada uno con su perfil.', '/parroquia/usuarios', 11, null, false,
    `(SELECT count(DISTINCT id_usuario) FROM workflow.wf_perfiles_usuario WHERE id_parroquia = ${P} AND estado_wf = 'ACTIVO') > 1`],
  ['CUENTAS', 'Cuentas de la parroquia', 'Las cuentas de banco y su QR, para registrar ingresos y recibir donaciones.', '/contabilidad/cuentas', 53, 'CONTABILIDAD', false,
    `EXISTS (SELECT 1 FROM contabilidad.cuentas c JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo WHERE c.id_parroquia = ${P} AND c.estado = 'ACTIVA' AND t.codigo = 'BANCO')`],
  ['PAGINA', 'Página web', 'Una presentación y fotos de la parroquia para su página pública.', '/parroquia/pagina', 21, 'WEB', false,
    `EXISTS (SELECT 1 FROM web.paginas w WHERE w.id_parroquia = ${P} AND (w.presentacion IS NOT NULL OR EXISTS (SELECT 1 FROM web.fotos f WHERE f.id_parroquia = w.id_parroquia AND f.id_galeria IS NULL)))`],
  ['CATEQUESIS', 'Catequesis', 'El primer curso de catequesis con sus grupos.', '/catequesis', 36, 'CATEQUESIS', false,
    `EXISTS (SELECT 1 FROM catequesis.cursos WHERE id_parroquia = ${P})`],
  ['CALENDARIO', 'Su calendario en Google', 'Conecte su Google Calendar para llevar su agenda en el celular.', '/mi-cuenta', null, null, false,
    `EXISTS (SELECT 1 FROM pastoral.google_conexiones WHERE id_parroquia = ${P} AND id_usuario = workflow.f_ctx_usuario())`],
];
const funcion = (clave) => `parroquia.f_paso_${clave.toLowerCase()}`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE TABLE parroquia.pasos_configuracion (
      clave varchar(30) PRIMARY KEY,
      orden integer NOT NULL,
      titulo varchar(80) NOT NULL,
      descripcion varchar(300) NOT NULL,
      ruta varchar(120) NOT NULL,
      nro_menu integer REFERENCES workflow.wf_menus (nro_menu),
      modulo_comercial varchar(30),
      obligatorio boolean NOT NULL DEFAULT true,
      funcion_verificacion varchar(120) NOT NULL,
      estado varchar(20) NOT NULL DEFAULT 'ACTIVO'
    );
    CREATE TABLE parroquia.asistente_usuario (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_usuario integer NOT NULL REFERENCES workflow.wf_usuario (id_usuario),
      pospuesto boolean NOT NULL DEFAULT false,
      fecha timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (id_parroquia, id_usuario)
    );
    REVOKE ALL ON parroquia.pasos_configuracion, parroquia.asistente_usuario FROM pc_app;
  `);
  PASOS.forEach(([clave, titulo, desc, ruta, menu, mc, obligatorio, condicion], i) => pgm.sql(`
    CREATE FUNCTION ${funcion(clave)}() RETURNS boolean LANGUAGE sql ${DEF} AS $$ SELECT ${condicion} $$;
    INSERT INTO parroquia.pasos_configuracion (clave, orden, titulo, descripcion, ruta, nro_menu, modulo_comercial, obligatorio, funcion_verificacion)
    VALUES (${q(clave)}, ${i + 1}, ${q(titulo)}, ${q(desc)}, ${q(ruta)}, ${menu ?? 'NULL'}, ${q(mc)}, ${obligatorio}, ${q(funcion(clave))});`));

  pgm.sql(String.raw`
    -- Estado del asistente para el párroco de la parroquia elegida: pasos visibles con su avance. NULL para los demás.
    CREATE FUNCTION parroquia.f_asistente() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia, empresa, workflow, parametricas AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v_u integer := workflow.f_ctx_usuario();
      v_pasos jsonb := '[]'::jsonb;
      v_hecho boolean;
      x record;
      v_pospuesto boolean;
    BEGIN
      IF v_p IS NULL OR NOT workflow.f_tiene_rol('PARROQUIA_SEGURIDAD') OR parroquia.f_tipo_entidad(v_p) IS DISTINCT FROM 'PARROQUIA' THEN RETURN NULL; END IF;
      FOR x IN SELECT s.* FROM parroquia.pasos_configuracion s
                WHERE s.estado = 'ACTIVO' AND empresa.f_modulo_habilitado(s.modulo_comercial)
                  AND (s.nro_menu IS NULL OR EXISTS (SELECT 1 FROM workflow.f_menu_usuario() m WHERE m.nro_menu = s.nro_menu))
                ORDER BY s.orden LOOP
        EXECUTE format('SELECT %s()', x.funcion_verificacion::regproc) INTO v_hecho;
        v_pasos := v_pasos || jsonb_build_object('clave', x.clave, 'titulo', x.titulo, 'descripcion', x.descripcion, 'ruta', x.ruta,
                                                  'obligatorio', x.obligatorio, 'hecho', COALESCE(v_hecho, false));
      END LOOP;
      SELECT pospuesto INTO v_pospuesto FROM parroquia.asistente_usuario WHERE id_parroquia = v_p AND id_usuario = v_u;
      RETURN jsonb_build_object(
        'nombre', (SELECT split_part(nombres, ' ', 1) FROM workflow.wf_usuario WHERE id_usuario = v_u),
        'parroquia', (SELECT nombre FROM parroquia.parroquias WHERE id_parroquia = v_p),
        'pasos', v_pasos,
        'hechos', (SELECT count(*) FROM jsonb_array_elements(v_pasos) e WHERE (e ->> 'hecho')::boolean),
        'total', jsonb_array_length(v_pasos),
        'completo', NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_pasos) e WHERE NOT (e ->> 'hecho')::boolean AND (e ->> 'obligatorio')::boolean),
        'pospuesto', COALESCE(v_pospuesto, false));
    END $$;

    -- «Continuaré luego» (true) o volver a mostrarlo al entrar (false). Es una preferencia personal.
    CREATE FUNCTION parroquia.f_asistente_posponer(p_pospuesto boolean) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow AS $$
      INSERT INTO parroquia.asistente_usuario (id_parroquia, id_usuario, pospuesto, fecha)
      SELECT workflow.f_ctx_parroquia(), workflow.f_ctx_usuario(), p_pospuesto, now()
       WHERE workflow.f_ctx_parroquia() IS NOT NULL AND workflow.f_tiene_rol('PARROQUIA_SEGURIDAD')
      ON CONFLICT (id_parroquia, id_usuario) DO UPDATE SET pospuesto = EXCLUDED.pospuesto, fecha = now()
      RETURNING pospuesto
    $$;

    -- Datos de contacto de la parroquia, para editarlos desde Parámetros.
    CREATE FUNCTION parroquia.f_datos_parroquia() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow, parametricas AS $$
      SELECT jsonb_build_object('id_parroquia', p.id_parroquia, 'nombre', p.nombre, 'direccion', p.direccion, 'telefono_parroquia', p.telefono, 'correo_parroquia', p.correo,
               'id_circunscripcion', p.id_circunscripcion, 'id_territorio', p.id_territorio,
               'puede', workflow.f_obtener_siguiente_estado(p.estado, 'EDITAR_PARROQUIA', 'PARROQUIAS') IS NOT NULL)
        FROM parroquia.parroquias p WHERE p.id_parroquia = workflow.f_ctx_parroquia()
    $$;
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP FUNCTION parroquia.f_datos_parroquia(), parroquia.f_asistente_posponer(boolean), parroquia.f_asistente();
    DROP TABLE parroquia.asistente_usuario, parroquia.pasos_configuracion;
    DROP FUNCTION ${PASOS.map(([clave]) => `${funcion(clave)}()`).join(', ')};
  `);
};
