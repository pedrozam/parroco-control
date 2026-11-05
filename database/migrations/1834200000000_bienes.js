// Fase 9 (1): inmuebles, ambientes, activos fijos y mejoras (módulos 3.17 y 3.18), en el módulo adicional
// "Inmuebles y activos".
//
// Inmuebles: casas parroquiales, oficinas, salones, terrenos y también los templos y capillas. Un templo es un
// inmueble: el catálogo de templos del plan base sigue siendo la fuente de nombre, dirección y estado (lo usan misas y
// sacramentos) y cada templo tiene su inmueble con el resto de los datos. Un inmueble de tipo templo o capilla se crea
// y edita a través del templo.
//
// Estado legal: titular del derecho, situación, folio real, código catastral, superficies y documentos escaneados.
// Ambientes dentro de cada inmueble (oficinas, salones). Activos: vehículos, mobiliario, imágenes, herramientas y
// signos sacramentales, con código, ubicación, estado, fotos y valor estimado.
//
// Mejoras de un inmueble, un ambiente o un activo: el párroco elige en Parámetros si se planifican con cotizaciones (se
// aprueba una y los pagos salen como gasto de la contabilidad) o como lista simple de pendientes.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, bienes, contabilidad, misas, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const DENEGADO = `notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;`;
const AUD = `id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz`;
const q = (t) => `'${String(t).replace(/'/g, "''")}'`;

let n = 0;
const parche = (firma, pares) => {
  const lit = (t) => { n += 1; return `$p${n}$${t}$p${n}$`; };
  const pasos = pares.map(([a, b]) => `
      IF position(${lit(a)} IN d) = 0 THEN RAISE EXCEPTION 'No se encontró el texto a cambiar en ${firma}: %', ${lit(a.slice(0, 80))}; END IF;
      d := replace(d, ${lit(a)}, ${lit(b)});`).join('');
  return `
    DO $parche$
    DECLARE d text := pg_get_functiondef('${firma}'::regprocedure);
    BEGIN${pasos}
      EXECUTE d;
    END $parche$;`;
};
const inverso = (pares) => pares.map(([a, b]) => [b, a]).reverse();
const REINICIO = 'contabilidad.p_gestion_reinicio(text,boolean,text,integer,integer)';
const reinicio = [[`m.origen IN ('COBRO', 'COLECTA', 'PAGO_CLERO', 'ENTREGA_ARQ')`, `m.origen IN ('COBRO', 'COLECTA', 'PAGO_CLERO', 'ENTREGA_ARQ', 'MEJORA')`]];
const PARCHES = [[REINICIO, reinicio]];

// grupo: [nombre, [[código, nombre, atributos]]]
const CLASIFICADORES = {
  TIPO_INMUEBLE: ['Tipos de inmueble', [['TEMPLO', 'Templo', { templo: 'TEMPLO' }], ['CAPILLA', 'Capilla', { templo: 'CAPILLA' }], ['CASA_PARROQUIAL', 'Casa parroquial'],
    ['OFICINAS', 'Oficinas parroquiales'], ['SALON', 'Salón o centro pastoral'], ['COLEGIO', 'Unidad educativa'], ['TERRENO', 'Terreno'], ['OTRO', 'Otro']]],
  TITULAR_INMUEBLE: ['Titulares del derecho de un inmueble', [['ARQUIDIOCESIS', 'Arquidiócesis o diócesis'], ['PARROQUIA', 'La parroquia'], ['CONGREGACION', 'Congregación religiosa'], ['TERCERO', 'Un tercero']]],
  SITUACION_LEGAL: ['Situación legal de un inmueble', [['SANEADO', 'Saneado'], ['EN_TRAMITE', 'En trámite'], ['SIN_DOCUMENTOS', 'Sin documentos'], ['COMODATO', 'En comodato'], ['ALQUILADO', 'Alquilado']]],
  ESTADO_CONSERVACION: ['Estado de conservación', [['BUENO', 'Bueno'], ['REGULAR', 'Regular'], ['MALO', 'Malo'], ['CRITICO', 'Crítico']]],
  TIPO_DOCUMENTO_INMUEBLE: ['Documentos de un inmueble', [['TESTIMONIO', 'Testimonio de propiedad'], ['FOLIO_REAL', 'Folio real'], ['PLANO', 'Planos'], ['IMPUESTOS', 'Impuestos'], ['OTRO', 'Otro']]],
  TIPO_AMBIENTE: ['Tipos de ambiente', [['OFICINA', 'Oficina'], ['SALON', 'Salón'], ['AULA', 'Aula'], ['SACRISTIA', 'Sacristía'], ['DEPOSITO', 'Depósito'], ['VIVIENDA', 'Vivienda'], ['OTRO', 'Otro']]],
  TIPO_ACTIVO: ['Tipos de activo fijo', [['VEHICULO', 'Vehículo o moto'], ['MOBILIARIO', 'Mobiliario'], ['IMAGEN', 'Imagen religiosa'], ['SIGNO', 'Signo sacramental'],
    ['HERRAMIENTA', 'Herramienta'], ['EQUIPO', 'Equipo electrónico'], ['OTRO', 'Otro']]],
  TIPO_MEJORA: ['Tipos de mejora', [['MANTENIMIENTO', 'Mantenimiento'], ['REPARACION', 'Reparación'], ['RESTAURACION', 'Restauración'], ['CONSTRUCCION', 'Construcción'], ['AMPLIACION', 'Ampliación']]],
};

const G = 'BIENES_GESTION';
const A = 'BIENES_APROBAR';
const C = 'CONTABILIDAD_ADMIN';
const ACT = [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Activo', 'exito'], ['INACTIVO', 'Inactivo', 'neutro']];
// tabla: [nombre_tabla, descripción, estados, transacciones [transacción, descripción, ícono, [[de, a]], rol]]
const TABLAS = {
  INMUEBLES: ['inmuebles', 'Inmuebles de la parroquia', ACT, [
    ['CREAR_INMUEBLE', 'Nuevo inmueble', 'add', [['INICIAL', 'ACTIVO']], G], ['EDITAR_INMUEBLE', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], G],
    ['INHABILITAR_INMUEBLE', 'Inhabilitar', 'block', [['ACTIVO', 'INACTIVO']], G], ['HABILITAR_INMUEBLE', 'Habilitar', 'check_circle', [['INACTIVO', 'ACTIVO']], G]]],
  DOCUMENTOS_INMUEBLE: ['documentos', 'Documentos legales de un inmueble', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'Vigente', 'exito'], ['ELIMINADO', 'Eliminado', 'neutro']], [
    ['SUBIR_DOCUMENTO', 'Subir documento', 'upload_file', [['INICIAL', 'ACTIVO']], G], ['ELIMINAR_DOCUMENTO', 'Quitar', 'delete', [['ACTIVO', 'ELIMINADO']], G]]],
  AMBIENTES: ['ambientes', 'Ambientes de un inmueble', ACT, [
    ['CREAR_AMBIENTE', 'Nuevo ambiente', 'add', [['INICIAL', 'ACTIVO']], G], ['EDITAR_AMBIENTE', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], G],
    ['INHABILITAR_AMBIENTE', 'Inhabilitar', 'block', [['ACTIVO', 'INACTIVO']], G], ['HABILITAR_AMBIENTE', 'Habilitar', 'check_circle', [['INACTIVO', 'ACTIVO']], G]]],
  ACTIVOS: ['activos', 'Activos fijos', [['INICIAL', 'Inicio del registro', 'neutro'], ['ACTIVO', 'En uso', 'exito'], ['BAJA', 'De baja', 'neutro']], [
    ['CREAR_ACTIVO', 'Nuevo activo', 'add', [['INICIAL', 'ACTIVO']], G], ['EDITAR_ACTIVO', 'Editar', 'edit', [['ACTIVO', 'ACTIVO']], G],
    ['DAR_BAJA_ACTIVO', 'Dar de baja', 'block', [['ACTIVO', 'BAJA']], G], ['REACTIVAR_ACTIVO', 'Reactivar', 'check_circle', [['BAJA', 'ACTIVO']], G]]],
  MEJORAS: ['mejoras', 'Mejoras, reparaciones y mantenimientos', [['INICIAL', 'Inicio del registro', 'neutro'], ['IDENTIFICADA', 'Identificada', 'alerta'], ['COTIZADA', 'Cotizada', 'info'],
    ['APROBADA', 'Aprobada', 'info'], ['EN_EJECUCION', 'En ejecución', 'alerta'], ['CONCLUIDA', 'Concluida', 'exito'], ['DESCARTADA', 'Descartada', 'neutro']], [
    ['CREAR_MEJORA', 'Nueva mejora', 'add', [['INICIAL', 'IDENTIFICADA']], G],
    ['EDITAR_MEJORA', 'Editar', 'edit', [['IDENTIFICADA', 'IDENTIFICADA'], ['COTIZADA', 'COTIZADA'], ['APROBADA', 'APROBADA'], ['EN_EJECUCION', 'EN_EJECUCION']], G],
    ['INICIAR_MEJORA', 'Empezar', 'play_arrow', [['IDENTIFICADA', 'EN_EJECUCION'], ['APROBADA', 'EN_EJECUCION']], G],
    ['CONCLUIR_MEJORA', 'Concluir', 'task_alt', [['EN_EJECUCION', 'CONCLUIDA']], G],
    ['DESCARTAR_MEJORA', 'Descartar', 'block', [['IDENTIFICADA', 'DESCARTADA'], ['COTIZADA', 'DESCARTADA'], ['APROBADA', 'DESCARTADA']], G]]],
  COTIZACIONES: ['cotizaciones', 'Cotizaciones de una mejora', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADA', 'Por decidir', 'alerta'], ['APROBADA', 'Aprobada', 'exito'], ['DESCARTADA', 'Descartada', 'neutro']], [
    ['REGISTRAR_COTIZACION', 'Agregar cotización', 'request_quote', [['INICIAL', 'REGISTRADA']], G],
    ['APROBAR_COTIZACION', 'Aprobar', 'task_alt', [['REGISTRADA', 'APROBADA']], A],
    ['DESCARTAR_COTIZACION', 'Descartar', 'block', [['REGISTRADA', 'DESCARTADA']], G]]],
  PAGOS_MEJORA: ['pagos_mejora', 'Pagos de una mejora', [['INICIAL', 'Inicio del registro', 'neutro'], ['REGISTRADO', 'Registrado', 'exito'], ['ANULADO', 'Anulado', 'peligro']], [
    ['REGISTRAR_PAGO_MEJORA', 'Registrar pago', 'payments', [['INICIAL', 'REGISTRADO']], C], ['ANULAR_PAGO_MEJORA', 'Anular', 'block', [['REGISTRADO', 'ANULADO']], C]]],
};

