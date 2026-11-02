// Fase 4 (3/3 de datos): certificados, plantillas y arancel.
//
// Un sacramento registrado admite muchas emisiones: cada una es una fila de certificados, que es el
// historial de cuántas veces se pidió. Secretaría genera (BORRADOR), puede editar y da por concluido.
//
// El párroco elige el formato. Con el formulario del Arzobispado se registra el Nº impreso y sólo se
// imprimen los datos en su lugar. Con el formato propio el sistema numera al concluir, con un código
// único en todo el sistema: PAR-00012-BAU-2026-000123.
//
// Las plantillas posicionan campos en milímetros sobre la hoja. id_parroquia NULL es la plantilla base,
// armada con los formularios reales; al guardar, la parroquia obtiene su propia copia.
export const shorthands = undefined;

const DEFINER = `SECURITY DEFINER SET search_path = pg_catalog, sacramentos, comun, parroquia, workflow, parametricas, extensiones`;
const SALIDA = `IN p_json text, INOUT correcto boolean DEFAULT false, INOUT notificacion text DEFAULT '',
  INOUT codigoresultado integer DEFAULT -100, INOUT datoadicional integer DEFAULT -1)`;
const PGP = `cipher-algo=aes256, s2k-mode=1`;

// Posiciones medidas en las fotos: px de la foto llevados a mm de la hoja, 1,5 mm sobre la línea impresa.
// Se comprobaron superponiendo el PDF a la foto del formulario; falta calibrarlas en papel real.
const medir = (anchoFoto, anchoMm, filas) => filas.map(([campo, x, y, ancho = 90, extra = {}]) => ({
  campo, x: Math.round((x * anchoMm) / anchoFoto), y: Math.round(((y * anchoMm) / anchoFoto - 1.5) * 2) / 2, ancho, tam: 11, negrita: false, ...extra,
}));

const ARZOBISPADO = {
  BAUTISMO: [216, 279, medir(971, 216, [
    ['parroquia', 385, 228, 110], ['firmante', 320, 262, 125], ['libro', 790, 297, 20], ['folio', 180, 330, 25], ['partida', 385, 330, 22],
    ['apellido_paterno', 140, 377, 50], ['apellido_materno', 385, 377, 50], ['nombres', 690, 377, 45],
    ['lugar_fecha_celebracion', 385, 437, 110], ['lugar_fecha_nacimiento', 385, 472, 110], ['padre', 170, 542, 160], ['madre', 180, 577, 160],
    ['padrino', 190, 612, 155], ['madrina', 200, 648, 155], ['oficialia', 365, 688, 32], ['libro_civil', 590, 688, 25], ['partida_civil', 795, 688, 22],
    ['firmante', 415, 723, 105], ['notas', 280, 757, 135], ['ciudad', 85, 993, 25], ['dia', 208, 993, 12], ['mes', 300, 993, 45], ['anio_digito', 585, 993, 6],
  ])],
  MATRIMONIO: [216, 279, medir(1043, 216, [
    ['parroquia', 410, 230, 110], ['firmante', 330, 265, 125], ['libro', 805, 300, 25], ['folio', 175, 335, 20], ['partida', 345, 335, 18],
    ['lugar_fecha_celebracion', 430, 370, 105], ['nombre_completo', 90, 415, 175], ['bautizado_esposo', 405, 473, 110], ['padre_esposo', 155, 508, 160], ['madre_esposo', 160, 541, 160],
    ['nombre_segundo', 90, 593, 175], ['bautizado_esposa', 415, 653, 108], ['padre_esposa', 150, 688, 160], ['madre_esposa', 160, 723, 160],
    ['padrino', 170, 761, 160], ['madrina', 180, 796, 160], ['lugar_fecha_civil', 455, 833, 100], ['oficialia', 365, 871, 35], ['libro_civil', 615, 871, 25], ['partida_civil', 850, 871, 22],
    ['firmante', 430, 908, 105], ['notas', 285, 948, 135],
  ])],
  CONFIRMACION: [216, 163, medir(1000, 216, [
    ['libro', 330, 222, 35], ['perteneciente_a', 795, 222, 35], ['folio', 575, 260, 22], ['partida', 715, 260, 20], ['nombre_completo', 75, 330, 190],
    ['padre', 160, 370, 85], ['madre', 615, 370, 75], ['celebrante', 245, 407, 65], ['dia_celebracion', 585, 407, 12], ['mes_celebracion', 665, 407, 40], ['anio_celebracion', 895, 407, 14],
    ['padrino', 350, 444, 130], ['firmante', 515, 482, 95], ['dia', 520, 565, 10], ['mes', 615, 565, 45], ['anio_digito', 905, 565, 6],
  ])],
  PRIMERA_COMUNION: [216, 131, medir(1471, 216, [
    ['nombre_completo', 150, 380, 180], ['fecha_celebracion', 610, 435, 110], ['bautizado_parroquia', 470, 510, 70], ['bautizado_fecha', 1075, 510, 45],
    ['padre', 215, 585, 68], ['madre', 820, 585, 80], ['padrino', 230, 660, 68], ['madrina', 850, 660, 78], ['dia', 590, 770, 12], ['mes', 700, 770, 35], ['anio_digito', 1000, 770, 8],
  ])],
};

const TITULOS = { BAUTISMO: 'CERTIFICADO DE BAUTISMO', MATRIMONIO: 'CERTIFICADO DE MATRIMONIO', CONFIRMACION: 'CERTIFICADO DE CONFIRMACIÓN', PRIMERA_COMUNION: 'CERTIFICADO DE PRIMERA COMUNIÓN' };
const LINEAS = {
  BAUTISMO: [['Nombre', 'nombre_completo'], ['Lugar y fecha de bautismo', 'lugar_fecha_celebracion'], ['Lugar y fecha de nacimiento', 'lugar_fecha_nacimiento'], ['Padre', 'padre'], ['Madre', 'madre'], ['Padrino', 'padrino'], ['Madrina', 'madrina'], ['Oficialía de Registro Civil', 'oficialia'], ['Libro civil', 'libro_civil'], ['Partida civil', 'partida_civil'], ['Notas marginales', 'notas']],
  MATRIMONIO: [['Esposo', 'nombre_completo'], ['Bautizado en', 'bautizado_esposo'], ['Padre', 'padre_esposo'], ['Madre', 'madre_esposo'], ['Esposa', 'nombre_segundo'], ['Bautizada en', 'bautizado_esposa'], ['Padre', 'padre_esposa'], ['Madre', 'madre_esposa'], ['Lugar y fecha', 'lugar_fecha_celebracion'], ['Padrino', 'padrino'], ['Madrina', 'madrina'], ['Matrimonio civil', 'lugar_fecha_civil'], ['Oficialía', 'oficialia'], ['Notas marginales', 'notas']],
  CONFIRMACION: [['Nombre', 'nombre_completo'], ['Padre', 'padre'], ['Madre', 'madre'], ['Confirmado por', 'celebrante'], ['Fecha', 'fecha_celebracion'], ['Padrino', 'padrino'], ['Madrina', 'madrina'], ['Notas marginales', 'notas']],
  PRIMERA_COMUNION: [['Nombre', 'nombre_completo'], ['Fecha', 'fecha_celebracion'], ['Bautizado en', 'bautizado_parroquia'], ['Fecha de bautismo', 'bautizado_fecha'], ['Padre', 'padre'], ['Madre', 'madre'], ['Padrino', 'padrino'], ['Madrina', 'madrina'], ['Notas marginales', 'notas']],
};

