// Herramienta de la instalación local. Corre con el rol dueño de la base y la clave maestra (servicio "herramientas"
// del docker-compose local).
//   node scripts/instalacion-local.mjs codigo              Muestra el código de esta instalación (lo crea si falta).
//   node scripts/instalacion-local.mjs preparar <archivo>  Carga la licencia y, la primera vez, crea las parroquias y al
//                                                          titular con una contraseña temporal que se muestra una vez.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import bcrypt from 'bcrypt';
import pg from 'pg';
import { nuevoCodigoInstalacion, verificarLicencia } from '../src/utils/licencia.js';

const [accion, archivo] = process.argv.slice(2);
const c = new pg.Client();
await c.connect();
const uno = async (sql, v = []) => (await c.query(sql, v)).rows[0];
const codigo = (await uno('SELECT empresa.f_iniciar_instalacion_local($1) AS c', [nuevoCodigoInstalacion()])).c;

try {
  if (accion === 'codigo') {
    console.log(`Código de instalación: ${codigo}\nEnvíelo a Párroco Control para recibir la licencia.`);
  } else if (accion === 'preparar' && archivo) {
    const lic = verificarLicencia(readFileSync(archivo, 'utf8'));
    const x = lic.contenido;
    if (x.codigo_instalacion !== codigo) throw new Error(`La licencia es de la instalación ${x.codigo_instalacion}; el código de ésta es ${codigo}`);
    await c.query('BEGIN');
    await c.query('SELECT empresa.f_guardar_licencia_local($1)', [lic.texto]);
    const existe = await uno('SELECT id_usuario FROM workflow.wf_usuario WHERE lower(correo) = lower($1)', [x.titular.correo]);
    let clave = null;
    if (!existe) {
      if (!process.env.PC_CLAVE_MAESTRA) throw new Error('Falta PC_CLAVE_MAESTRA para crear las claves de las parroquias');
      // Un usuario de instalación, de un solo uso, da de alta las parroquias con el procedimiento de siempre.
      const { id_usuario: instalador } = await uno(`INSERT INTO workflow.wf_usuario (correo, password_hash, nombres, apellidos)
        VALUES ($1, 'x', 'Instalación', 'Local') RETURNING id_usuario`, [`instalador.${Date.now()}@local.invalid`]);
      await c.query(`INSERT INTO workflow.wf_perfiles_usuario (id_usuario, perfil) VALUES ($1, 'SUPERADMIN')`, [instalador]);
      clave = randomBytes(9).toString('base64url');
      const hash = await bcrypt.hash(clave, 12);
      await c.query(`SELECT workflow.f_establecer_contexto($1, NULL), set_config('pc.clave_maestra', $2, true)`, [instalador, process.env.PC_CLAVE_MAESTRA]);
      for (const p of x.parroquias) {
        const r = await uno('CALL parroquia.p_gestion_parroquia($1)', [JSON.stringify({
          transaccion: 'CREAR_PARROQUIA', nombre: p.nombre, correo: x.titular.correo, nombres: x.titular.nombres, apellidos: x.titular.apellidos, password_hash: hash,
          id_circunscripcion: p.id_circunscripcion, id_territorio: p.id_territorio, direccion: p.direccion, telefono: p.telefono,
        })]);
        if (!r.correcto) throw new Error(`No se pudo crear ${p.nombre}: ${r.notificacion}`);
        if (p.tipo && p.tipo !== 'PARROQUIA') await c.query('UPDATE parroquia.parroquias SET tipo = $2 WHERE id_parroquia = $1', [r.datoadicional, p.tipo]);
      }
      // La vigencia la controla la licencia: la suscripción local no vence por su cuenta.
      await c.query(`UPDATE empresa.suscripciones SET fecha_fin_gratis = DATE '2099-12-31', cantidad_parroquias = $2, cantidad_usuarios = $3, cantidad_templos = $4,
          modulos = (SELECT COALESCE(array_agg(id_portal_modulo), '{}') FROM empresa.portal_modulos WHERE codigo = ANY ($5::text[]))
        WHERE id_titular = (SELECT id_usuario FROM workflow.wf_usuario WHERE lower(correo) = lower($1))`,
      [x.titular.correo, x.parroquias.length, x.plan.cantidad_usuarios, x.plan.cantidad_templos, x.plan.modulos]);
      await c.query('UPDATE workflow.wf_usuario SET debe_cambiar_password = true WHERE lower(correo) = lower($1)', [x.titular.correo]);
      await c.query(`DELETE FROM workflow.wf_perfiles_usuario WHERE id_usuario = $1`, [instalador]);
      await c.query(`UPDATE workflow.wf_usuario SET estado_wf = 'INACTIVO', password_hash = NULL WHERE id_usuario = $1`, [instalador]);
    }
    await c.query('COMMIT');
    console.log(`Licencia cargada: vigente hasta el ${x.vigente_hasta.split('-').reverse().join('/')}.`);
    if (clave) {
      console.log(`\nParroquias creadas: ${x.parroquias.map((p) => p.nombre).join(', ')}.`);
      console.log(`Ingrese con ${x.titular.correo} y la contraseña temporal: ${clave}`);
      console.log('Se pide cambiarla al ingresar. Esta contraseña no se vuelve a mostrar.');
    }
  } else {
    console.log('Uso: instalacion-local.mjs codigo | preparar <archivo.licencia>');
    process.exitCode = 1;
  }
} catch (e) {
  await c.query('ROLLBACK').catch(() => {});
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await c.end();
}