const flujo = () => Object.entries(TABLAS).map(([tabla, [nombre, desc, estados, trs]]) => `
    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion, modulo_comercial) VALUES (${q(tabla)}, 'BIENES', 'bienes', ${q(nombre)}, ${q(desc)}, 'INMUEBLES');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES ${estados.map(([e, d, t], i) => `(${q(tabla)}, ${q(e)}, ${q(d)}, ${q(t)}, ${i})`).join(', ')};
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden) VALUES ${trs.map(([t, d, i], k) => `(${q(tabla)}, ${q(t)}, ${q(d)}, ${q(i)}, ${k + 1})`).join(', ')};
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES ${trs.flatMap(([t, , , pasos]) => pasos.map(([a, b]) => `(${q(tabla)}, ${q(a)}, ${q(t)}, ${q(b)})`)).join(', ')};
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES ${trs.map(([t, , , , r]) => `(${q(r)}, ${q(tabla)}, ${q(t)})`).join(', ')};`).join('\n');

const acciones = (tabla, estado) => `(SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('${tabla}', ${estado}) a)`;
const nombreClas = (col) => `(SELECT c.nombre FROM parametricas.par_clasificador c WHERE c.id_clasificador = ${col})`;
const enGrupo = (grupo, valor) => `EXISTS (SELECT 1 FROM parametricas.f_clasificador('${grupo}') c WHERE c.id = ${valor})`;
// Valida un clasificador opcional del json.
const opcional = (grupo, campo, mensaje) => `IF NULLIF(j ->> '${campo}', '') IS NOT NULL AND NOT ${enGrupo(grupo, `(j ->> '${campo}')::integer`)} THEN notificacion := '${mensaje}'; RETURN; END IF;`;
const MONTO = `'^[0-9]{1,10}([.][0-9]{1,2})?$'`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    CREATE SCHEMA bienes;
    GRANT USAGE ON SCHEMA bienes TO pc_app;

    INSERT INTO workflow.wf_modulos (modulo, nombre, descripcion, icono, orden) VALUES ('BIENES', 'Bienes', 'Inmuebles, ambientes, activos fijos y mejoras', 'home_work', 8);
    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('BIENES_CONSULTA', 'BIENES', 'Ve inmuebles, activos y mejoras'),
      ('BIENES_GESTION', 'BIENES', 'Registra inmuebles, ambientes, activos y mejoras'),
      ('BIENES_APROBAR', 'BIENES', 'Aprueba la cotización de una mejora');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol, habilitado) VALUES
      ('PARROCO', 'BIENES_CONSULTA', true), ('PARROCO', 'BIENES_GESTION', true), ('PARROCO', 'BIENES_APROBAR', true),
      ('ADMINISTRADOR', 'BIENES_CONSULTA', true), ('ADMINISTRADOR', 'BIENES_GESTION', true),
      ('SACRISTAN', 'BIENES_CONSULTA', true), ('SACRISTAN', 'BIENES_GESTION', true),
      ('SECRETARIA', 'BIENES_CONSULTA', true), ('CONTADOR', 'BIENES_CONSULTA', true);

    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, editable, tipo, ambito) VALUES
      ('BIENES_MEJORAS_CON_COTIZACION', 'false', 'Las mejoras de inmuebles y activos se planifican con cotizaciones y su pago sale de la contabilidad', false, 'BOOLEANO', 'PARROQUIA');

    INSERT INTO contabilidad.categorias (tipo, codigo, nombre, estado, transaccion) VALUES ('GASTO', 'MEJORAS_BIENES', 'Mantenimiento y mejoras de bienes', 'ACTIVA', 'CREAR_CATEGORIA');
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check,
      ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ', 'MEJORA'));

    -- ---------------------------------------------------------------- tablas
    CREATE TABLE bienes.inmuebles (
      id_inmueble integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombre varchar(160) NOT NULL,
      direccion varchar(300),
      mapa_url varchar(500),
      id_templo integer UNIQUE REFERENCES parroquia.templos (id_templo),
      titular integer REFERENCES parametricas.par_clasificador (id_clasificador),
      situacion_legal integer REFERENCES parametricas.par_clasificador (id_clasificador),
      folio_real varchar(60),
      codigo_catastral varchar(60),
      superficie_terreno numeric(12, 2) CHECK (superficie_terreno >= 0),
      superficie_construida numeric(12, 2) CHECK (superficie_construida >= 0),
      conservacion integer REFERENCES parametricas.par_clasificador (id_clasificador),
      observaciones varchar(1000),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE INDEX ix_inmuebles_parroquia ON bienes.inmuebles (id_parroquia);

    CREATE TABLE bienes.documentos (
      id_documento integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_inmueble integer NOT NULL REFERENCES bienes.inmuebles (id_inmueble),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      descripcion varchar(200),
      archivo varchar(80) NOT NULL,
      tipo_archivo varchar(40) NOT NULL,
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );

    CREATE TABLE bienes.ambientes (
      id_ambiente integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_inmueble integer NOT NULL REFERENCES bienes.inmuebles (id_inmueble),
      nombre varchar(120) NOT NULL,
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      capacidad integer CHECK (capacidad BETWEEN 0 AND 100000),
      conservacion integer REFERENCES parametricas.par_clasificador (id_clasificador),
      observaciones varchar(500),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );
    CREATE UNIQUE INDEX ux_ambientes_nombre ON bienes.ambientes (id_inmueble, lower(nombre)) WHERE estado = 'ACTIVO';

    CREATE TABLE bienes.activos (
      id_activo integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      codigo varchar(20) NOT NULL,
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      nombre varchar(160) NOT NULL,
      descripcion varchar(1000),
      id_inmueble integer REFERENCES bienes.inmuebles (id_inmueble),
      id_ambiente integer REFERENCES bienes.ambientes (id_ambiente),
      marca varchar(80),
      modelo varchar(80),
      serie varchar(80),
      fecha_adquisicion date,
      valor_estimado numeric(12, 2) CHECK (valor_estimado >= 0),
      conservacion integer REFERENCES parametricas.par_clasificador (id_clasificador),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      UNIQUE (id_parroquia, codigo)
    );

    CREATE TABLE bienes.fotos (
      id_foto integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_inmueble integer REFERENCES bienes.inmuebles (id_inmueble),
      id_activo integer REFERENCES bienes.activos (id_activo),
      archivo varchar(80) NOT NULL,
      tipo_archivo varchar(40) NOT NULL,
      ${AUD},
      CHECK ((id_inmueble IS NULL) <> (id_activo IS NULL))
    );

    CREATE TABLE bienes.mejoras (
      id_mejora integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_inmueble integer REFERENCES bienes.inmuebles (id_inmueble),
      id_ambiente integer REFERENCES bienes.ambientes (id_ambiente),
      id_activo integer REFERENCES bienes.activos (id_activo),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      titulo varchar(160) NOT NULL,
      descripcion varchar(1000),
      prioridad varchar(10) NOT NULL CHECK (prioridad IN ('ALTA', 'MEDIA', 'BAJA')),
      costo_estimado numeric(12, 2) CHECK (costo_estimado >= 0),
      fecha_limite date,
      con_cotizacion boolean NOT NULL,
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD},
      CHECK (id_inmueble IS NOT NULL OR id_activo IS NOT NULL)
    );
    CREATE INDEX ix_mejoras_parroquia ON bienes.mejoras (id_parroquia, estado);

    CREATE TABLE bienes.cotizaciones (
      id_cotizacion integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_mejora integer NOT NULL REFERENCES bienes.mejoras (id_mejora),
      proveedor varchar(160) NOT NULL,
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      detalle varchar(1000),
      archivo varchar(80),
      tipo_archivo varchar(40),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );

    CREATE TABLE bienes.pagos_mejora (
      id_pago integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_mejora integer NOT NULL REFERENCES bienes.mejoras (id_mejora),
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      fecha date NOT NULL,
      id_cuenta integer NOT NULL REFERENCES contabilidad.cuentas (id_cuenta),
      id_medio integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      referencia varchar(80),
      monto numeric(12, 2) NOT NULL CHECK (monto > 0),
      motivo varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      ${AUD}
    );

    REVOKE ALL ON ALL TABLES IN SCHEMA bienes FROM pc_app;
    ${['inmuebles', 'documentos', 'ambientes', 'activos', 'mejoras', 'cotizaciones', 'pagos_mejora'].map((t) => {
      const pk = { inmuebles: 'id_inmueble', documentos: 'id_documento', ambientes: 'id_ambiente', activos: 'id_activo', mejoras: 'id_mejora', cotizaciones: 'id_cotizacion', pagos_mejora: 'id_pago' }[t];
      return `CREATE TRIGGER tg_auditar AFTER INSERT OR UPDATE ON bienes.${t} FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('${pk}');`;
    }).join('\n    ')}
  `);

  for (const [grupo, [nombre, hijos]] of Object.entries(CLASIFICADORES)) {
    pgm.sql(`INSERT INTO parametricas.par_clasificador (codigo, nombre, transaccion) VALUES (${q(grupo)}, ${q(nombre)}, 'CREAR_CLASIFICADOR');`);
    hijos.forEach(([c, nm, atr], i) => pgm.sql(`INSERT INTO parametricas.par_clasificador (id_padre, codigo, nombre, orden, atributos, transaccion)
      SELECT id_clasificador, ${q(c)}, ${q(nm)}, ${i + 1}, ${q(JSON.stringify(atr ?? {}))}::jsonb, 'CREAR_CLASIFICADOR' FROM parametricas.par_clasificador WHERE codigo = ${q(grupo)} AND id_padre IS NULL;`));
  }

  pgm.sql(String.raw`
    -- ---------------------------------------------------------------- templos
    -- Tipo de inmueble que corresponde a un tipo de templo, y al revés.
    CREATE FUNCTION bienes.f_tipo_inmueble_de_templo(p_tipo_templo integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE((SELECT i.id FROM parametricas.f_clasificador('TIPO_INMUEBLE') i
                        WHERE i.atributos ->> 'templo' = (SELECT codigo FROM parametricas.par_clasificador WHERE id_clasificador = p_tipo_templo)),
                      (SELECT i.id FROM parametricas.f_clasificador('TIPO_INMUEBLE') i WHERE i.codigo = 'TEMPLO'))
    $$;
    CREATE FUNCTION bienes.f_tipo_templo_de_inmueble(p_tipo integer) RETURNS integer
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT t.id FROM parametricas.f_clasificador('TIPO_TEMPLO') t
       WHERE t.codigo = (SELECT i.atributos ->> 'templo' FROM parametricas.f_clasificador('TIPO_INMUEBLE') i WHERE i.id = p_tipo)
    $$;

    -- Cada templo tiene su inmueble: nombre, dirección, mapa y estado siguen al templo.
    CREATE FUNCTION bienes.tg_templo_inmueble() RETURNS trigger
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      INSERT INTO bienes.inmuebles (id_parroquia, tipo, nombre, direccion, mapa_url, id_templo, estado, transaccion, id_creado_por)
      VALUES (NEW.id_parroquia, bienes.f_tipo_inmueble_de_templo(NEW.tipo), NEW.nombre, NEW.direccion, NEW.mapa_url, NEW.id_templo,
              CASE WHEN NEW.estado = 'ACTIVO' THEN 'ACTIVO' ELSE 'INACTIVO' END, 'DESDE_TEMPLO', workflow.f_ctx_usuario())
      ON CONFLICT (id_templo) DO UPDATE SET tipo = EXCLUDED.tipo, nombre = EXCLUDED.nombre, direccion = EXCLUDED.direccion, mapa_url = EXCLUDED.mapa_url, estado = EXCLUDED.estado,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now();
      RETURN NULL;
    END $$;
    CREATE TRIGGER tg_templo_inmueble AFTER INSERT OR UPDATE ON parroquia.templos FOR EACH ROW EXECUTE FUNCTION bienes.tg_templo_inmueble();
    INSERT INTO bienes.inmuebles (id_parroquia, tipo, nombre, direccion, mapa_url, id_templo, estado, transaccion)
    SELECT t.id_parroquia, bienes.f_tipo_inmueble_de_templo(t.tipo), t.nombre, t.direccion, t.mapa_url, t.id_templo,
           CASE WHEN t.estado = 'ACTIVO' THEN 'ACTIVO' ELSE 'INACTIVO' END, 'DESDE_TEMPLO'
      FROM parroquia.templos t;

    -- ---------------------------------------------------------------- consultas
    CREATE FUNCTION bienes.f_ve() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT workflow.f_ctx_parroquia() IS NOT NULL AND workflow.f_tiene_rol('BIENES_CONSULTA') AND empresa.f_modulo_habilitado('INMUEBLES') $$;

    CREATE FUNCTION bienes.f_con_cotizacion() RETURNS boolean
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE(parroquia.f_parametro('BIENES_MEJORAS_CON_COTIZACION'), 'false') = 'true' $$;

    CREATE FUNCTION bienes.f_parametros() RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('hoy', l.hoy, 'abierto_desde', l.abierto_desde, 'mejora_maxima', (l.hoy + interval '3 years')::date,
        'con_cotizacion', bienes.f_con_cotizacion(),
        'puede_gestionar', workflow.f_tiene_rol('BIENES_GESTION'), 'puede_aprobar', workflow.f_tiene_rol('BIENES_APROBAR'), 'puede_pagar', workflow.f_tiene_rol('CONTABILIDAD_ADMIN'),
        'clasificadores', (SELECT jsonb_object_agg(g, (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'codigo', c.codigo, 'templo', c.atributos ->> 'templo') ORDER BY c.orden), '[]'::jsonb)
                                                     FROM parametricas.f_clasificador(g) c))
                             FROM unnest(ARRAY['TIPO_INMUEBLE', 'TITULAR_INMUEBLE', 'SITUACION_LEGAL', 'ESTADO_CONSERVACION', 'TIPO_DOCUMENTO_INMUEBLE', 'TIPO_AMBIENTE', 'TIPO_ACTIVO', 'TIPO_MEJORA']) g),
        'inmuebles', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', i.id_inmueble, 'nombre', i.nombre,
                         'ambientes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id_ambiente, 'nombre', a.nombre) ORDER BY a.nombre), '[]'::jsonb) FROM bienes.ambientes a WHERE a.id_inmueble = i.id_inmueble AND a.estado = 'ACTIVO'))
                         ORDER BY i.nombre), '[]'::jsonb) FROM bienes.inmuebles i WHERE i.id_parroquia = workflow.f_ctx_parroquia() AND i.estado = 'ACTIVO'),
        'activos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id_activo, 'nombre', x.codigo || ' · ' || x.nombre) ORDER BY x.codigo), '[]'::jsonb)
                      FROM bienes.activos x WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND x.estado = 'ACTIVO'),
        'cuentas', CASE WHEN workflow.f_tiene_rol('CONTABILIDAD_ADMIN') THEN (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'nombre', v.nombre, 'descripcion', v.tipo_nombre || ' · Bs ' || to_char(v.saldo, 'FM999G999G990D00'), 'fecha_saldo', v.fecha_saldo)), '[]'::jsonb)
                      FROM contabilidad.f_cuentas_visibles() v WHERE v.estado = 'ACTIVA') ELSE '[]'::jsonb END,
        'medios', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre, 'requiere_referencia', (m.atributos ->> 'requiere_referencia')::boolean) ORDER BY m.orden), '[]'::jsonb) FROM parametricas.f_clasificador('MEDIO_PAGO') m),
        'nuevo_inmueble', ${acciones('INMUEBLES', "'INICIAL'")}, 'nuevo_activo', ${acciones('ACTIVOS', "'INICIAL'")}, 'nueva_mejora', ${acciones('MEJORAS', "'INICIAL'")})
        FROM contabilidad.f_limites() l
       WHERE bienes.f_ve()
    $$;

    CREATE FUNCTION bienes.f_pendientes_de(p_inmueble integer, p_activo integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM bienes.mejoras m WHERE m.estado NOT IN ('CONCLUIDA', 'DESCARTADA')
         AND ((p_inmueble IS NOT NULL AND m.id_inmueble = p_inmueble) OR (p_activo IS NOT NULL AND m.id_activo = p_activo))
    $$;

    CREATE FUNCTION bienes.f_listar_inmuebles()
    RETURNS TABLE (id integer, tipo varchar, es_templo boolean, nombre varchar, direccion varchar, conservacion varchar, situacion varchar, ambientes bigint, activos bigint,
                   mejoras_pendientes bigint, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT i.id_inmueble, ${nombreClas('i.tipo')}, i.id_templo IS NOT NULL, i.nombre, i.direccion, ${nombreClas('i.conservacion')}, ${nombreClas('i.situacion_legal')},
             (SELECT count(*) FROM bienes.ambientes a WHERE a.id_inmueble = i.id_inmueble AND a.estado = 'ACTIVO'),
             (SELECT count(*) FROM bienes.activos x WHERE x.id_inmueble = i.id_inmueble AND x.estado = 'ACTIVO'),
             bienes.f_pendientes_de(i.id_inmueble, NULL), i.estado, e.descripcion, e.tono, ${acciones('INMUEBLES', 'i.estado')}
        FROM bienes.inmuebles i JOIN workflow.wf_estados e ON e.tabla = 'INMUEBLES' AND e.estado = i.estado
       WHERE i.id_parroquia = workflow.f_ctx_parroquia() AND bienes.f_ve()
       ORDER BY i.estado, i.id_templo IS NULL, i.nombre
    $$;

    CREATE FUNCTION bienes.f_mejoras_json(p_inmueble integer, p_activo integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id_mejora, 'titulo', m.titulo, 'prioridad', m.prioridad, 'estado', m.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
               'ambiente', (SELECT a.nombre FROM bienes.ambientes a WHERE a.id_ambiente = m.id_ambiente)) ORDER BY m.estado IN ('CONCLUIDA', 'DESCARTADA'), m.fecha_creado DESC), '[]'::jsonb)
        FROM bienes.mejoras m JOIN workflow.wf_estados e ON e.tabla = 'MEJORAS' AND e.estado = m.estado
       WHERE (p_inmueble IS NOT NULL AND m.id_inmueble = p_inmueble) OR (p_activo IS NOT NULL AND m.id_activo = p_activo)
    $$;

    CREATE FUNCTION bienes.f_fotos_json(p_inmueble integer, p_activo integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT COALESCE(jsonb_agg(f.id_foto ORDER BY f.id_foto), '[]'::jsonb) FROM bienes.fotos f
       WHERE (p_inmueble IS NOT NULL AND f.id_inmueble = p_inmueble) OR (p_activo IS NOT NULL AND f.id_activo = p_activo)
    $$;

    CREATE FUNCTION bienes.f_inmueble(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT to_jsonb(i) - 'id_creado_por' - 'id_modificado_por' || jsonb_build_object(
        'tipo_nombre', ${nombreClas('i.tipo')}, 'titular_nombre', ${nombreClas('i.titular')}, 'situacion_nombre', ${nombreClas('i.situacion_legal')}, 'conservacion_nombre', ${nombreClas('i.conservacion')},
        'principal', (SELECT t.principal FROM parroquia.templos t WHERE t.id_templo = i.id_templo),
        'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('INMUEBLES', 'i.estado')},
        'ambientes', (SELECT COALESCE(jsonb_agg(to_jsonb(a) - 'id_creado_por' - 'id_modificado_por' || jsonb_build_object('tipo_nombre', ${nombreClas('a.tipo')}, 'conservacion_nombre', ${nombreClas('a.conservacion')},
                          'estado_descripcion', ea.descripcion, 'estado_tono', ea.tono, 'acciones', ${acciones('AMBIENTES', 'a.estado')},
                          'activos', (SELECT count(*) FROM bienes.activos x WHERE x.id_ambiente = a.id_ambiente AND x.estado = 'ACTIVO')) ORDER BY a.estado, a.nombre), '[]'::jsonb)
                        FROM bienes.ambientes a JOIN workflow.wf_estados ea ON ea.tabla = 'AMBIENTES' AND ea.estado = a.estado WHERE a.id_inmueble = i.id_inmueble),
        'documentos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', d.id_documento, 'tipo', ${nombreClas('d.tipo')}, 'descripcion', d.descripcion, 'fecha', d.fecha_creado,
                           'acciones', ${acciones('DOCUMENTOS_INMUEBLE', 'd.estado')}) ORDER BY d.fecha_creado DESC), '[]'::jsonb)
                         FROM bienes.documentos d WHERE d.id_inmueble = i.id_inmueble AND d.estado = 'ACTIVO'),
        'nuevo_documento', ${acciones('DOCUMENTOS_INMUEBLE', "'INICIAL'")}, 'nuevo_ambiente', ${acciones('AMBIENTES', "'INICIAL'")},
        'fotos', bienes.f_fotos_json(i.id_inmueble, NULL), 'mejoras', bienes.f_mejoras_json(i.id_inmueble, NULL))
        FROM bienes.inmuebles i JOIN workflow.wf_estados e ON e.tabla = 'INMUEBLES' AND e.estado = i.estado
       WHERE i.id_inmueble = p_id AND i.id_parroquia = workflow.f_ctx_parroquia() AND bienes.f_ve()
    $$;

    CREATE FUNCTION bienes.f_listar_activos()
    RETURNS TABLE (id integer, codigo varchar, tipo integer, tipo_nombre varchar, nombre varchar, ubicacion text, id_inmueble integer, conservacion varchar, valor_estimado numeric,
                   mejoras_pendientes bigint, fotos bigint, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT x.id_activo, x.codigo, x.tipo, ${nombreClas('x.tipo')}, x.nombre,
             concat_ws(' · ', (SELECT i.nombre FROM bienes.inmuebles i WHERE i.id_inmueble = x.id_inmueble), (SELECT a.nombre FROM bienes.ambientes a WHERE a.id_ambiente = x.id_ambiente)),
             x.id_inmueble, ${nombreClas('x.conservacion')}, x.valor_estimado, bienes.f_pendientes_de(NULL, x.id_activo),
             (SELECT count(*) FROM bienes.fotos f WHERE f.id_activo = x.id_activo), x.estado, e.descripcion, e.tono, ${acciones('ACTIVOS', 'x.estado')}
        FROM bienes.activos x JOIN workflow.wf_estados e ON e.tabla = 'ACTIVOS' AND e.estado = x.estado
       WHERE x.id_parroquia = workflow.f_ctx_parroquia() AND bienes.f_ve()
       ORDER BY x.estado, x.codigo
    $$;

    CREATE FUNCTION bienes.f_activo(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT to_jsonb(x) - 'id_creado_por' - 'id_modificado_por' || jsonb_build_object(
        'tipo_nombre', ${nombreClas('x.tipo')}, 'conservacion_nombre', ${nombreClas('x.conservacion')},
        'inmueble', (SELECT i.nombre FROM bienes.inmuebles i WHERE i.id_inmueble = x.id_inmueble), 'ambiente', (SELECT a.nombre FROM bienes.ambientes a WHERE a.id_ambiente = x.id_ambiente),
        'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('ACTIVOS', 'x.estado')},
        'fotos', bienes.f_fotos_json(NULL, x.id_activo), 'mejoras', bienes.f_mejoras_json(NULL, x.id_activo))
        FROM bienes.activos x JOIN workflow.wf_estados e ON e.tabla = 'ACTIVOS' AND e.estado = x.estado
       WHERE x.id_activo = p_id AND x.id_parroquia = workflow.f_ctx_parroquia() AND bienes.f_ve()
    $$;

    CREATE FUNCTION bienes.f_pagado(p_mejora integer) RETURNS numeric
    LANGUAGE sql STABLE ${DEFINER} AS $$ SELECT COALESCE(sum(monto), 0) FROM bienes.pagos_mejora WHERE id_mejora = p_mejora AND estado = 'REGISTRADO' $$;

    CREATE FUNCTION bienes.f_listar_mejoras()
    RETURNS TABLE (id integer, id_inmueble integer, id_activo integer, titulo varchar, tipo varchar, bien text, prioridad varchar, costo_estimado numeric, pagado numeric, fecha_limite date,
                   con_cotizacion boolean, estado varchar, estado_descripcion varchar, estado_tono varchar, acciones jsonb)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT m.id_mejora, m.id_inmueble, m.id_activo, m.titulo, ${nombreClas('m.tipo')},
             COALESCE((SELECT x.codigo || ' · ' || x.nombre FROM bienes.activos x WHERE x.id_activo = m.id_activo),
                      concat_ws(' · ', (SELECT i.nombre FROM bienes.inmuebles i WHERE i.id_inmueble = m.id_inmueble), (SELECT a.nombre FROM bienes.ambientes a WHERE a.id_ambiente = m.id_ambiente))),
             m.prioridad, m.costo_estimado, bienes.f_pagado(m.id_mejora), m.fecha_limite, m.con_cotizacion, m.estado, e.descripcion, e.tono, ${acciones('MEJORAS', 'm.estado')}
        FROM bienes.mejoras m JOIN workflow.wf_estados e ON e.tabla = 'MEJORAS' AND e.estado = m.estado
       WHERE m.id_parroquia = workflow.f_ctx_parroquia() AND bienes.f_ve()
       ORDER BY m.estado IN ('CONCLUIDA', 'DESCARTADA'), CASE m.prioridad WHEN 'ALTA' THEN 0 WHEN 'MEDIA' THEN 1 ELSE 2 END, m.fecha_limite NULLS LAST, m.fecha_creado DESC
    $$;

    CREATE FUNCTION bienes.f_mejora(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT to_jsonb(m) - 'id_creado_por' - 'id_modificado_por' || jsonb_build_object(
        'tipo_nombre', ${nombreClas('m.tipo')}, 'pagado', bienes.f_pagado(m.id_mejora),
        'inmueble', (SELECT i.nombre FROM bienes.inmuebles i WHERE i.id_inmueble = m.id_inmueble), 'ambiente', (SELECT a.nombre FROM bienes.ambientes a WHERE a.id_ambiente = m.id_ambiente),
        'activo', (SELECT x.codigo || ' · ' || x.nombre FROM bienes.activos x WHERE x.id_activo = m.id_activo),
        'estado_descripcion', e.descripcion, 'estado_tono', e.tono, 'acciones', ${acciones('MEJORAS', 'm.estado')},
        'cotizaciones', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', c.id_cotizacion, 'proveedor', c.proveedor, 'monto', c.monto, 'detalle', c.detalle, 'tiene_archivo', c.archivo IS NOT NULL,
                            'estado', c.estado, 'estado_descripcion', ec.descripcion, 'estado_tono', ec.tono, 'acciones', ${acciones('COTIZACIONES', 'c.estado')}) ORDER BY c.monto), '[]'::jsonb)
                           FROM bienes.cotizaciones c JOIN workflow.wf_estados ec ON ec.tabla = 'COTIZACIONES' AND ec.estado = c.estado WHERE c.id_mejora = m.id_mejora),
        'nueva_cotizacion', CASE WHEN m.con_cotizacion AND m.estado IN ('IDENTIFICADA', 'COTIZADA') THEN ${acciones('COTIZACIONES', "'INICIAL'")} ELSE '[]'::jsonb END,
        'pagos', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', p.id_pago, 'fecha', p.fecha, 'monto', p.monto, 'cuenta', k.nombre, 'medio', ${nombreClas('p.id_medio')}, 'referencia', p.referencia,
                     'motivo', p.motivo, 'estado', p.estado, 'estado_descripcion', ep.descripcion, 'estado_tono', ep.tono, 'acciones', ${acciones('PAGOS_MEJORA', 'p.estado')}) ORDER BY p.fecha, p.id_pago), '[]'::jsonb)
                    FROM bienes.pagos_mejora p JOIN contabilidad.cuentas k ON k.id_cuenta = p.id_cuenta JOIN workflow.wf_estados ep ON ep.tabla = 'PAGOS_MEJORA' AND ep.estado = p.estado
                   WHERE p.id_mejora = m.id_mejora),
        'puede_pagar', m.con_cotizacion AND m.estado IN ('APROBADA', 'EN_EJECUCION', 'CONCLUIDA') AND workflow.f_obtener_siguiente_estado('INICIAL', 'REGISTRAR_PAGO_MEJORA', 'PAGOS_MEJORA') IS NOT NULL)
        FROM bienes.mejoras m JOIN workflow.wf_estados e ON e.tabla = 'MEJORAS' AND e.estado = m.estado
       WHERE m.id_mejora = p_id AND m.id_parroquia = workflow.f_ctx_parroquia() AND bienes.f_ve()
    $$;

    -- Archivos: devuelven el nombre guardado sólo a quien puede verlo.
    CREATE FUNCTION bienes.f_archivo(p_que text, p_id integer) RETURNS TABLE (archivo varchar, tipo varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT d.archivo, d.tipo_archivo FROM bienes.documentos d JOIN bienes.inmuebles i ON i.id_inmueble = d.id_inmueble
       WHERE p_que = 'documento' AND d.id_documento = p_id AND d.estado = 'ACTIVO' AND i.id_parroquia = workflow.f_ctx_parroquia() AND bienes.f_ve()
      UNION ALL
      SELECT f.archivo, f.tipo_archivo FROM bienes.fotos f LEFT JOIN bienes.inmuebles i ON i.id_inmueble = f.id_inmueble LEFT JOIN bienes.activos x ON x.id_activo = f.id_activo
       WHERE p_que = 'foto' AND f.id_foto = p_id AND COALESCE(i.id_parroquia, x.id_parroquia) = workflow.f_ctx_parroquia() AND bienes.f_ve()
      UNION ALL
      SELECT c.archivo, c.tipo_archivo FROM bienes.cotizaciones c JOIN bienes.mejoras m ON m.id_mejora = c.id_mejora
       WHERE p_que = 'cotizacion' AND c.id_cotizacion = p_id AND c.archivo IS NOT NULL AND m.id_parroquia = workflow.f_ctx_parroquia() AND bienes.f_ve()
    $$;

    -- Fotos de un inmueble o un activo, hasta 6 por bien.
    CREATE FUNCTION bienes.f_agregar_foto(p_inmueble integer, p_activo integer, p_archivo varchar, p_tipo varchar) RETURNS text
    LANGUAGE plpgsql ${DEFINER} AS $$
    BEGIN
      IF NOT bienes.f_ve() OR NOT workflow.f_tiene_rol('BIENES_GESTION') THEN RETURN 'No tiene permiso para agregar fotos'; END IF;
      IF NOT EXISTS (SELECT 1 FROM bienes.inmuebles WHERE id_inmueble = p_inmueble AND id_parroquia = workflow.f_ctx_parroquia())
         AND NOT EXISTS (SELECT 1 FROM bienes.activos WHERE id_activo = p_activo AND id_parroquia = workflow.f_ctx_parroquia()) THEN RETURN 'No encontramos el bien'; END IF;
      IF (SELECT count(*) FROM bienes.fotos WHERE id_inmueble = p_inmueble OR id_activo = p_activo) >= 6 THEN RETURN 'Ya tiene 6 fotos: quite alguna para agregar otra'; END IF;
      INSERT INTO bienes.fotos (id_inmueble, id_activo, archivo, tipo_archivo, id_creado_por)
      VALUES (CASE WHEN p_activo IS NULL THEN p_inmueble END, p_activo, p_archivo, p_tipo, workflow.f_ctx_usuario());
      RETURN NULL;
    END $$;

    CREATE FUNCTION bienes.f_quitar_foto(p_id integer) RETURNS varchar
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE v varchar;
    BEGIN
      IF NOT bienes.f_ve() OR NOT workflow.f_tiene_rol('BIENES_GESTION') THEN RETURN NULL; END IF;
      DELETE FROM bienes.fotos f USING (SELECT f2.id_foto FROM bienes.fotos f2 LEFT JOIN bienes.inmuebles i ON i.id_inmueble = f2.id_inmueble LEFT JOIN bienes.activos x ON x.id_activo = f2.id_activo
                                         WHERE f2.id_foto = p_id AND COALESCE(i.id_parroquia, x.id_parroquia) = workflow.f_ctx_parroquia()) s
       WHERE f.id_foto = s.id_foto RETURNING f.archivo INTO v;
      RETURN v;
    END $$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE bienes.p_gestion_inmueble(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      i bienes.inmuebles%ROWTYPE;
      v_sig varchar;
      v_tipo integer := NULLIF(j ->> 'tipo', '')::integer;
      v_templo_tipo integer;
      v_ok boolean;
      v_msg text;
      v_cod integer;
      v_id integer;
      v_json text;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO i FROM bienes.inmuebles WHERE id_inmueble = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(i.estado, 'INICIAL'), v_tr, 'INMUEBLES');
      IF v_sig IS NULL OR (i.id_inmueble IS NULL AND v_tr <> 'CREAR_INMUEBLE') THEN ${DENEGADO} END IF;

      IF v_tr IN ('CREAR_INMUEBLE', 'EDITAR_INMUEBLE') THEN
        IF NOT ${enGrupo('TIPO_INMUEBLE', 'v_tipo')} THEN notificacion := 'Elija el tipo de inmueble'; RETURN; END IF;
        v_templo_tipo := bienes.f_tipo_templo_de_inmueble(v_tipo);
        IF i.id_inmueble IS NOT NULL AND (i.id_templo IS NOT NULL) <> (v_templo_tipo IS NOT NULL) THEN
          notificacion := 'Un templo o capilla no puede cambiar a otro tipo de inmueble, ni al revés'; RETURN;
        END IF;
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique el nombre'; RETURN; END IF;
        IF length(COALESCE(j ->> 'direccion', '')) > 300 THEN notificacion := 'La dirección es demasiado larga'; RETURN; END IF;
        IF NULLIF(btrim(j ->> 'mapa_url'), '') IS NOT NULL AND btrim(j ->> 'mapa_url') !~ '^https://[^\s]{5,490}$' THEN notificacion := 'El enlace del mapa debe empezar con https://'; RETURN; END IF;
        ${opcional('TITULAR_INMUEBLE', 'titular', 'Elija el titular del derecho')}
        ${opcional('SITUACION_LEGAL', 'situacion_legal', 'Elija la situación legal')}
        ${opcional('ESTADO_CONSERVACION', 'conservacion', 'Elija el estado de conservación')}
        IF length(COALESCE(j ->> 'folio_real', '')) > 60 OR length(COALESCE(j ->> 'codigo_catastral', '')) > 60 THEN notificacion := 'Folio real y código catastral tienen hasta 60 caracteres'; RETURN; END IF;
        IF COALESCE(NULLIF(j ->> 'superficie_terreno', ''), '0') !~ '^[0-9]{1,8}([.][0-9]{1,2})?$' OR COALESCE(NULLIF(j ->> 'superficie_construida', ''), '0') !~ '^[0-9]{1,8}([.][0-9]{1,2})?$' THEN
          notificacion := 'Revise las superficies (metros cuadrados)'; RETURN;
        END IF;
        IF length(COALESCE(j ->> 'observaciones', '')) > 1000 THEN notificacion := 'Las observaciones son demasiado largas'; RETURN; END IF;

        -- Templos y capillas: nombre, dirección y mapa se guardan en el templo, que los comparte con misas y sacramentos.
        IF v_templo_tipo IS NOT NULL THEN
          v_json := jsonb_build_object('transaccion', CASE WHEN i.id_inmueble IS NULL THEN 'CREAR_TEMPLO' ELSE 'EDITAR_TEMPLO' END, 'id_templo', i.id_templo,
                 'tipo', v_templo_tipo, 'nombre', j ->> 'nombre', 'direccion', j ->> 'direccion', 'mapa_url', j ->> 'mapa_url',
                 'principal', COALESCE((j ->> 'principal')::boolean, (SELECT t.principal FROM parroquia.templos t WHERE t.id_templo = i.id_templo), false))::text;
          CALL misas.p_gestion_templo(v_json, v_ok, v_msg, v_cod, v_id);
          IF NOT v_ok THEN notificacion := v_msg; RETURN; END IF;
          SELECT * INTO i FROM bienes.inmuebles WHERE id_templo = v_id;
        ELSIF i.id_inmueble IS NULL THEN
          INSERT INTO bienes.inmuebles (id_parroquia, tipo, nombre, estado, transaccion, id_creado_por) VALUES (v_p, v_tipo, btrim(j ->> 'nombre'), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING * INTO i;
        END IF;
        UPDATE bienes.inmuebles SET tipo = v_tipo, nombre = btrim(j ->> 'nombre'), direccion = NULLIF(btrim(j ->> 'direccion'), ''), mapa_url = NULLIF(btrim(j ->> 'mapa_url'), ''),
               titular = NULLIF(j ->> 'titular', '')::integer, situacion_legal = NULLIF(j ->> 'situacion_legal', '')::integer, folio_real = NULLIF(btrim(j ->> 'folio_real'), ''),
               codigo_catastral = NULLIF(btrim(j ->> 'codigo_catastral'), ''), superficie_terreno = NULLIF(j ->> 'superficie_terreno', '')::numeric,
               superficie_construida = NULLIF(j ->> 'superficie_construida', '')::numeric, conservacion = NULLIF(j ->> 'conservacion', '')::integer,
               observaciones = NULLIF(btrim(j ->> 'observaciones'), ''), transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_inmueble = i.id_inmueble;
        datoadicional := i.id_inmueble; correcto := true; codigoresultado := 200; notificacion := 'Inmueble guardado'; RETURN;
      END IF;

      IF i.id_templo IS NOT NULL THEN
        v_json := jsonb_build_object('transaccion', CASE v_tr WHEN 'INHABILITAR_INMUEBLE' THEN 'INHABILITAR_TEMPLO' ELSE 'HABILITAR_TEMPLO' END, 'id_templo', i.id_templo)::text;
        CALL misas.p_gestion_templo(v_json, v_ok, v_msg, v_cod, v_id);
        IF NOT v_ok THEN notificacion := v_msg; RETURN; END IF;
      ELSE
        UPDATE bienes.inmuebles SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_inmueble = i.id_inmueble;
      END IF;
      datoadicional := i.id_inmueble; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'INHABILITAR_INMUEBLE' THEN 'Inmueble inhabilitado' ELSE 'Inmueble habilitado' END;
    END $procedure$;

    CREATE PROCEDURE bienes.p_gestion_ambiente(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      a bienes.ambientes%ROWTYPE;
      v_inmueble integer;
      v_sig varchar;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT x.* INTO a FROM bienes.ambientes x JOIN bienes.inmuebles i ON i.id_inmueble = x.id_inmueble
       WHERE x.id_ambiente = NULLIF(j ->> 'id', '')::integer AND i.id_parroquia = v_p FOR UPDATE OF x;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(a.estado, 'INICIAL'), v_tr, 'AMBIENTES');
      IF v_sig IS NULL OR (a.id_ambiente IS NULL AND v_tr <> 'CREAR_AMBIENTE') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_AMBIENTE', 'EDITAR_AMBIENTE') THEN
        v_inmueble := COALESCE(a.id_inmueble, NULLIF(j ->> 'id_inmueble', '')::integer);
        IF NOT EXISTS (SELECT 1 FROM bienes.inmuebles WHERE id_inmueble = v_inmueble AND id_parroquia = v_p AND estado = 'ACTIVO') THEN notificacion := 'Elija un inmueble habilitado'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 2 AND 120 THEN notificacion := 'Indique el nombre del ambiente'; RETURN; END IF;
        IF NOT ${enGrupo('TIPO_AMBIENTE', "NULLIF(j ->> 'tipo', '')::integer")} THEN notificacion := 'Elija el tipo de ambiente'; RETURN; END IF;
        IF COALESCE(NULLIF(j ->> 'capacidad', ''), '0') !~ '^[0-9]{1,5}$' THEN notificacion := 'La capacidad debe ser un número de personas'; RETURN; END IF;
        ${opcional('ESTADO_CONSERVACION', 'conservacion', 'Elija el estado de conservación')}
        IF length(COALESCE(j ->> 'observaciones', '')) > 500 THEN notificacion := 'Las observaciones son demasiado largas'; RETURN; END IF;
        IF EXISTS (SELECT 1 FROM bienes.ambientes WHERE id_inmueble = v_inmueble AND estado = 'ACTIVO' AND lower(nombre) = lower(btrim(j ->> 'nombre')) AND id_ambiente IS DISTINCT FROM a.id_ambiente) THEN
          notificacion := 'Ya hay un ambiente con ese nombre en el inmueble'; RETURN;
        END IF;
        IF a.id_ambiente IS NULL THEN
          INSERT INTO bienes.ambientes (id_inmueble, nombre, tipo, capacidad, conservacion, observaciones, estado, transaccion, id_creado_por)
          VALUES (v_inmueble, btrim(j ->> 'nombre'), (j ->> 'tipo')::integer, NULLIF(j ->> 'capacidad', '')::integer, NULLIF(j ->> 'conservacion', '')::integer,
                  NULLIF(btrim(j ->> 'observaciones'), ''), v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_ambiente INTO datoadicional;
        ELSE
          UPDATE bienes.ambientes SET nombre = btrim(j ->> 'nombre'), tipo = (j ->> 'tipo')::integer, capacidad = NULLIF(j ->> 'capacidad', '')::integer,
                 conservacion = NULLIF(j ->> 'conservacion', '')::integer, observaciones = NULLIF(btrim(j ->> 'observaciones'), ''), transaccion = v_tr,
                 id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_ambiente = a.id_ambiente;
          datoadicional := a.id_ambiente;
        END IF;
        correcto := true; codigoresultado := 200; notificacion := 'Ambiente guardado'; RETURN;
      END IF;
      IF v_tr = 'HABILITAR_AMBIENTE' AND EXISTS (SELECT 1 FROM bienes.ambientes WHERE id_inmueble = a.id_inmueble AND estado = 'ACTIVO' AND lower(nombre) = lower(a.nombre)) THEN
        notificacion := 'Ya hay un ambiente habilitado con ese nombre'; RETURN;
      END IF;
      UPDATE bienes.ambientes SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_ambiente = a.id_ambiente;
      datoadicional := a.id_ambiente; correcto := true; codigoresultado := 200; notificacion := 'Ambiente actualizado';
    END $procedure$;

    CREATE PROCEDURE bienes.p_gestion_documento(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      d bienes.documentos%ROWTYPE;
      v_sig varchar;
    BEGIN
      SELECT x.* INTO d FROM bienes.documentos x JOIN bienes.inmuebles i ON i.id_inmueble = x.id_inmueble WHERE x.id_documento = NULLIF(j ->> 'id', '')::integer AND i.id_parroquia = v_p;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(d.estado, 'INICIAL'), v_tr, 'DOCUMENTOS_INMUEBLE');
      IF v_p IS NULL OR v_sig IS NULL OR (d.id_documento IS NULL AND v_tr <> 'SUBIR_DOCUMENTO') THEN ${DENEGADO} END IF;
      IF v_tr = 'SUBIR_DOCUMENTO' THEN
        IF NOT EXISTS (SELECT 1 FROM bienes.inmuebles WHERE id_inmueble = NULLIF(j ->> 'id_inmueble', '')::integer AND id_parroquia = v_p) THEN notificacion := 'No encontramos el inmueble'; RETURN; END IF;
        IF NOT ${enGrupo('TIPO_DOCUMENTO_INMUEBLE', "NULLIF(j ->> 'tipo', '')::integer")} THEN notificacion := 'Elija el tipo de documento'; RETURN; END IF;
        IF length(COALESCE(j ->> 'descripcion', '')) > 200 THEN notificacion := 'La descripción es demasiado larga'; RETURN; END IF;
        IF NULLIF(j ->> 'archivo', '') IS NULL THEN notificacion := 'Suba el documento'; RETURN; END IF;
        INSERT INTO bienes.documentos (id_inmueble, tipo, descripcion, archivo, tipo_archivo, estado, transaccion, id_creado_por)
        VALUES ((j ->> 'id_inmueble')::integer, (j ->> 'tipo')::integer, NULLIF(btrim(j ->> 'descripcion'), ''), j ->> 'archivo', j ->> 'tipo_archivo', v_sig, v_tr, workflow.f_ctx_usuario())
        RETURNING id_documento INTO datoadicional;
        correcto := true; codigoresultado := 200; notificacion := 'Documento guardado'; RETURN;
      END IF;
      UPDATE bienes.documentos SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_documento = d.id_documento;
      datoadicional := d.id_documento; correcto := true; codigoresultado := 200; notificacion := 'Documento quitado';
    END $procedure$;

    CREATE PROCEDURE bienes.p_gestion_activo(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      x bienes.activos%ROWTYPE;
      v_sig varchar;
      v_inmueble integer := NULLIF(j ->> 'id_inmueble', '')::integer;
      v_ambiente integer := NULLIF(j ->> 'id_ambiente', '')::integer;
      v_fecha date;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO x FROM bienes.activos WHERE id_activo = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(x.estado, 'INICIAL'), v_tr, 'ACTIVOS');
      IF v_sig IS NULL OR (x.id_activo IS NULL AND v_tr <> 'CREAR_ACTIVO') THEN ${DENEGADO} END IF;
      IF v_tr IN ('CREAR_ACTIVO', 'EDITAR_ACTIVO') THEN
        IF NOT ${enGrupo('TIPO_ACTIVO', "NULLIF(j ->> 'tipo', '')::integer")} THEN notificacion := 'Elija el tipo de activo'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'nombre', ''))) NOT BETWEEN 2 AND 160 THEN notificacion := 'Indique el nombre'; RETURN; END IF;
        IF length(COALESCE(j ->> 'descripcion', '')) > 1000 THEN notificacion := 'La descripción es demasiado larga'; RETURN; END IF;
        IF GREATEST(length(COALESCE(j ->> 'marca', '')), length(COALESCE(j ->> 'modelo', '')), length(COALESCE(j ->> 'serie', ''))) > 80 THEN notificacion := 'Marca, modelo y serie tienen hasta 80 caracteres'; RETURN; END IF;
        IF v_inmueble IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bienes.inmuebles WHERE id_inmueble = v_inmueble AND id_parroquia = v_p) THEN notificacion := 'Elija un inmueble de la parroquia'; RETURN; END IF;
        IF v_ambiente IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bienes.ambientes WHERE id_ambiente = v_ambiente AND id_inmueble = v_inmueble) THEN notificacion := 'El ambiente debe ser del inmueble elegido'; RETURN; END IF;
        BEGIN
          v_fecha := NULLIF(j ->> 'fecha_adquisicion', '')::date;
        EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha de adquisición'; RETURN;
        END;
        IF v_fecha > current_date THEN notificacion := 'La fecha de adquisición no puede ser futura'; RETURN; END IF;
        IF COALESCE(NULLIF(j ->> 'valor_estimado', ''), '0') !~ ${MONTO} THEN notificacion := 'Revise el valor estimado'; RETURN; END IF;
        ${opcional('ESTADO_CONSERVACION', 'conservacion', 'Elija el estado de conservación')}
        IF x.id_activo IS NULL THEN
          PERFORM pg_advisory_xact_lock(hashtext('activos'), v_p);
          INSERT INTO bienes.activos (id_parroquia, codigo, tipo, nombre, estado, transaccion, id_creado_por)
          VALUES (v_p, 'ACT-' || lpad((COALESCE((SELECT max(substr(codigo, 5)::integer) FROM bienes.activos WHERE id_parroquia = v_p AND codigo ~ '^ACT-[0-9]+$'), 0) + 1)::text, 5, '0'),
                  (j ->> 'tipo')::integer, btrim(j ->> 'nombre'), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING * INTO x;
        END IF;
        UPDATE bienes.activos SET tipo = (j ->> 'tipo')::integer, nombre = btrim(j ->> 'nombre'), descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), id_inmueble = v_inmueble, id_ambiente = v_ambiente,
               marca = NULLIF(btrim(j ->> 'marca'), ''), modelo = NULLIF(btrim(j ->> 'modelo'), ''), serie = NULLIF(btrim(j ->> 'serie'), ''), fecha_adquisicion = v_fecha,
               valor_estimado = NULLIF(j ->> 'valor_estimado', '')::numeric, conservacion = NULLIF(j ->> 'conservacion', '')::integer, transaccion = v_tr,
               id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_activo = x.id_activo;
        datoadicional := x.id_activo; correcto := true; codigoresultado := 200; notificacion := format('Activo %s guardado', x.codigo); RETURN;
      END IF;
      IF v_tr = 'DAR_BAJA_ACTIVO' AND length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo de la baja (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE bienes.activos SET estado = v_sig, transaccion = v_tr, motivo = CASE WHEN v_tr = 'DAR_BAJA_ACTIVO' THEN btrim(j ->> 'motivo') END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_activo = x.id_activo;
      datoadicional := x.id_activo; correcto := true; codigoresultado := 200; notificacion := CASE v_tr WHEN 'DAR_BAJA_ACTIVO' THEN 'Activo dado de baja' ELSE 'Activo reactivado' END;
    END $procedure$;

    CREATE PROCEDURE bienes.p_gestion_mejora(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      m bienes.mejoras%ROWTYPE;
      v_sig varchar;
      v_inmueble integer := NULLIF(j ->> 'id_inmueble', '')::integer;
      v_ambiente integer := NULLIF(j ->> 'id_ambiente', '')::integer;
      v_activo integer := NULLIF(j ->> 'id_activo', '')::integer;
      v_fecha date;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO m FROM bienes.mejoras WHERE id_mejora = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(m.estado, 'INICIAL'), v_tr, 'MEJORAS');
      IF v_sig IS NULL OR (m.id_mejora IS NULL AND v_tr <> 'CREAR_MEJORA') THEN ${DENEGADO} END IF;

      IF v_tr IN ('CREAR_MEJORA', 'EDITAR_MEJORA') THEN
        IF m.id_mejora IS NULL THEN
          IF v_activo IS NOT NULL THEN
            IF NOT EXISTS (SELECT 1 FROM bienes.activos WHERE id_activo = v_activo AND id_parroquia = v_p AND estado = 'ACTIVO') THEN notificacion := 'Elija un activo en uso'; RETURN; END IF;
            v_inmueble := NULL; v_ambiente := NULL;
          ELSE
            IF NOT EXISTS (SELECT 1 FROM bienes.inmuebles WHERE id_inmueble = v_inmueble AND id_parroquia = v_p AND estado = 'ACTIVO') THEN notificacion := 'Elija el inmueble o el activo'; RETURN; END IF;
            IF v_ambiente IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bienes.ambientes WHERE id_ambiente = v_ambiente AND id_inmueble = v_inmueble) THEN notificacion := 'El ambiente debe ser del inmueble elegido'; RETURN; END IF;
          END IF;
        END IF;
        IF length(btrim(COALESCE(j ->> 'titulo', ''))) NOT BETWEEN 3 AND 160 THEN notificacion := 'Indique qué hay que hacer'; RETURN; END IF;
        IF NOT ${enGrupo('TIPO_MEJORA', "NULLIF(j ->> 'tipo', '')::integer")} THEN notificacion := 'Elija el tipo de mejora'; RETURN; END IF;
        IF COALESCE(j ->> 'prioridad', '') NOT IN ('ALTA', 'MEDIA', 'BAJA') THEN notificacion := 'Elija la prioridad'; RETURN; END IF;
        IF length(COALESCE(j ->> 'descripcion', '')) > 1000 THEN notificacion := 'La descripción es demasiado larga'; RETURN; END IF;
        IF COALESCE(NULLIF(j ->> 'costo_estimado', ''), '0') !~ ${MONTO} THEN notificacion := 'Revise el costo estimado'; RETURN; END IF;
        BEGIN
          v_fecha := NULLIF(j ->> 'fecha_limite', '')::date;
        EXCEPTION WHEN OTHERS THEN notificacion := 'Revise la fecha límite'; RETURN;
        END;
        IF v_fecha IS DISTINCT FROM m.fecha_limite AND (v_fecha < current_date OR v_fecha > current_date + interval '3 years') THEN
          notificacion := 'La fecha límite debe estar entre hoy y 3 años adelante'; RETURN;
        END IF;
        IF m.id_mejora IS NULL THEN
          INSERT INTO bienes.mejoras (id_parroquia, id_inmueble, id_ambiente, id_activo, tipo, titulo, prioridad, con_cotizacion, estado, transaccion, id_creado_por)
          VALUES (v_p, v_inmueble, v_ambiente, v_activo, (j ->> 'tipo')::integer, btrim(j ->> 'titulo'), j ->> 'prioridad', bienes.f_con_cotizacion(), v_sig, v_tr, workflow.f_ctx_usuario())
          RETURNING * INTO m;
        END IF;
        -- Con una cotización aprobada, el costo es el de la cotización.
        UPDATE bienes.mejoras SET tipo = (j ->> 'tipo')::integer, titulo = btrim(j ->> 'titulo'), descripcion = NULLIF(btrim(j ->> 'descripcion'), ''), prioridad = j ->> 'prioridad',
               costo_estimado = CASE WHEN EXISTS (SELECT 1 FROM bienes.cotizaciones c WHERE c.id_mejora = m.id_mejora AND c.estado = 'APROBADA') THEN costo_estimado ELSE NULLIF(j ->> 'costo_estimado', '')::numeric END,
               fecha_limite = v_fecha, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_mejora = m.id_mejora;
        datoadicional := m.id_mejora; correcto := true; codigoresultado := 200; notificacion := 'Mejora guardada'; RETURN;
      END IF;

      IF v_tr = 'INICIAR_MEJORA' AND m.con_cotizacion AND m.estado <> 'APROBADA' THEN notificacion := 'Apruebe una cotización antes de empezar'; RETURN; END IF;
      IF v_tr = 'DESCARTAR_MEJORA' AND length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
      UPDATE bienes.mejoras SET estado = v_sig, transaccion = v_tr, motivo = CASE WHEN v_tr = 'DESCARTAR_MEJORA' THEN btrim(j ->> 'motivo') ELSE motivo END,
             id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_mejora = m.id_mejora;
      IF v_tr = 'DESCARTAR_MEJORA' THEN UPDATE bienes.cotizaciones SET estado = 'DESCARTADA', transaccion = v_tr WHERE id_mejora = m.id_mejora AND estado = 'REGISTRADA'; END IF;
      datoadicional := m.id_mejora; correcto := true; codigoresultado := 200;
      notificacion := CASE v_tr WHEN 'INICIAR_MEJORA' THEN 'Mejora en ejecución' WHEN 'CONCLUIR_MEJORA' THEN 'Mejora concluida' ELSE 'Mejora descartada' END;
    END $procedure$;

    CREATE PROCEDURE bienes.p_gestion_cotizacion(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      c bienes.cotizaciones%ROWTYPE;
      m bienes.mejoras%ROWTYPE;
      v_sig varchar;
    BEGIN
      SELECT x.* INTO c FROM bienes.cotizaciones x JOIN bienes.mejoras y ON y.id_mejora = x.id_mejora WHERE x.id_cotizacion = NULLIF(j ->> 'id', '')::integer AND y.id_parroquia = v_p FOR UPDATE OF x;
      SELECT * INTO m FROM bienes.mejoras WHERE id_mejora = COALESCE(c.id_mejora, NULLIF(j ->> 'id_mejora', '')::integer) AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, 'INICIAL'), v_tr, 'COTIZACIONES');
      IF v_p IS NULL OR v_sig IS NULL OR m.id_mejora IS NULL OR (c.id_cotizacion IS NULL AND v_tr <> 'REGISTRAR_COTIZACION') THEN ${DENEGADO} END IF;
      IF NOT m.con_cotizacion THEN notificacion := 'Esta mejora se lleva como lista simple, sin cotizaciones'; RETURN; END IF;

      IF v_tr = 'REGISTRAR_COTIZACION' THEN
        IF m.estado NOT IN ('IDENTIFICADA', 'COTIZADA') THEN notificacion := 'La mejora ya tiene una cotización aprobada'; RETURN; END IF;
        IF length(btrim(COALESCE(j ->> 'proveedor', ''))) NOT BETWEEN 2 AND 160 THEN notificacion := 'Indique el proveedor'; RETURN; END IF;
        IF COALESCE(j ->> 'monto', '') !~ ${MONTO} OR (j ->> 'monto')::numeric <= 0 THEN notificacion := 'Indique el monto cotizado'; RETURN; END IF;
        IF length(COALESCE(j ->> 'detalle', '')) > 1000 THEN notificacion := 'El detalle es demasiado largo'; RETURN; END IF;
        INSERT INTO bienes.cotizaciones (id_mejora, proveedor, monto, detalle, archivo, tipo_archivo, estado, transaccion, id_creado_por)
        VALUES (m.id_mejora, btrim(j ->> 'proveedor'), (j ->> 'monto')::numeric, NULLIF(btrim(j ->> 'detalle'), ''), NULLIF(j ->> 'archivo', ''), NULLIF(j ->> 'tipo_archivo', ''),
                v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING id_cotizacion INTO datoadicional;
        UPDATE bienes.mejoras SET estado = 'COTIZADA', transaccion = v_tr WHERE id_mejora = m.id_mejora AND estado = 'IDENTIFICADA';
        correcto := true; codigoresultado := 200; notificacion := 'Cotización agregada'; RETURN;
      END IF;

      IF v_tr = 'APROBAR_COTIZACION' THEN
        IF m.estado <> 'COTIZADA' THEN notificacion := 'La mejora no está para aprobar'; RETURN; END IF;
        UPDATE bienes.cotizaciones SET estado = 'APROBADA', transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cotizacion = c.id_cotizacion;
        UPDATE bienes.cotizaciones SET estado = 'DESCARTADA', transaccion = v_tr WHERE id_mejora = m.id_mejora AND estado = 'REGISTRADA';
        UPDATE bienes.mejoras SET estado = 'APROBADA', costo_estimado = c.monto, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_mejora = m.id_mejora;
        datoadicional := c.id_cotizacion; correcto := true; codigoresultado := 200; notificacion := format('Cotización de %s aprobada', c.proveedor); RETURN;
      END IF;

      UPDATE bienes.cotizaciones SET estado = v_sig, transaccion = v_tr, id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now() WHERE id_cotizacion = c.id_cotizacion;
      UPDATE bienes.mejoras SET estado = 'IDENTIFICADA', transaccion = v_tr WHERE id_mejora = m.id_mejora AND estado = 'COTIZADA'
         AND NOT EXISTS (SELECT 1 FROM bienes.cotizaciones WHERE id_mejora = m.id_mejora AND estado = 'REGISTRADA');
      datoadicional := c.id_cotizacion; correcto := true; codigoresultado := 200; notificacion := 'Cotización descartada';
    END $procedure$;

    CREATE PROCEDURE bienes.p_gestion_pago_mejora(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      p bienes.pagos_mejora%ROWTYPE;
      m bienes.mejoras%ROWTYPE;
      k contabilidad.cuentas%ROWTYPE;
      v_sig varchar;
      v_fecha date := NULLIF(j ->> 'fecha', '')::date;
      v_monto numeric := round(NULLIF(j ->> 'monto', '')::numeric, 2);
      v_medio integer := NULLIF(j ->> 'id_medio', '')::integer;
      v_ref text := NULLIF(btrim(j ->> 'referencia'), '');
      v_requiere boolean;
      v_abierto date;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO p FROM bienes.pagos_mejora WHERE id_pago = NULLIF(j ->> 'id', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(p.estado, 'INICIAL'), v_tr, 'PAGOS_MEJORA');
      IF v_sig IS NULL OR (p.id_pago IS NULL AND v_tr <> 'REGISTRAR_PAGO_MEJORA') THEN ${DENEGADO} END IF;

      IF v_tr = 'ANULAR_PAGO_MEJORA' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo (al menos 5 caracteres)'; RETURN; END IF;
        IF contabilidad.f_documento_reiniciado(v_p, 'MEJORA', p.id_pago) THEN notificacion := 'Este pago es anterior al reinicio de la contabilidad: ya no se puede anular'; RETURN; END IF;
        IF contabilidad.f_auto_cerrado(v_p, 'MEJORA', p.id_pago) THEN notificacion := 'El mes de este pago está cerrado: el párroco debe reabrirlo'; RETURN; END IF;
        UPDATE bienes.pagos_mejora SET estado = v_sig, transaccion = v_tr, motivo = left(btrim(j ->> 'motivo'), 300), id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
         WHERE id_pago = p.id_pago;
        PERFORM contabilidad.f_mov_anular('MEJORA', p.id_pago, 'Pago anulado: ' || btrim(j ->> 'motivo'));
        datoadicional := p.id_pago; correcto := true; codigoresultado := 200; notificacion := 'Pago anulado'; RETURN;
      END IF;

      SELECT * INTO m FROM bienes.mejoras WHERE id_mejora = NULLIF(j ->> 'id_mejora', '')::integer AND id_parroquia = v_p FOR UPDATE;
      IF m.id_mejora IS NULL OR NOT m.con_cotizacion OR m.estado NOT IN ('APROBADA', 'EN_EJECUCION', 'CONCLUIDA') THEN notificacion := 'Sólo se paga una mejora con cotización aprobada'; RETURN; END IF;
      IF v_monto IS NULL OR v_monto <= 0 THEN notificacion := 'Indique un monto mayor a 0'; RETURN; END IF;
      -- Mismas reglas que un gasto de la contabilidad.
      SELECT x.* INTO k FROM contabilidad.cuentas x JOIN contabilidad.f_cuentas_visibles() v ON v.id = x.id_cuenta WHERE x.id_cuenta = NULLIF(j ->> 'id_cuenta', '')::integer AND x.estado = 'ACTIVA';
      IF k.id_cuenta IS NULL THEN notificacion := 'Elija la caja o cuenta de donde sale'; RETURN; END IF;
      SELECT (atributos ->> 'requiere_referencia')::boolean INTO v_requiere FROM parametricas.f_clasificador('MEDIO_PAGO') WHERE id = v_medio;
      IF v_requiere IS NULL THEN notificacion := 'Elija el medio de pago'; RETURN; END IF;
      IF v_requiere AND v_ref IS NULL THEN notificacion := 'Indique el número de referencia o comprobante'; RETURN; END IF;
      v_abierto := GREATEST((SELECT abierto_desde FROM contabilidad.f_limites()), k.fecha_saldo);
      IF v_fecha IS NULL OR v_fecha > contabilidad.f_hoy() THEN notificacion := 'La fecha no puede ser futura'; RETURN; END IF;
      IF contabilidad.f_cerrado(v_p, v_fecha) OR v_fecha < v_abierto THEN notificacion := format('La fecha debe ser desde %s', to_char(v_abierto, 'DD/MM/YYYY')); RETURN; END IF;
      INSERT INTO bienes.pagos_mejora (id_mejora, id_parroquia, fecha, id_cuenta, id_medio, referencia, monto, estado, transaccion, id_creado_por)
      VALUES (m.id_mejora, v_p, v_fecha, k.id_cuenta, v_medio, left(v_ref, 80), v_monto, v_sig, v_tr, workflow.f_ctx_usuario()) RETURNING * INTO p;
      PERFORM contabilidad.f_mov_auto(v_p, 'MEJORA', p.id_pago, 'GASTO', 'MEJORAS_BIENES', k.id_cuenta, v_fecha, v_monto, v_medio, v_ref, 'Mejora: ' || m.titulo);
      datoadicional := p.id_pago; correcto := true; codigoresultado := 200;
      notificacion := format('Pago registrado. Pagado: Bs %s de Bs %s', to_char(bienes.f_pagado(m.id_mejora), 'FM999G999G990D00'), to_char(COALESCE(m.costo_estimado, 0), 'FM999G999G990D00'));
    END $procedure$;

    -- ---------------------------------------------------------------- flujo y menús
    ${flujo()}
    UPDATE empresa.portal_modulos SET estado = 'DISPONIBLE' WHERE codigo = 'INMUEBLES';
    UPDATE workflow.wf_menus SET nombre = 'Cobros' WHERE nro_menu = 46;
    INSERT INTO workflow.wf_menus (nro_menu, modulo, nro_menu_padre, nombre, ruta, icono, orden, modulo_comercial) VALUES
      (70, 'BIENES', NULL, 'Gestión', NULL, 'home_work', 28, NULL),
      (71, 'BIENES', 70, 'Inmuebles', '/bienes/inmuebles', 'apartment', 1, 'INMUEBLES'),
      (72, 'BIENES', 70, 'Activos fijos', '/bienes/activos', 'inventory_2', 2, 'INMUEBLES'),
      (73, 'BIENES', 70, 'Mejoras y mantenimiento', '/bienes/mejoras', 'construction', 3, 'INMUEBLES');
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('BIENES_CONSULTA', 70), ('BIENES_CONSULTA', 71), ('BIENES_CONSULTA', 72), ('BIENES_CONSULTA', 73);
  `);
  PARCHES.forEach(([firma, pares]) => pgm.sql(parche(firma, pares)));
};

export const down = (pgm) => {
  [...PARCHES].reverse().forEach(([firma, pares]) => pgm.sql(parche(firma, inverso(pares))));
  const tablas = Object.keys(TABLAS).map(q).join(', ');
  const grupos = Object.keys(CLASIFICADORES).map(q).join(', ');
  pgm.sql(`
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu BETWEEN 70 AND 73;
    DELETE FROM workflow.wf_menus WHERE nro_menu BETWEEN 70 AND 73;
    UPDATE workflow.wf_menus SET nombre = 'Caja y cobros' WHERE nro_menu = 46;
    UPDATE empresa.portal_modulos SET estado = 'PLANIFICADO' WHERE codigo = 'INMUEBLES';
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transiciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_transacciones WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_estados WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_tablas WHERE tabla IN (${tablas});
    DELETE FROM workflow.wf_perfiles_roles_parroquia WHERE rol LIKE 'BIENES_%';
    DELETE FROM workflow.wf_perfiles_roles WHERE rol LIKE 'BIENES_%';
    DELETE FROM workflow.wf_roles WHERE rol LIKE 'BIENES_%';
    DELETE FROM workflow.wf_modulos WHERE modulo = 'BIENES';
    DROP TRIGGER tg_templo_inmueble ON parroquia.templos;
    DROP SCHEMA bienes CASCADE;
    DELETE FROM contabilidad.movimientos WHERE origen = 'MEJORA';
    ALTER TABLE contabilidad.movimientos DROP CONSTRAINT movimientos_origen_check,
      ADD CONSTRAINT movimientos_origen_check CHECK (origen IN ('MANUAL', 'COBRO', 'COLECTA', 'PAGO_CLERO', 'AJUSTE', 'ARQUEO', 'ENTREGA_ARQ'));
    DELETE FROM contabilidad.categorias WHERE id_parroquia IS NULL AND codigo = 'MEJORAS_BIENES';
    DELETE FROM parroquia.parroquia_parametros WHERE clave = 'BIENES_MEJORAS_CON_COTIZACION';
    DELETE FROM parametricas.par_configuracion WHERE clave = 'BIENES_MEJORAS_CON_COTIZACION';
    DELETE FROM parametricas.par_clasificador WHERE id_padre IN (SELECT id_clasificador FROM parametricas.par_clasificador WHERE codigo IN (${grupos}) AND id_padre IS NULL);
    DELETE FROM parametricas.par_clasificador WHERE codigo IN (${grupos}) AND id_padre IS NULL;
  `);
};