const texto = (t, x, y, ancho, extra = {}) => ({ campo: 'TEXTO', texto: t, x, y, ancho, tam: 11, negrita: false, ...extra });

const propia = (tipo, titulo = TITULOS[tipo]) => {
  const c = [
    texto(titulo, 20, 22, 176, { tam: 16, negrita: true, alinear: 'centro' }),
    { campo: 'parroquia', x: 20, y: 31, ancho: 176, tam: 13, negrita: true, alinear: 'centro' },
    { campo: 'numero', x: 130, y: 41, ancho: 66, tam: 10, negrita: true, alinear: 'derecha' },
    texto('El suscrito certifica que en el Libro', 20, 52, 66), { campo: 'libro', x: 86, y: 52, ancho: 16, tam: 11, negrita: true },
    texto('página', 104, 52, 14), { campo: 'folio', x: 118, y: 52, ancho: 16, tam: 11, negrita: true },
    texto('partida', 136, 52, 14), { campo: 'partida', x: 150, y: 52, ancho: 16, tam: 11, negrita: true },
    texto('se halla inscrito lo siguiente:', 20, 59, 120),
  ];
  let y = 70;
  for (const [etiqueta, campo] of LINEAS[tipo]) {
    c.push(texto(`${etiqueta}:`, 20, y, 56), { campo, x: 76, y, ancho: 120, tam: 11, negrita: true });
    y += 8.5;
  }
  c.push({ campo: 'lugar_fecha_emision', x: 20, y: y + 8, ancho: 176, tam: 11, negrita: false, alinear: 'centro' });
  c.push({ campo: 'firmante', x: 20, y: y + 32, ancho: 176, tam: 11, negrita: true, alinear: 'centro' });
  return [216, 279, c];
};

const q = (v) => `'${String(v).replace(/'/g, "''")}'`;

