// Estado de la licencia de una instalación local. Sólo se usa con MODO_LOCAL=true.
import { pool } from '../db/pool.js';
import { licencia as config } from '../config/licencia.js';
import { evaluarLicencia, nuevoCodigoInstalacion, verificarLicencia } from './licencia.js';

let cache = null;
let cacheHasta = 0;

export const iniciarInstalacion = async () => (await pool.query('SELECT empresa.f_iniciar_instalacion_local($1) AS c', [nuevoCodigoInstalacion()])).rows[0].c;

// { local, codigo, vigente, motivo, vigente_hasta, titular, parroquias }. Se recalcula cada minuto.
export const estadoLicencia = async ({ fresco = false } = {}) => {
  if (!config.modoLocal) return { local: false, vigente: true };
  if (!fresco && cache && Date.now() < cacheHasta) return cache;
  const { rows } = await pool.query('SELECT empresa.f_instalacion_local() AS d');
  const d = rows[0].d ?? { codigo: await iniciarInstalacion() };
  let estado = { local: true, codigo: d.codigo, vigente: false, motivo: 'Esta instalación todavía no tiene licencia' };
  if (d.licencia) {
    try {
      const lic = verificarLicencia(d.licencia);
      const ahora = new Date();
      const hoy = ahora.toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' });
      const r = evaluarLicencia(lic, { codigo: d.codigo, hoy, ultimaHora: d.ultima_hora, ahora });
      estado = { ...estado, ...r, vigente_hasta: lic.contenido.vigente_hasta, titular: lic.contenido.titular, parroquias: lic.contenido.parroquias.map((p) => p.nombre) };
      // Recuerda la hora más reciente vista: un reloj atrasado a propósito se nota.
      if (r.vigente) await pool.query('SELECT empresa.f_marcar_hora_local($1)', [ahora]);
    } catch (e) {
      estado.motivo = e.message;
    }
  }
  cache = estado;
  cacheHasta = Date.now() + 60 * 1000;
  return estado;
};

// Guarda una licencia después de verificar su firma y que sea de esta instalación.
export const cargarLicencia = async (texto) => {
  const lic = verificarLicencia(texto);
  const { codigo } = await estadoLicencia({ fresco: true });
  if (lic.contenido.codigo_instalacion !== codigo) throw new Error(`La licencia es de otra instalación (${lic.contenido.codigo_instalacion}); el código de ésta es ${codigo}`);
  await pool.query('SELECT empresa.f_guardar_licencia_local($1)', [lic.texto]);
  cache = null;
  return { lic, estado: await estadoLicencia({ fresco: true }) };
};

// Pide al servidor central una licencia con el tiempo pagado de la suscripción.
export const renovarPorInternet = async () => {
  const { rows } = await pool.query('SELECT empresa.f_instalacion_local() AS d');
  if (!rows[0].d?.licencia) throw new Error('Primero cargue la licencia que le entregó la empresa');
  let respuesta;
  try {
    respuesta = await fetch(`${config.servidor}/api/publico/licencias/renovar`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'parroco-control' },
      body: JSON.stringify({ licencia: rows[0].d.licencia }), signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('No hay conexión con Párroco Control: cargue la licencia nueva que le envíe la empresa');
  }
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(datos.mensaje ?? 'Párroco Control no pudo renovar la licencia');
  return cargarLicencia(datos.licencia);
};

// Tarea diaria: si faltan 15 días o menos, intenta renovar sin molestar si no hay internet.
export const renovarSiHaceFalta = async () => {
  try {
    const e = await estadoLicencia({ fresco: true });
    if (!e.vigente_hasta) return;
    const dias = (new Date(`${e.vigente_hasta}T12:00:00`) - new Date()) / 86400000;
    if (dias <= 15) await renovarPorInternet();
  } catch (x) {
    console.warn('Renovación de la licencia:', x.message);
  }
};
