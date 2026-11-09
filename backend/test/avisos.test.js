// Textos de los avisos por correo con fechas como las entrega pg (Date a la medianoche local). No sale nada a internet.
import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';

Object.assign(process.env, { EMAIL_MODO: 'consola' });
let correo;
let enviados = [];

before(async () => {
  correo = await import('../src/utils/correo.js');
  mock.method(console, 'log', (...a) => { enviados.push(a.join(' ')); });
});
after(() => mock.restoreAll());

const fecha = (a, m, d) => new Date(a, m - 1, d);

describe('avisos por correo', () => {
  it('servicio extra: plazo, antes de suspender y suspendido, con fechas legibles', async () => {
    const base = { parroquia: 'Parroquia San Roque', concepto: 'Transcripción de 2 libros', nro: 2, cuotas: 3, monto: '150.5', vence: fecha(2026, 12, 9), suspende_el: fecha(2026, 12, 25) };
    enviados = [];
    await correo.recordarServicioExtra('parroco@prueba.bo', 'Juan', { ...base, tipo: 'PLAZO' });
    await correo.recordarServicioExtra('parroco@prueba.bo', 'Juan', { ...base, tipo: 'ANTES_SUSPENSION' });
    await correo.recordarServicioExtra('parroco@prueba.bo', 'Juan', { ...base, tipo: 'SUSPENDIDO' });
    await correo.avisarSuspensionExtraEmpresa({ ...base, tipo: 'SUSPENDIDO' });
    assert.match(enviados[0], /Vence el pago de un servicio extra: Parroquia San Roque/);
    assert.match(enviados[0], /cuota 2 de 3/);
    assert.match(enviados[1], /Se suspenderá el acceso/);
    assert.match(enviados[2], /Acceso suspendido/);
    assert.match(enviados[3], /vencido el 09\/12\/2026/);
    assert.ok(enviados.every((t) => !/GMT|NaN|undefined/.test(t)), enviados.join('\n'));
  });

  it('suscripción: la fecha del recordatorio sale como día/mes/año', async () => {
    enviados = [];
    await correo.recordarVencimiento({ tipo: 'AVISO', correo: 'parroco@prueba.bo', nombre: 'Juan', vence: fecha(2026, 12, 9), dias: 7, gracia_hasta: fecha(2026, 12, 14), monto: 100 });
    assert.ok(!/GMT|NaN/.test(enviados[0]), enviados[0]);
  });
});