export const up = (pgm) => {
  pgm.sql(String.raw`
    INSERT INTO parametricas.par_configuracion (clave, valor, descripcion, tipo, ambito) VALUES
      ('CERTIFICADO_USA_FORMULARIO', 'true', 'Usa los formularios impresos del Arzobispado para los certificados', 'BOOLEANO', 'PARROQUIA'),
      ('CERTIFICADO_DIAS_ATRAS', '30', 'Días hacia atrás permitidos en la fecha de emisión', 'ENTERO', 'PARROQUIA');

    UPDATE parametricas.par_clasificador h SET atributos = h.atributos || jsonb_build_object('sigla', v.s)
      FROM (VALUES ('BAUTISMO', 'BAU'), ('PRIMERA_COMUNION', 'COM'), ('CONFIRMACION', 'CON'), ('MATRIMONIO', 'MAT')) v(c, s), parametricas.par_clasificador g
     WHERE g.codigo = 'TIPO_SACRAMENTO' AND h.id_padre = g.id_clasificador AND h.codigo = v.c;

    CREATE TABLE sacramentos.plantillas (
      id_plantilla integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      formato varchar(20) NOT NULL CHECK (formato IN ('ARZOBISPADO', 'PROPIO', 'EMERGENCIA')),
      ancho_mm numeric(6, 1) NOT NULL,
      alto_mm numeric(6, 1) NOT NULL,
      desfase_x numeric(5, 1) NOT NULL DEFAULT 0,
      desfase_y numeric(5, 1) NOT NULL DEFAULT 0,
      imagen varchar(120),
      imprimir_imagen boolean NOT NULL DEFAULT false,
      campos jsonb NOT NULL,
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX ux_plantilla ON sacramentos.plantillas (COALESCE(id_parroquia, 0), tipo, formato);
    ALTER TABLE sacramentos.plantillas ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON sacramentos.plantillas FOR SELECT USING (id_parroquia IS NULL OR id_parroquia = workflow.f_ctx_parroquia());

    CREATE TABLE sacramentos.certificado_config (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      tiene_arancel boolean NOT NULL DEFAULT false,
      monto numeric(10, 2),
      permite_portal boolean NOT NULL DEFAULT false,
      PRIMARY KEY (id_parroquia, tipo)
    );
    ALTER TABLE sacramentos.certificado_config ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON sacramentos.certificado_config FOR SELECT USING (id_parroquia = workflow.f_ctx_parroquia());

    CREATE TABLE sacramentos.certificados (
      id_certificado integer GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      id_sacramento integer NOT NULL REFERENCES sacramentos.sacramentos (id_sacramento),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      formato varchar(20) NOT NULL,
      numero varchar(40),
      version_clave integer NOT NULL,
      datos_cif bytea NOT NULL,
      solicitante_cif bytea,
      fecha_emision date NOT NULL,
      firmante varchar(200),
      monto numeric(10, 2),
      pagado boolean NOT NULL DEFAULT false,
      exonerado boolean NOT NULL DEFAULT false,
      motivo_anulacion varchar(300),
      estado varchar(20) NOT NULL,
      transaccion varchar(50),
      id_creado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_creado timestamptz NOT NULL DEFAULT now(),
      id_modificado_por integer REFERENCES workflow.wf_usuario (id_usuario),
      fecha_modificado timestamptz
    );
    -- Un Nº no se repite ni estando anulado: ese formulario impreso ya se usó.
    CREATE UNIQUE INDEX ux_certificado_numero ON sacramentos.certificados (numero);
    CREATE INDEX ix_certificados_sacramento ON sacramentos.certificados (id_sacramento);
    CREATE INDEX ix_certificados_version ON sacramentos.certificados (id_parroquia, version_clave);
    ALTER TABLE sacramentos.certificados ENABLE ROW LEVEL SECURITY;
    CREATE POLICY p_lectura ON sacramentos.certificados FOR SELECT USING (id_parroquia = workflow.f_ctx_parroquia());

    CREATE TRIGGER tg_auditar_alta AFTER INSERT ON sacramentos.certificados FOR EACH ROW EXECUTE FUNCTION workflow.f_auditar('id_certificado');
    CREATE TRIGGER tg_auditar_cambio AFTER UPDATE ON sacramentos.certificados
      FOR EACH ROW WHEN (NEW.fecha_modificado IS DISTINCT FROM OLD.fecha_modificado) EXECUTE FUNCTION workflow.f_auditar('id_certificado');

    CREATE TABLE sacramentos.certificado_correlativos (
      id_parroquia integer NOT NULL REFERENCES parroquia.parroquias (id_parroquia),
      tipo integer NOT NULL REFERENCES parametricas.par_clasificador (id_clasificador),
      gestion integer NOT NULL,
      ultimo integer NOT NULL DEFAULT 0,
      PRIMARY KEY (id_parroquia, tipo, gestion)
    );
    REVOKE ALL ON sacramentos.certificado_correlativos FROM pc_app;

    INSERT INTO workflow.wf_roles (rol, modulo, descripcion) VALUES
      ('CERTIFICADOS_EMISION', 'SACRAMENTOS', 'Genera y concluye certificados'),
      ('CERTIFICADOS_CONSULTA', 'SACRAMENTOS', 'Consulta el historial de certificados'),
      ('PLANTILLAS_GESTION', 'SACRAMENTOS', 'Diseña las plantillas de certificados'),
      ('CERTIFICADOS_CONFIG', 'SACRAMENTOS', 'Configura aranceles de certificados');
    INSERT INTO workflow.wf_perfiles_roles (perfil, rol) VALUES
      ('SECRETARIA', 'CERTIFICADOS_EMISION'), ('SECRETARIA', 'CERTIFICADOS_CONSULTA'), ('SECRETARIA', 'PLANTILLAS_GESTION'),
      ('PARROCO', 'CERTIFICADOS_CONSULTA'), ('PARROCO', 'PLANTILLAS_GESTION'), ('PARROCO', 'CERTIFICADOS_CONFIG'),
      ('ADMINISTRADOR', 'CERTIFICADOS_CONSULTA'), ('VICARIO', 'CERTIFICADOS_CONSULTA'), ('DIACONO', 'CERTIFICADOS_CONSULTA');

    INSERT INTO workflow.wf_tablas (tabla, modulo, esquema, nombre_tabla, descripcion) VALUES
      ('CERTIFICADOS', 'SACRAMENTOS', 'sacramentos', 'certificados', 'Certificados emitidos'),
      ('PLANTILLAS', 'SACRAMENTOS', 'sacramentos', 'plantillas', 'Plantillas de certificados'),
      ('CONFIG_CERTIFICADOS', 'SACRAMENTOS', 'sacramentos', 'certificado_config', 'Configuración de certificados');
    INSERT INTO workflow.wf_estados (tabla, estado, descripcion, tono, orden) VALUES
      ('CERTIFICADOS', 'INICIAL', 'Inicio del registro', 'neutro', 0),
      ('CERTIFICADOS', 'BORRADOR', 'Borrador', 'alerta', 1),
      ('CERTIFICADOS', 'CONCLUIDO', 'Concluido', 'exito', 2),
      ('CERTIFICADOS', 'ANULADO', 'Anulado', 'peligro', 3),
      ('PLANTILLAS', 'ACTIVO', 'Vigente', 'exito', 1),
      ('CONFIG_CERTIFICADOS', 'ACTIVO', 'Vigente', 'exito', 1);
    INSERT INTO workflow.wf_transacciones (tabla, transaccion, descripcion, icono, orden, solo_titular) VALUES
      ('CERTIFICADOS', 'GENERAR_CERTIFICADO', 'Generar certificado', 'description', 1, false),
      ('CERTIFICADOS', 'EDITAR_CERTIFICADO', 'Guardar cambios', 'edit', 2, false),
      ('CERTIFICADOS', 'CONCLUIR_CERTIFICADO', 'Dar por concluido', 'task_alt', 3, false),
      ('CERTIFICADOS', 'ANULAR_CERTIFICADO', 'Anular', 'block', 4, false),
      ('PLANTILLAS', 'EDITAR_PLANTILLA', 'Guardar plantilla', 'save', 1, false),
      ('CONFIG_CERTIFICADOS', 'EDITAR_CONFIG_CERTIFICADO', 'Editar', 'edit', 1, true);
    INSERT INTO workflow.wf_transiciones (tabla, estado_inicial, transaccion, estado_final) VALUES
      ('CERTIFICADOS', 'INICIAL', 'GENERAR_CERTIFICADO', 'BORRADOR'),
      ('CERTIFICADOS', 'BORRADOR', 'EDITAR_CERTIFICADO', 'BORRADOR'),
      ('CERTIFICADOS', 'BORRADOR', 'CONCLUIR_CERTIFICADO', 'CONCLUIDO'),
      ('CERTIFICADOS', 'BORRADOR', 'ANULAR_CERTIFICADO', 'ANULADO'),
      ('CERTIFICADOS', 'CONCLUIDO', 'ANULAR_CERTIFICADO', 'ANULADO'),
      ('PLANTILLAS', 'ACTIVO', 'EDITAR_PLANTILLA', 'ACTIVO'),
      ('CONFIG_CERTIFICADOS', 'ACTIVO', 'EDITAR_CONFIG_CERTIFICADO', 'ACTIVO');
    INSERT INTO workflow.wf_roles_transacciones (rol, tabla, transaccion) VALUES
      ('CERTIFICADOS_EMISION', 'CERTIFICADOS', 'GENERAR_CERTIFICADO'), ('CERTIFICADOS_EMISION', 'CERTIFICADOS', 'EDITAR_CERTIFICADO'),
      ('CERTIFICADOS_EMISION', 'CERTIFICADOS', 'CONCLUIR_CERTIFICADO'), ('CERTIFICADOS_EMISION', 'CERTIFICADOS', 'ANULAR_CERTIFICADO'),
      ('PLANTILLAS_GESTION', 'PLANTILLAS', 'EDITAR_PLANTILLA'), ('CERTIFICADOS_CONFIG', 'CONFIG_CERTIFICADOS', 'EDITAR_CONFIG_CERTIFICADO');

    INSERT INTO workflow.wf_menus (nro_menu, modulo, nombre, ruta, icono, orden) VALUES
      (34, 'SACRAMENTOS', 'Certificados', '/certificados', 'verified', 11),
      (35, 'SACRAMENTOS', 'Plantillas', '/certificados/plantillas', 'design_services', 12);
    INSERT INTO workflow.wf_roles_menu (rol, nro_menu) VALUES ('CERTIFICADOS_CONSULTA', 34), ('PLANTILLAS_GESTION', 35);

    CREATE FUNCTION sacramentos.f_contar_borradores() RETURNS integer
    LANGUAGE sql STABLE AS $$ SELECT count(*)::integer FROM sacramentos.certificados WHERE estado = 'BORRADOR' $$;
    INSERT INTO workflow.wf_accesos_directos (modulo, titulo, descripcion, ruta, icono, funcion_contador, etiqueta_contador, orden)
    VALUES ('SACRAMENTOS', 'Certificados', 'Certificados emitidos y borradores', '/certificados', 'verified', 'sacramentos.f_contar_borradores', 'en borrador', 3);
    INSERT INTO workflow.wf_roles_accesos (rol, id_acceso)
    SELECT 'CERTIFICADOS_CONSULTA', id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/certificados';

    -- ---------------------------------------------------------------- datos que se imprimen
    CREATE FUNCTION sacramentos.f_fecha_larga(p date) RETURNS text
    LANGUAGE sql IMMUTABLE AS $$
      SELECT extract(day FROM p)::integer || ' de ' ||
             (ARRAY['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month FROM p)::integer]
             || ' de ' || extract(year FROM p)::integer
    $$;

    CREATE FUNCTION sacramentos.f_datos_certificado(p_id_sacramento integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE ${DEFINER} AS $$
    DECLARE
      s sacramentos.sacramentos%ROWTYPE;
      p comun.personas%ROWTYPE;
      p2 comun.personas%ROWTYPE;
      d jsonb;
      r record;
      v_clero text;
      v_cel text;
    BEGIN
      SELECT * INTO s FROM sacramentos.sacramentos WHERE id_sacramento = p_id_sacramento AND id_parroquia = workflow.f_ctx_parroquia();
      IF NOT FOUND THEN RETURN NULL; END IF;
      SELECT * INTO p FROM comun.personas WHERE id_persona = s.id_persona;
      SELECT * INTO p2 FROM comun.personas WHERE id_persona = s.id_persona_2;
      SELECT nombres || ' ' || apellidos INTO v_clero FROM parroquia.clero WHERE id_clero = s.id_clero;
      v_cel := COALESCE(v_clero, s.celebrante_texto, '');
      d := s.datos || jsonb_build_object(
        'nombres', parroquia.f_descifrar(p.nombres_cif, p.version_clave, p.id_parroquia),
        'apellido_paterno', parroquia.f_descifrar(p.primer_apellido_cif, p.version_clave, p.id_parroquia),
        'apellido_materno', parroquia.f_descifrar(p.segundo_apellido_cif, p.version_clave, p.id_parroquia),
        'nombre_completo', comun.f_nombre(p),
        'nombre_segundo', CASE WHEN p2.id_persona IS NOT NULL THEN comun.f_nombre(p2) END,
        'libro', (SELECT numero FROM sacramentos.libros WHERE id_libro = s.id_libro),
        'folio', s.folio, 'partida', s.partida, 'celebrante', v_cel,
        'fecha_celebracion', CASE WHEN s.fecha_celebracion IS NOT NULL THEN sacramentos.f_fecha_larga(s.fecha_celebracion) END,
        'dia_celebracion', extract(day FROM s.fecha_celebracion)::text,
        'mes_celebracion', (ARRAY['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'])[extract(month FROM s.fecha_celebracion)::integer],
        'anio_celebracion', extract(year FROM s.fecha_celebracion)::text,
        'lugar_fecha_celebracion', concat_ws(', ', s.lugar, CASE WHEN s.fecha_celebracion IS NOT NULL THEN sacramentos.f_fecha_larga(s.fecha_celebracion) END),
        'lugar_fecha_nacimiento', concat_ws(', ', s.datos ->> 'lugar_nacimiento',
          CASE WHEN p.precision_nacimiento = 'ANIO' THEN extract(year FROM p.fecha_nacimiento)::text
               WHEN p.fecha_nacimiento IS NOT NULL THEN sacramentos.f_fecha_larga(p.fecha_nacimiento) END),
        'lugar_fecha_civil', concat_ws(', ', s.datos ->> 'lugar_civil', CASE WHEN s.datos ? 'fecha_civil' THEN sacramentos.f_fecha_larga((s.datos ->> 'fecha_civil')::date) END),
        'notas', parroquia.f_descifrar(s.notas_cif, s.version_clave, s.id_parroquia));
      IF s.datos ? 'bautizado_fecha' THEN
        d := d || jsonb_build_object('bautizado_fecha', sacramentos.f_fecha_larga((s.datos ->> 'bautizado_fecha')::date));
      END IF;
      FOR r IN SELECT lower(c.codigo) AS clave, string_agg(parroquia.f_descifrar(x.nombre_cif, s.version_clave, s.id_parroquia), ', ') AS nombres
                 FROM sacramentos.participantes x JOIN parametricas.par_clasificador c ON c.id_clasificador = x.rol
                WHERE x.id_sacramento = s.id_sacramento GROUP BY c.codigo LOOP
        d := d || jsonb_build_object(r.clave, r.nombres);
      END LOOP;
      RETURN jsonb_strip_nulls(d);
    END $$;

    CREATE FUNCTION sacramentos.f_campos_certificado(p_tipo integer)
    RETURNS TABLE (clave text, etiqueta text)
    LANGUAGE sql STABLE AS $$
      WITH a AS (SELECT atributos FROM parametricas.f_clasificador('TIPO_SACRAMENTO') WHERE id = p_tipo)
      SELECT v.c, v.e FROM (VALUES
        ('numero', 'Número'), ('parroquia', 'Parroquia'), ('firmante', 'Firmante'), ('libro', 'Libro'), ('folio', 'Folio o página'), ('partida', 'Partida'),
        ('nombre_completo', 'Nombre completo'), ('nombre_segundo', 'Segunda persona'), ('apellido_paterno', 'Apellido paterno'), ('apellido_materno', 'Apellido materno'), ('nombres', 'Nombres'),
        ('fecha_celebracion', 'Fecha de celebración'), ('dia_celebracion', 'Día de celebración'), ('mes_celebracion', 'Mes de celebración'), ('anio_celebracion', 'Año de celebración'),
        ('lugar_fecha_celebracion', 'Lugar y fecha de celebración'), ('lugar_fecha_nacimiento', 'Lugar y fecha de nacimiento'), ('lugar_fecha_civil', 'Lugar y fecha del matrimonio civil'), ('celebrante', 'Celebrante'), ('notas', 'Notas marginales'),
        ('ciudad', 'Ciudad de emisión'), ('dia', 'Día de emisión'), ('mes', 'Mes de emisión'), ('anio', 'Año de emisión'), ('anio_digito', 'Último dígito del año'), ('lugar_fecha_emision', 'Lugar y fecha de emisión')) v(c, e)
      UNION ALL
      SELECT lower(c.codigo), c.nombre FROM parametricas.f_clasificador('ROL_PARTICIPANTE') c, a WHERE (a.atributos -> 'roles') ? c.codigo
      UNION ALL
      SELECT x ->> 'clave', x ->> 'etiqueta' FROM a, jsonb_array_elements(COALESCE(a.atributos -> 'campos', '[]'::jsonb)) x
    $$;

    -- La plantilla de la parroquia, o la base del sistema si aún no tiene una propia.
    CREATE FUNCTION sacramentos.f_plantilla(p_tipo integer, p_formato varchar) RETURNS jsonb
    LANGUAGE sql STABLE AS $$
      SELECT to_jsonb(p) || jsonb_build_object('propia', p.id_parroquia IS NOT NULL) FROM sacramentos.plantillas p
       WHERE p.tipo = p_tipo AND p.formato = p_formato ORDER BY p.id_parroquia NULLS LAST LIMIT 1
    $$;

    CREATE FUNCTION sacramentos.f_tipos_certificado()
    RETURNS TABLE (id integer, nombre varchar, sigla text, tiene_arancel boolean, monto numeric, permite_portal boolean, acciones jsonb)
    LANGUAGE sql STABLE AS $$
      SELECT c.id, c.nombre, c.atributos ->> 'sigla', COALESCE(g.tiene_arancel, false), g.monto, COALESCE(g.permite_portal, false),
             (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CONFIG_CERTIFICADOS', 'ACTIVO') a)
        FROM parametricas.f_clasificador('TIPO_SACRAMENTO') c
        LEFT JOIN sacramentos.certificado_config g ON g.tipo = c.id AND g.id_parroquia = workflow.f_ctx_parroquia()
       WHERE c.atributos ? 'sigla' ORDER BY c.orden
    $$;

    CREATE FUNCTION sacramentos.f_formato_parroquia() RETURNS varchar
    LANGUAGE sql STABLE AS $$ SELECT CASE WHEN parroquia.f_parametro('CERTIFICADO_USA_FORMULARIO') = 'true' THEN 'ARZOBISPADO' ELSE 'PROPIO' END $$;

    CREATE FUNCTION sacramentos.f_listar_certificados(p_id_sacramento integer DEFAULT NULL, p_estado varchar DEFAULT NULL)
    RETURNS TABLE (id_certificado integer, id_sacramento integer, tipo_nombre varchar, persona text, formato varchar, numero varchar, fecha_emision date,
                   solicitante text, monto numeric, pagado boolean, exonerado boolean, estado varchar, estado_descripcion varchar, estado_tono varchar)
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT c.id_certificado, c.id_sacramento, t.nombre, comun.f_nombre(p), c.formato, c.numero, c.fecha_emision,
             parroquia.f_descifrar(c.solicitante_cif, c.version_clave, c.id_parroquia), c.monto, c.pagado, c.exonerado, c.estado, e.descripcion, e.tono
        FROM sacramentos.certificados c
        JOIN sacramentos.sacramentos s ON s.id_sacramento = c.id_sacramento
        JOIN comun.personas p ON p.id_persona = s.id_persona
        JOIN parametricas.par_clasificador t ON t.id_clasificador = c.tipo
        JOIN workflow.wf_estados e ON e.tabla = 'CERTIFICADOS' AND e.estado = c.estado
       WHERE c.id_parroquia = workflow.f_ctx_parroquia()
         AND (p_id_sacramento IS NULL OR c.id_sacramento = p_id_sacramento)
         AND (p_estado IS NULL OR c.estado = p_estado)
       ORDER BY c.id_certificado DESC
       LIMIT 200
    $$;

    CREATE FUNCTION sacramentos.f_detalle_certificado(p_id integer) RETURNS jsonb
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT jsonb_build_object('id_certificado', c.id_certificado, 'id_sacramento', c.id_sacramento, 'tipo', c.tipo, 'formato', c.formato, 'numero', c.numero,
        'fecha_emision', c.fecha_emision, 'firmante', c.firmante, 'monto', c.monto, 'pagado', c.pagado, 'exonerado', c.exonerado, 'motivo_anulacion', c.motivo_anulacion,
        'estado', c.estado, 'estado_descripcion', e.descripcion, 'estado_tono', e.tono,
        'solicitante', parroquia.f_descifrar(c.solicitante_cif, c.version_clave, c.id_parroquia),
        'datos', parroquia.f_descifrar(c.datos_cif, c.version_clave, c.id_parroquia)::jsonb,
        'parroquia', pa.nombre, 'ciudad', t.nombre,
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CERTIFICADOS', c.estado) a))
        FROM sacramentos.certificados c
        JOIN parroquia.parroquias pa ON pa.id_parroquia = c.id_parroquia
        JOIN parametricas.par_territorial t ON t.id_parametro = pa.id_territorio
        JOIN workflow.wf_estados e ON e.tabla = 'CERTIFICADOS' AND e.estado = c.estado
       WHERE c.id_certificado = p_id AND c.id_parroquia = workflow.f_ctx_parroquia()
    $$;

    CREATE FUNCTION sacramentos.f_parametros_certificado() RETURNS jsonb
    LANGUAGE sql STABLE AS $$
      SELECT jsonb_build_object('hoy', current_date, 'fecha_minima', current_date - parroquia.f_parametro('CERTIFICADO_DIAS_ATRAS')::integer, 'formato', sacramentos.f_formato_parroquia(),
        'acciones', (SELECT COALESCE(jsonb_agg(to_jsonb(a)), '[]'::jsonb) FROM workflow.f_acciones_disponibles('CERTIFICADOS', 'INICIAL') a))
    $$;

    -- ---------------------------------------------------------------- gestión
    CREATE PROCEDURE sacramentos.p_gestion_certificado(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_tr varchar := j ->> 'transaccion';
      v_p integer := workflow.f_ctx_parroquia();
      v_usuario integer := workflow.f_ctx_usuario();
      c sacramentos.certificados%ROWTYPE;
      s sacramentos.sacramentos%ROWTYPE;
      v_sig varchar;
      v_fecha date := NULLIF(j ->> 'fecha_emision', '')::date;
      v_dias integer := parroquia.f_parametro('CERTIFICADO_DIAS_ATRAS')::integer;
      v_formato varchar;
      v_cfg sacramentos.certificado_config%ROWTYPE;
      v_datos jsonb;
      v_version integer;
      v_clave text;
      v_num text := NULLIF(btrim(j ->> 'numero'), '');
      v_ultimo integer;
      v_sigla text;
      v_codigo varchar;
    BEGIN
      IF v_p IS NULL THEN notificacion := 'Seleccione una parroquia'; RETURN; END IF;
      SELECT * INTO c FROM sacramentos.certificados WHERE id_certificado = NULLIF(j ->> 'id_certificado', '')::integer AND id_parroquia = v_p FOR UPDATE;
      v_sig := workflow.f_obtener_siguiente_estado(COALESCE(c.estado, workflow.f_estado_alta('CERTIFICADOS', v_tr)), v_tr, 'CERTIFICADOS');
      IF v_sig IS NULL OR (c.id_certificado IS NULL AND v_tr <> 'GENERAR_CERTIFICADO') THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;

      IF v_tr = 'ANULAR_CERTIFICADO' THEN
        IF length(btrim(COALESCE(j ->> 'motivo', ''))) < 5 THEN notificacion := 'Indique el motivo de la anulación'; RETURN; END IF;
        UPDATE sacramentos.certificados SET estado = v_sig, transaccion = v_tr, motivo_anulacion = btrim(j ->> 'motivo'), id_modificado_por = v_usuario, fecha_modificado = now()
         WHERE id_certificado = c.id_certificado;
        datoadicional := c.id_certificado; correcto := true; codigoresultado := 200; notificacion := 'Certificado anulado'; RETURN;
      END IF;

      IF v_tr = 'CONCLUIR_CERTIFICADO' THEN
        IF c.fecha_emision < current_date - v_dias OR c.fecha_emision > current_date THEN notificacion := format('La fecha de emisión debe estar entre los últimos %s días y hoy', v_dias); RETURN; END IF;
        IF c.formato = 'ARZOBISPADO' THEN
          IF c.numero IS NULL THEN notificacion := 'Indique el Nº impreso en el formulario'; RETURN; END IF;
        ELSE
          SELECT h.atributos ->> 'sigla' INTO v_sigla FROM parametricas.par_clasificador h WHERE h.id_clasificador = c.tipo;
          SELECT codigo INTO v_codigo FROM parroquia.parroquias WHERE id_parroquia = v_p;
          INSERT INTO sacramentos.certificado_correlativos (id_parroquia, tipo, gestion, ultimo) VALUES (v_p, c.tipo, extract(year FROM c.fecha_emision)::integer, 1)
          ON CONFLICT (id_parroquia, tipo, gestion) DO UPDATE SET ultimo = certificado_correlativos.ultimo + 1 RETURNING ultimo INTO v_ultimo;
          c.numero := format('%s-%s-%s-%s', v_codigo, v_sigla, extract(year FROM c.fecha_emision)::integer, lpad(v_ultimo::text, 6, '0'));
        END IF;
        UPDATE sacramentos.certificados SET numero = c.numero, estado = v_sig, transaccion = v_tr, id_modificado_por = v_usuario, fecha_modificado = now()
         WHERE id_certificado = c.id_certificado;
        datoadicional := c.id_certificado; correcto := true; codigoresultado := 200; notificacion := 'Certificado concluido'; RETURN;
      END IF;

      IF v_fecha IS NULL OR v_fecha < current_date - v_dias OR v_fecha > current_date THEN
        notificacion := format('La fecha de emisión debe estar entre los últimos %s días y hoy', v_dias); RETURN;
      END IF;
      IF v_num IS NOT NULL AND v_num !~ '^[0-9]{3,12}$' THEN notificacion := 'El Nº del formulario debe tener sólo dígitos'; RETURN; END IF;
      IF v_num IS NOT NULL AND EXISTS (SELECT 1 FROM sacramentos.certificados x WHERE x.numero = v_num AND x.id_certificado IS DISTINCT FROM c.id_certificado) THEN
        notificacion := 'Ese Nº de formulario ya fue utilizado'; RETURN;
      END IF;

      IF v_tr = 'GENERAR_CERTIFICADO' THEN
        SELECT * INTO s FROM sacramentos.sacramentos WHERE id_sacramento = NULLIF(j ->> 'id_sacramento', '')::integer AND id_parroquia = v_p;
        IF NOT FOUND OR s.estado = 'ANULADO' OR (s.estado <> 'REGISTRADO' AND NOT s.emergencia) THEN
          notificacion := 'Sólo se certifica un sacramento registrado, o uno de emergencia'; RETURN;
        END IF;
        v_formato := CASE WHEN s.estado <> 'REGISTRADO' THEN 'EMERGENCIA' ELSE sacramentos.f_formato_parroquia() END;
        IF sacramentos.f_plantilla(s.tipo, v_formato) IS NULL THEN notificacion := 'Este sacramento no tiene plantilla de certificado'; RETURN; END IF;
        IF v_formato <> 'ARZOBISPADO' THEN v_num := NULL; END IF;
        SELECT * INTO v_cfg FROM sacramentos.certificado_config WHERE id_parroquia = v_p AND tipo = s.tipo;
        v_datos := sacramentos.f_datos_certificado(s.id_sacramento) || COALESCE(j -> 'datos', '{}'::jsonb);
      ELSE
        SELECT * INTO s FROM sacramentos.sacramentos WHERE id_sacramento = c.id_sacramento;
        v_formato := c.formato;
        IF v_formato <> 'ARZOBISPADO' THEN v_num := NULL; END IF;
        v_datos := parroquia.f_descifrar(c.datos_cif, c.version_clave, v_p)::jsonb || COALESCE(j -> 'datos', '{}'::jsonb);
      END IF;

      v_version := parroquia.f_version_escritura(v_p);
      v_clave := parroquia.f_clave_interna(v_p, v_version);

      IF v_tr = 'GENERAR_CERTIFICADO' THEN
        INSERT INTO sacramentos.certificados (id_parroquia, id_sacramento, tipo, formato, numero, version_clave, datos_cif, solicitante_cif, fecha_emision, firmante, monto, pagado, exonerado, estado, transaccion, id_creado_por)
        VALUES (v_p, s.id_sacramento, s.tipo, v_formato, v_num, v_version, extensiones.pgp_sym_encrypt(v_datos::text, v_clave, '${PGP}'),
                extensiones.pgp_sym_encrypt(NULLIF(btrim(j ->> 'solicitante'), ''), v_clave, '${PGP}'), v_fecha, NULLIF(btrim(j ->> 'firmante'), ''),
                COALESCE(NULLIF(j ->> 'monto', '')::numeric, CASE WHEN v_cfg.tipo IS NOT NULL THEN CASE WHEN v_cfg.tiene_arancel THEN v_cfg.monto END
                  ELSE parroquia.f_arancel((SELECT h.atributos ->> 'concepto_certificado' FROM parametricas.par_clasificador h WHERE h.id_clasificador = s.tipo)) END),
                COALESCE((j ->> 'pagado')::boolean, false), COALESCE((j ->> 'exonerado')::boolean, false), v_sig, v_tr, v_usuario)
        RETURNING id_certificado INTO datoadicional;
        notificacion := 'Certificado generado';
      ELSE
        UPDATE sacramentos.certificados SET numero = v_num, version_clave = v_version, datos_cif = extensiones.pgp_sym_encrypt(v_datos::text, v_clave, '${PGP}'),
               solicitante_cif = extensiones.pgp_sym_encrypt(NULLIF(btrim(j ->> 'solicitante'), ''), v_clave, '${PGP}'), fecha_emision = v_fecha, firmante = NULLIF(btrim(j ->> 'firmante'), ''),
               monto = NULLIF(j ->> 'monto', '')::numeric, pagado = COALESCE((j ->> 'pagado')::boolean, false), exonerado = COALESCE((j ->> 'exonerado')::boolean, false),
               transaccion = v_tr, id_modificado_por = v_usuario, fecha_modificado = now()
         WHERE id_certificado = c.id_certificado;
        datoadicional := c.id_certificado; notificacion := 'Certificado actualizado';
      END IF;
      correcto := true; codigoresultado := 200;
    END $procedure$;

    CREATE PROCEDURE sacramentos.p_gestion_plantilla(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_p integer := workflow.f_ctx_parroquia();
      v_ancho numeric := NULLIF(j ->> 'ancho_mm', '')::numeric;
      v_alto numeric := NULLIF(j ->> 'alto_mm', '')::numeric;
      v_img text := NULLIF(j ->> 'imagen', '');
    BEGIN
      IF v_p IS NULL OR workflow.f_obtener_siguiente_estado('ACTIVO', j ->> 'transaccion', 'PLANTILLAS') IS NULL THEN
        notificacion := 'Operación denegada, no tiene permiso para realizar esta acción'; RETURN;
      END IF;
      IF COALESCE(j ->> 'formato', '') NOT IN ('ARZOBISPADO', 'PROPIO', 'EMERGENCIA') OR NOT EXISTS (SELECT 1 FROM sacramentos.f_tipos_certificado() t WHERE t.id = NULLIF(j ->> 'tipo', '')::integer) THEN
        notificacion := 'Elija el sacramento y el formato'; RETURN;
      END IF;
      IF v_ancho NOT BETWEEN 80 AND 400 OR v_alto NOT BETWEEN 80 AND 400 THEN notificacion := 'El tamaño de la hoja debe estar entre 80 y 400 mm'; RETURN; END IF;
      IF jsonb_typeof(j -> 'campos') <> 'array' OR jsonb_array_length(j -> 'campos') > 100 THEN notificacion := 'La plantilla no es válida'; RETURN; END IF;
      IF v_img IS NOT NULL AND v_img !~ '^[0-9a-f-]{36}\.(png|jpg)$' THEN notificacion := 'La imagen no es válida'; RETURN; END IF;
      INSERT INTO sacramentos.plantillas (id_parroquia, tipo, formato, ancho_mm, alto_mm, desfase_x, desfase_y, imagen, imprimir_imagen, campos, id_modificado_por)
      VALUES (v_p, (j ->> 'tipo')::integer, j ->> 'formato', v_ancho, v_alto, COALESCE(NULLIF(j ->> 'desfase_x', '')::numeric, 0), COALESCE(NULLIF(j ->> 'desfase_y', '')::numeric, 0),
              v_img, COALESCE((j ->> 'imprimir_imagen')::boolean, false), j -> 'campos', workflow.f_ctx_usuario())
      ON CONFLICT (COALESCE(id_parroquia, 0), tipo, formato) DO UPDATE SET ancho_mm = EXCLUDED.ancho_mm, alto_mm = EXCLUDED.alto_mm, desfase_x = EXCLUDED.desfase_x, desfase_y = EXCLUDED.desfase_y,
        imagen = EXCLUDED.imagen, imprimir_imagen = EXCLUDED.imprimir_imagen, campos = EXCLUDED.campos, id_modificado_por = EXCLUDED.id_modificado_por, fecha_modificado = now()
      RETURNING id_plantilla INTO datoadicional;
      correcto := true; codigoresultado := 200; notificacion := 'Plantilla guardada';
    END $procedure$;

    CREATE PROCEDURE sacramentos.p_gestion_config_certificado(${SALIDA}
    LANGUAGE plpgsql ${DEFINER} AS $procedure$
    DECLARE
      j jsonb := p_json::jsonb;
      v_arancel boolean := COALESCE((j ->> 'tiene_arancel')::boolean, false);
      v_monto numeric := NULLIF(j ->> 'monto', '')::numeric;
    BEGIN
      IF workflow.f_ctx_parroquia() IS NULL OR workflow.f_obtener_siguiente_estado('ACTIVO', j ->> 'transaccion', 'CONFIG_CERTIFICADOS') IS NULL THEN
        notificacion := 'Sólo el párroco puede cambiar esta configuración'; RETURN;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM sacramentos.f_tipos_certificado() t WHERE t.id = NULLIF(j ->> 'tipo', '')::integer) THEN notificacion := 'Elija el certificado'; RETURN; END IF;
      IF v_arancel AND COALESCE(v_monto, 0) <= 0 THEN notificacion := 'Indique el monto del arancel'; RETURN; END IF;
      INSERT INTO sacramentos.certificado_config (id_parroquia, tipo, tiene_arancel, monto, permite_portal)
      VALUES (workflow.f_ctx_parroquia(), (j ->> 'tipo')::integer, v_arancel, CASE WHEN v_arancel THEN v_monto END, COALESCE((j ->> 'permite_portal')::boolean, false))
      ON CONFLICT (id_parroquia, tipo) DO UPDATE SET tiene_arancel = EXCLUDED.tiene_arancel, monto = EXCLUDED.monto, permite_portal = EXCLUDED.permite_portal;
      correcto := true; codigoresultado := 200; notificacion := 'Configuración guardada';
    END $procedure$;

    -- ---------------------------------------------------------------- rotación de la clave
    CREATE FUNCTION sacramentos.f_certificados_pendientes(p_id_parroquia integer, p_version_origen integer) RETURNS bigint
    LANGUAGE sql STABLE ${DEFINER} AS $$
      SELECT count(*) FROM sacramentos.certificados WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen
    $$;

    CREATE FUNCTION sacramentos.f_certificados_recifrar(p_id_parroquia integer, p_version_origen integer, p_version_destino integer, p_limite integer) RETURNS integer
    LANGUAGE plpgsql ${DEFINER} AS $$
    DECLARE
      v_n integer;
    BEGIN
      WITH lote AS (SELECT id_certificado FROM sacramentos.certificados WHERE id_parroquia = p_id_parroquia AND version_clave = p_version_origen LIMIT p_limite FOR UPDATE)
      UPDATE sacramentos.certificados c SET version_clave = p_version_destino,
             datos_cif = parroquia.f_recifrar_valor(p_id_parroquia, c.datos_cif, p_version_origen, p_version_destino),
             solicitante_cif = parroquia.f_recifrar_valor(p_id_parroquia, c.solicitante_cif, p_version_origen, p_version_destino)
        FROM lote WHERE c.id_certificado = lote.id_certificado;
      GET DIAGNOSTICS v_n = ROW_COUNT;
      RETURN v_n;
    END $$;

    INSERT INTO parroquia.registro_cifrado (recurso, descripcion, funcion_pendientes, funcion_recifrar, orden)
    VALUES ('CERTIFICADOS', 'Certificados emitidos', 'sacramentos.f_certificados_pendientes', 'sacramentos.f_certificados_recifrar', 3);

    REVOKE ALL ON FUNCTION sacramentos.f_certificados_recifrar(integer, integer, integer, integer) FROM PUBLIC, pc_app;
  `);

  const base = (tipo, formato, [ancho, alto, campos]) => pgm.sql(`
    INSERT INTO sacramentos.plantillas (tipo, formato, ancho_mm, alto_mm, campos)
    SELECT h.id_clasificador, ${q(formato)}, ${ancho}, ${alto}, ${q(JSON.stringify(campos))}::jsonb
      FROM parametricas.par_clasificador h JOIN parametricas.par_clasificador g ON g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO'
     WHERE h.codigo = ${q(tipo)};`);
  for (const [tipo, datos] of Object.entries(ARZOBISPADO)) base(tipo, 'ARZOBISPADO', datos);
  for (const tipo of Object.keys(TITULOS)) base(tipo, 'PROPIO', propia(tipo));
  base('BAUTISMO', 'EMERGENCIA', propia('BAUTISMO', 'CERTIFICADO PROVISIONAL DE BAUTISMO DE EMERGENCIA'));
};

