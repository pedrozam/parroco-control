// Logotipo y recibos (2026-12-02):
// - La parroquia sube su logotipo en Parámetros > Datos de la parroquia; sale en los recibos, comprobantes, certificados,
//   la lista de intenciones de una misa y el afiche de la página pública. Se guarda en parroquia.parroquias.logo (la
//   columna existía sin uso) como nombre de archivo en datos/archivos/parroquias/<id>/.
// - Los recibos dicen «Presentado a» con el nombre de quien pidió el servicio (cuando se registró) y llevan un QR a la
//   página pública de la parroquia.
export const shorthands = undefined;

const MIG = '1840600000000';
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

const DATOS = 'parroquia.f_datos_parroquia()';
const COBRO = 'cobros.f_comprobante(integer)';
const MOVIMIENTO = 'contabilidad.f_comprobante(integer)';
const FUNCIONES = [DATOS, COBRO, MOVIMIENTO];

export const up = (pgm) => {
  pgm.sql(`
    INSERT INTO empresa.respaldo_definiciones (migracion, firma, definicion)
    SELECT ${q(MIG)}, f, pg_get_functiondef(f::regprocedure) FROM unnest(ARRAY[${FUNCIONES.map(q).join(', ')}]) f;

    -- Lo que todo documento impreso de una parroquia necesita: su logotipo y la dirección de su página pública.
    -- Son datos públicos; la empresa también los usa para el afiche.
    CREATE FUNCTION parroquia.f_impresion(p_parroquia integer) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, parroquia, web AS $$
      SELECT jsonb_build_object('id_parroquia', p.id_parroquia, 'nombre', p.nombre, 'logo', p.logo,
                                'slug', (SELECT w.slug FROM web.paginas w WHERE w.id_parroquia = p.id_parroquia AND w.estado = 'ACTIVA'))
        FROM parroquia.parroquias p WHERE p.id_parroquia = p_parroquia
    $$;

    -- Cambia o quita (p_archivo NULL) el logotipo de la parroquia del contexto. Devuelve el archivo anterior para borrarlo.
    CREATE FUNCTION parroquia.f_logo_guardar(p_archivo varchar) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, parroquia, workflow AS $$
    DECLARE
      p parroquia.parroquias%ROWTYPE;
    BEGIN
      SELECT * INTO p FROM parroquia.parroquias WHERE id_parroquia = workflow.f_ctx_parroquia() FOR UPDATE;
      IF p.id_parroquia IS NULL OR workflow.f_obtener_siguiente_estado(p.estado, 'EDITAR_PARROQUIA', 'PARROQUIAS') IS NULL THEN
        RETURN jsonb_build_object('error', 'Operación denegada, no tiene permiso para realizar esta acción');
      END IF;
      IF p_archivo IS NOT NULL AND p_archivo !~ '^[0-9a-f-]{36}[.](png|jpg)$' THEN RETURN jsonb_build_object('error', 'Archivo no válido'); END IF;
      UPDATE parroquia.parroquias SET logo = p_archivo, transaccion = 'EDITAR_PARROQUIA', id_modificado_por = workflow.f_ctx_usuario(), fecha_modificado = now()
       WHERE id_parroquia = p.id_parroquia;
      RETURN jsonb_build_object('anterior', p.logo, 'id_parroquia', p.id_parroquia);
    END $$;

    ${parche(DATOS, [[`'id_circunscripcion', p.id_circunscripcion,`, `'id_circunscripcion', p.id_circunscripcion, 'logo', p.logo IS NOT NULL,`]])}

    -- Quién pidió el servicio de un cobro, si se registró: el solicitante de la intención o del certificado, o la persona del
    -- servicio. En los sacramentos la partida no guarda solicitante, así que no se pone.
    CREATE FUNCTION cobros.f_presentado_a(p_origen text, p_id integer) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, cobros, misas, sacramentos, comun, parroquia, workflow AS $$
    DECLARE
      v_p integer := workflow.f_ctx_parroquia();
      v text;
    BEGIN
      IF p_origen = 'INTENCION' THEN
        SELECT COALESCE(NULLIF(btrim(parroquia.f_descifrar(i.solicitante_cif, i.version_clave, i.id_parroquia)), ''), (SELECT comun.f_nombre(pe) FROM comun.personas pe WHERE pe.id_persona = i.id_solicitante))
          INTO v FROM misas.intenciones i WHERE i.id_intencion = p_id AND i.id_parroquia = v_p;
      ELSIF p_origen = 'CERTIFICADO' THEN
        SELECT parroquia.f_descifrar(c.solicitante_cif, c.version_clave, c.id_parroquia) INTO v FROM sacramentos.certificados c WHERE c.id_certificado = p_id AND c.id_parroquia = v_p;
      ELSIF p_origen = 'SERVICIO' THEN
        SELECT comun.f_nombre(pe) INTO v FROM cobros.servicios s JOIN comun.personas pe ON pe.id_persona = s.id_persona WHERE s.id_servicio = p_id AND s.id_parroquia = v_p;
      END IF;
      RETURN NULLIF(btrim(v), '');
    END $$;

    ${parche(COBRO, [[`'parroquia', p.nombre, 'direccion', p.direccion, 'estado', x.estado)`,
      `'parroquia', p.nombre, 'direccion', p.direccion, 'estado', x.estado, 'id_parroquia', p.id_parroquia,
        'presentado_a', cobros.f_presentado_a(x.origen, x.id_origen), 'publicidad', true)`]])}

    -- Los comprobantes de ingreso se entregan a quien da el dinero: llevan el QR. Los de gasto y transferencia son internos.
    ${parche(MOVIMIENTO, [[`'etiqueta_cajero', CASE m.tipo WHEN 'INGRESO' THEN 'Recibió' ELSE 'Registró' END)`,
      `'id_parroquia', p.id_parroquia, 'publicidad', m.tipo = 'INGRESO')`]])}
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DO $volver$
    DECLARE r record;
    BEGIN
      FOR r IN SELECT definicion FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)} LOOP EXECUTE r.definicion; END LOOP;
    END $volver$;
    DELETE FROM empresa.respaldo_definiciones WHERE migracion = ${q(MIG)};
    DROP FUNCTION cobros.f_presentado_a(text, integer);
    DROP FUNCTION parroquia.f_logo_guardar(varchar);
    DROP FUNCTION parroquia.f_impresion(integer);
    UPDATE parroquia.parroquias SET logo = NULL WHERE logo IS NOT NULL;
  `);
};