export const down = (pgm) => {
  pgm.sql(`
    DELETE FROM parroquia.registro_cifrado WHERE recurso = 'CERTIFICADOS';
    DELETE FROM workflow.wf_roles_accesos WHERE id_acceso IN (SELECT id_acceso FROM workflow.wf_accesos_directos WHERE ruta = '/certificados');
    DELETE FROM workflow.wf_accesos_directos WHERE ruta = '/certificados';
    DELETE FROM workflow.wf_roles_menu WHERE nro_menu IN (34, 35);
    DELETE FROM workflow.wf_menus WHERE nro_menu IN (34, 35);
    DELETE FROM workflow.wf_roles_transacciones WHERE tabla IN ('CERTIFICADOS', 'PLANTILLAS', 'CONFIG_CERTIFICADOS');
    DELETE FROM workflow.wf_transiciones WHERE tabla IN ('CERTIFICADOS', 'PLANTILLAS', 'CONFIG_CERTIFICADOS');
    DELETE FROM workflow.wf_transacciones WHERE tabla IN ('CERTIFICADOS', 'PLANTILLAS', 'CONFIG_CERTIFICADOS');
    DELETE FROM workflow.wf_estados WHERE tabla IN ('CERTIFICADOS', 'PLANTILLAS', 'CONFIG_CERTIFICADOS');
    DELETE FROM workflow.wf_tablas WHERE tabla IN ('CERTIFICADOS', 'PLANTILLAS', 'CONFIG_CERTIFICADOS');
    DELETE FROM workflow.wf_perfiles_roles WHERE rol IN ('CERTIFICADOS_EMISION', 'CERTIFICADOS_CONSULTA', 'PLANTILLAS_GESTION', 'CERTIFICADOS_CONFIG');
    DELETE FROM workflow.wf_roles WHERE rol IN ('CERTIFICADOS_EMISION', 'CERTIFICADOS_CONSULTA', 'PLANTILLAS_GESTION', 'CERTIFICADOS_CONFIG');
    DROP PROCEDURE sacramentos.p_gestion_config_certificado(text, boolean, text, integer, integer);
    DROP PROCEDURE sacramentos.p_gestion_plantilla(text, boolean, text, integer, integer);
    DROP PROCEDURE sacramentos.p_gestion_certificado(text, boolean, text, integer, integer);
    DROP TABLE sacramentos.certificado_correlativos, sacramentos.certificados, sacramentos.certificado_config, sacramentos.plantillas CASCADE;
    DROP FUNCTION sacramentos.f_certificados_recifrar(integer, integer, integer, integer), sacramentos.f_certificados_pendientes(integer, integer), sacramentos.f_parametros_certificado(), sacramentos.f_detalle_certificado(integer), sacramentos.f_listar_certificados(integer, varchar), sacramentos.f_plantilla(integer, varchar),
      sacramentos.f_contar_borradores(), sacramentos.f_datos_certificado(integer), sacramentos.f_fecha_larga(date), sacramentos.f_campos_certificado(integer),
      sacramentos.f_tipos_certificado(), sacramentos.f_formato_parroquia();
    UPDATE parametricas.par_clasificador h SET atributos = h.atributos - 'sigla'
      FROM parametricas.par_clasificador g WHERE g.id_clasificador = h.id_padre AND g.codigo = 'TIPO_SACRAMENTO';
    DELETE FROM parroquia.parroquia_parametros WHERE clave IN ('CERTIFICADO_USA_FORMULARIO', 'CERTIFICADO_DIAS_ATRAS');
    DELETE FROM parametricas.par_configuracion WHERE clave IN ('CERTIFICADO_USA_FORMULARIO', 'CERTIFICADO_DIAS_ATRAS');
  `);
};
