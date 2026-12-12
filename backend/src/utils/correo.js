import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { ErrorApi } from './ErrorApi.js';

const URL_API_BREVO = 'https://api.brevo.com/v3/smtp/email';

const transporte = env.correo.proveedor === 'smtp'
  ? nodemailer.createTransport({
      host: env.correo.host,
      port: env.correo.puerto,
      secure: env.correo.puerto === 465,
      auth: { user: env.correo.usuario, pass: env.correo.password },
      // Sin límites, un servidor de correo que no responde deja colgada la petición hasta el 504.
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    })
  : null;

const escapar = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const plantilla = (titulo, cuerpo) => `
  <div style="font-family:Arial,sans-serif;background:#0b0e10;color:#e8f0f3;padding:32px">
    <div style="max-width:520px;margin:auto;background:#13171a;border-radius:12px;padding:28px">
      <h2 style="margin:0 0 16px;font-size:20px">${escapar(titulo)}</h2>
      ${cuerpo}
      <p style="margin-top:28px;font-size:12px;color:#98a7af">Párroco Control. Si no reconoce este mensaje, ignórelo.</p>
    </div>
  </div>`;

const enviarPorBrevo = async (destino, asunto, html, texto, adjuntos = []) => {
  const { apiKey, remitenteEmail, remitenteNombre } = env.correo.brevo;
  const cuerpo = { sender: { email: remitenteEmail, name: remitenteNombre }, to: [{ email: destino }], subject: asunto, htmlContent: html, textContent: texto };
  if (adjuntos.length) cuerpo.attachment = adjuntos.map((a) => ({ name: a.nombre, content: Buffer.from(a.contenido).toString('base64') }));
  const respuesta = await fetch(URL_API_BREVO, {
    method: 'POST',
    headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(15000),
  });
  if (!respuesta.ok) {
    // Brevo explica el motivo en el cuerpo: remitente no verificado, clave inválida, IP no autorizada.
    const detalle = await respuesta.text().catch(() => '');
    throw new Error(`Brevo respondió ${respuesta.status}: ${detalle.slice(0, 300)}`);
  }
};

const enviar = async (destino, asunto, html, texto, adjuntos = []) => {
  if (env.correo.proveedor === 'consola') {
    console.log(`[correo:consola] para ${destino}: ${asunto}\n${texto}${adjuntos.length ? `\nAdjuntos: ${adjuntos.map((a) => a.nombre).join(', ')}` : ''}`);
    return;
  }
  try {
    if (env.correo.proveedor === 'brevo') await enviarPorBrevo(destino, asunto, html, texto, adjuntos);
    else if (transporte) {
      await transporte.sendMail({
        from: `"Párroco Control" <${env.correo.usuario}>`, to: destino, subject: asunto, html, text: texto,
        attachments: adjuntos.map((a) => ({ filename: a.nombre, content: Buffer.from(a.contenido) })),
      });
    }
    else throw new Error('El correo no está configurado');
  } catch (e) {
    console.error(`Correo a ${destino}: ${e.message}`);
    throw new ErrorApi(503, 'No se pudo enviar el correo. Intente de nuevo más tarde');
  }
};

// El usuario ya quedó guardado: si el correo falla, quien lo creó recibe la contraseña para entregarla.
export const entregarBienvenida = async (respuesta, destino, nombres, temporal) => {
  try {
    await enviarBienvenida(destino, nombres, temporal);
    return respuesta;
  } catch {
    return { ...respuesta, mensaje: 'Usuario creado, pero no se pudo enviar el correo', clave_temporal: temporal };
  }
};

// Una cuenta que ya existía recibe acceso a un lugar: no lleva contraseña, porque conserva la suya. Si el correo falla, la
// asignación ya quedó hecha y sólo se avisa a quien la hizo.
export const avisarAccesoAgregado = async (respuesta, a) => {
  try {
    await enviar(
      a.correo,
      `Tiene acceso a ${String(a.lugar).replace(/[\r\n]+/g, ' ')} en Párroco Control`,
      plantilla(`Hola, ${a.nombres}`, `<p>Ahora tiene acceso a <b>${escapar(a.lugar)}</b> como <b>${escapar(a.perfil)}</b>.</p>
        <p>Ingrese con su cuenta de siempre. Si no recuerda la contraseña, puede recuperarla desde la página de ingreso.</p>
        ${enlace('/login', 'Ingresar al sistema')}`),
      `Ahora tiene acceso a ${a.lugar} como ${a.perfil}. Ingrese con su cuenta de siempre en ${env.frontUrl}/login. Si no recuerda la contraseña, puede recuperarla ahí.`,
    );
    return respuesta;
  } catch {
    return { ...respuesta, mensaje: `${respuesta.mensaje}, pero no se pudo avisar por correo` };
  }
};

export const avisarFinResponsable = (a) =>
  enviar(
    a.correo,
    `Cambio de responsable en ${String(a.movimiento).replace(/[\r\n]+/g, ' ')}`,
    plantilla(`Hola, ${a.nombres}`, `<p>La empresa registró a otra persona como responsable de <b>${escapar(a.movimiento)}</b>, a pedido del movimiento.</p>
      <p>Desde ahora ya no tiene acceso al movimiento. Si debe seguir colaborando, el nuevo responsable puede habilitarlo como organizador. Si no estaba al tanto de este cambio, avise a soporte.</p>`),
    `La empresa registró a otra persona como responsable de ${a.movimiento}, a pedido del movimiento. Desde ahora ya no tiene acceso al movimiento; si debe seguir colaborando, el nuevo responsable puede habilitarlo como organizador. Si no estaba al tanto de este cambio, avise a soporte.`,
  );

export const avisarCorreoCorregido = (destino, nombres, anterior, nuevo) =>
  enviar(
    destino,
    'Cambió el correo de su cuenta de Párroco Control',
    plantilla(`Hola, ${nombres}`, `<p>A su pedido, la empresa cambió el correo con el que ingresa a Párroco Control.</p>
      <p>Antes: <b>${escapar(anterior)}</b><br>Ahora: <b>${escapar(nuevo)}</b></p>
      <p>Se cerraron sus sesiones abiertas. Si no lo pidió, avise a soporte de inmediato.</p>`),
    `A su pedido, la empresa cambió el correo con el que ingresa a Párroco Control. Antes: ${anterior}. Ahora: ${nuevo}. Se cerraron sus sesiones abiertas. Si no lo pidió, avise a soporte de inmediato.`,
  );

export const avisarMfaQuitado = (destino, nombres) =>
  enviar(
    destino,
    'Se quitó la verificación en dos pasos de su cuenta',
    plantilla(`Hola, ${nombres}`, `<p>A su pedido, la empresa quitó la verificación en dos pasos de su cuenta. Desde ahora ingresa sólo con su contraseña.</p>
      <p>Puede volver a activarla en <b>Mi cuenta</b>. Si no lo pidió, avise a soporte de inmediato.</p>`),
    'A su pedido, la empresa quitó la verificación en dos pasos de su cuenta. Puede volver a activarla en Mi cuenta. Si no lo pidió, avise a soporte de inmediato.',
  );

export const enviarEnlaceRecuperacion = (destino, nombres, token, minutos) => {
  const ruta = `/restablecer?token=${encodeURIComponent(token)}`;
  return enviar(
    destino,
    'Recuperar su contraseña de Párroco Control',
    plantilla(`Hola, ${nombres}`, `<p>Recibimos un pedido para recuperar su contraseña. Este enlace sirve una sola vez y vence en ${minutos} minutos.</p>
      ${enlace(ruta, 'Crear una contraseña nueva')}
      <p>Si usted no lo pidió, ignore este correo: su contraseña no cambia.</p>`),
    `Recibimos un pedido para recuperar su contraseña. Cree una nueva en ${env.frontUrl}${ruta} (vence en ${minutos} minutos). Si usted no lo pidió, ignore este correo.`,
  );
};

export const avisarPasswordCambiada = (destino, nombres) =>
  enviar(
    destino,
    'Su contraseña de Párroco Control cambió',
    plantilla(`Hola, ${nombres}`, `<p>Su contraseña se cambió con el enlace de recuperación y se cerraron las sesiones abiertas.</p>
      <p>Si no fue usted, pida otro enlace de inmediato y avise a soporte.</p>`),
    'Su contraseña se cambió con el enlace de recuperación y se cerraron las sesiones abiertas. Si no fue usted, pida otro enlace de inmediato y avise a soporte.',
  );

export const enviarCodigo = (destino, codigo, accion, minutos) =>
  enviar(
    destino,
    `Código de confirmación: ${accion}`,
    plantilla(accion, `<p>Use este código para confirmar la acción. Vence en ${minutos} minutos.</p>
      <p style="font-size:32px;letter-spacing:8px;font-weight:700">${escapar(codigo)}</p>`),
    `Código para ${accion}: ${codigo}. Vence en ${minutos} minutos.`,
  );

export const avisarSolicitud = (s) =>
  enviar(
    env.correo.avisos,
    `Nueva solicitud del sitio: ${String(s.nombre).replace(/[\r\n]+/g, ' ')}`,
    plantilla('Nueva solicitud', `<p><b>${escapar(s.nombre)}</b> (${escapar(s.correo)}) ${s.telefono ? `· ${escapar(s.telefono)}` : ''}</p>
      <p>${escapar(s.parroquia ?? 'Sin parroquia indicada')}</p>
      <p>${escapar(s.mensaje ?? '')}</p>
      <p><a style="color:#5fe0f5" href="${env.frontUrl}/empresa/solicitudes">Ver solicitudes</a></p>`),
    `${s.nombre} (${s.correo}) ${s.telefono ?? ''}\n${s.parroquia ?? ''}\n${s.mensaje ?? ''}`,
  );

export const avisarRechazoSolicitud = (a) =>
  enviar(
    a.correo,
    'Sobre su solicitud a Párroco Control',
    plantilla('Su solicitud no pudo ser habilitada', `<p>Hola, ${escapar(a.nombre)}.</p>
      <p>Revisamos su solicitud de ${escapar(a.que ?? 'acceso')} y por ahora no podemos habilitarla, por este motivo:</p>
      <p style="padding:12px;border-radius:8px;background:#1b2024">${escapar(a.motivo ?? '')}</p>
      <p>Si quiere aclarar algo, responda a este correo o escríbanos desde <a style="color:#5fe0f5" href="${env.frontUrl}">${escapar(env.frontUrl)}</a>.</p>`),
    `Hola, ${a.nombre}. Revisamos su solicitud de ${a.que ?? 'acceso'} y por ahora no podemos habilitarla. Motivo: ${a.motivo ?? ''}`,
  );

export const avisarConsultaSoporte = (k) =>
  enviar(
    env.correo.avisos,
    `Consulta de soporte: ${String(k.nombre).replace(/[\r\n]+/g, ' ')}`,
    plantilla('Nueva consulta de soporte', `<p><b>${escapar(k.nombre)}</b> (${escapar(k.correo)}) ${k.telefono ? `· ${escapar(k.telefono)}` : ''}</p>
      <p>${escapar(k.mensaje ?? '')}</p>
      <p><a style="color:#5fe0f5" href="${env.frontUrl}/empresa/soporte">Ver consultas</a></p>`),
    `${k.nombre} (${k.correo}) ${k.telefono ?? ''}\n${k.mensaje ?? ''}`,
  );

export const enviarBienvenida = (destino, nombre, password) =>
  enviar(
    destino,
    'Su acceso a Párroco Control',
    plantilla(`Bienvenido, ${nombre}`, `<p>Ya tiene acceso al sistema. Deberá cambiar esta contraseña temporal al ingresar.</p>
      <p>Usuario: <b>${escapar(destino)}</b><br>Contraseña temporal: <b>${escapar(password)}</b></p>
      <p><a style="color:#5fe0f5" href="${env.frontUrl}/login">Ingresar al sistema</a></p>`),
    `Usuario: ${destino}. Contraseña temporal: ${password}. Ingrese en ${env.frontUrl}/login`,
  );

// ---------------------------------------------------------------- suscripción
const bs = (v) => `Bs ${Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// pg entrega un date como Date a la medianoche local; un texto llega como AAAA-MM-DD.
const dmy = (v) => {
  if (!v) return '';
  if (v instanceof Date) return `${String(v.getDate()).padStart(2, '0')}/${String(v.getMonth() + 1).padStart(2, '0')}/${v.getFullYear()}`;
  return String(v).slice(0, 10).split('-').reverse().join('/');
};
const enlace = (ruta, texto) => `<p><a style="color:#5fe0f5" href="${env.frontUrl}${ruta}">${escapar(texto)}</a></p>`;

export const avisarComprobante = (a) =>
  enviar(
    env.correo.avisos,
    `Comprobante de pago: ${String(a.titular).replace(/[\r\n]+/g, ' ')}`,
    plantilla('Comprobante por confirmar', `<p><b>${escapar(a.titular)}</b> envió un comprobante por <b>${bs(a.monto)}</b>.</p>
      <p>${escapar(a.parroquias ?? '')}</p>${enlace('/empresa/pagos', 'Revisar pagos')}`),
    `${a.titular} envió un comprobante por ${bs(a.monto)}. ${a.parroquias ?? ''}. Revise en ${env.frontUrl}/empresa/pagos`,
  );

export const avisarResultadoPago = (a) => {
  const confirmado = a.estado === 'CONFIRMADO';
  return enviar(
    a.correo,
    confirmado ? 'Pago confirmado' : 'Su comprobante de pago fue observado',
    plantilla(`Estimado P. ${a.nombre}`, confirmado
      ? `<p>Confirmamos su pago de <b>${bs(a.monto)}</b>.${a.hasta ? ` Su suscripción queda vigente hasta el <b>${dmy(a.hasta)}</b>.` : ''}</p><p>Le enviaremos la factura por este medio.</p>${enlace('/parroquia/suscripcion', 'Ver suscripción')}`
      : `<p>No pudimos confirmar su pago de <b>${bs(a.monto)}</b>.</p><p>${escapar(a.motivo ?? '')}</p><p>Puede enviar el comprobante de nuevo desde su suscripción.</p>${enlace('/parroquia/suscripcion', 'Ver suscripción')}`),
    confirmado ? `Confirmamos su pago de ${bs(a.monto)}.${a.hasta ? ` Vigente hasta el ${dmy(a.hasta)}.` : ''}` : `No pudimos confirmar su pago de ${bs(a.monto)}: ${a.motivo ?? ''}`,
  );
};

export const enviarFactura = (a, pdf) =>
  enviar(
    a.correo,
    `Factura ${a.numero} de Párroco Control`,
    plantilla(`Estimado P. ${a.nombre}`, `<p>Adjuntamos la factura <b>${escapar(a.numero)}</b> por <b>${bs(a.monto)}</b>, del período del ${dmy(a.desde)} al ${dmy(a.hasta)}.</p>
      <p>También puede descargarla desde su suscripción.</p>${enlace('/parroquia/suscripcion', 'Ver suscripción')}`),
    `Adjuntamos la factura ${a.numero} por ${bs(a.monto)}, del ${dmy(a.desde)} al ${dmy(a.hasta)}.`,
    [{ nombre: `factura-${a.numero}.pdf`, contenido: pdf }],
  );

const RECORDATORIOS = {
  AVISO: (r) => [`Su suscripción vence el ${dmy(r.vence)}`, `<p>Su suscripción a Párroco Control vence el <b>${dmy(r.vence)}</b>, en ${r.dias} días.</p><p>Para seguir sin interrupciones, renueve el pago desde su suscripción.</p>`],
  ULTIMO_DIA: (r) => ['Su suscripción vence mañana', `<p>Su suscripción a Párroco Control vence mañana, <b>${dmy(r.vence)}</b>.</p><p>Renueve el pago desde su suscripción.</p>`],
  VENCIDA: (r) => ['Su suscripción venció', `<p>Su suscripción venció el <b>${dmy(r.vence)}</b>. Puede seguir trabajando hasta el <b>${dmy(r.gracia_hasta)}</b>; después el sistema sólo permitirá consultar hasta que renueve el pago.</p>`],
};

export const recordarVencimiento = (r) => {
  const [asunto, cuerpo] = RECORDATORIOS[r.tipo](r);
  return enviar(r.correo, asunto, plantilla(`Estimado P. ${r.nombre}`, `${cuerpo}${enlace('/parroquia/suscripcion', 'Ver suscripción')}`),
    `${asunto}. Renueve en ${env.frontUrl}/parroquia/suscripcion`);
};

// ---------------------------------------------------------------- servicios extra
const queExtra = (a) => `${a.concepto}${a.cuotas > 1 ? ` (cuota ${a.nro} de ${a.cuotas})` : ''}`;
const AVISOS_EXTRA = {
  PLAZO: (a) => [`Vence el pago de un servicio extra: ${sinSaltos(a.parroquia)}`,
    `<p>El pago de <b>${escapar(queExtra(a))}</b>, de ${bs(a.monto)}, vence el <b>${dmy(a.vence)}</b>.</p>
     <p>Puede pagarlo aparte desde la suscripción; si no, se suma a la mensualidad de esa fecha.</p>`],
  ANTES_SUSPENSION: (a) => [`Se suspenderá el acceso a los libros transcritos: ${sinSaltos(a.parroquia)}`,
    `<p>El pago de <b>${escapar(queExtra(a))}</b>, de ${bs(a.monto)}, venció el ${dmy(a.vence)}.</p>
     <p>Si no se paga, el <b>${dmy(a.suspende_el)}</b> se suspende el acceso a los libros transcritos: no se podrán buscar, ver, exportar ni certificar. Al pagar, vuelve.</p>`],
  SUSPENDIDO: (a) => [`Acceso suspendido a los libros transcritos: ${sinSaltos(a.parroquia)}`,
    `<p>Por el pago pendiente de <b>${escapar(queExtra(a))}</b>, de ${bs(a.monto)}, se suspendió el acceso a los libros transcritos de la parroquia.</p>
     <p>Al pagar, el acceso vuelve.</p>`],
};

export const recordarServicioExtra = (destino, nombre, a) => {
  const [asunto, cuerpo] = AVISOS_EXTRA[a.tipo](a);
  return enviar(destino, asunto, plantilla(`Hola, ${nombre}`, `${cuerpo}${enlace('/parroquia/suscripcion', 'Ver la suscripción')}`),
    `${asunto}. ${queExtra(a)}: ${bs(a.monto)}. Vea su suscripción en ${env.frontUrl}/parroquia/suscripcion`);
};

export const avisarSuspensionExtraEmpresa = (a) =>
  enviar(
    env.correo.avisos,
    `Suspensión por servicio extra impago: ${sinSaltos(a.parroquia)}`,
    plantilla('Acceso suspendido por falta de pago', `<p>Se suspendió el acceso a los libros transcritos de <b>${escapar(a.parroquia)}</b>.</p>
      <p>${escapar(queExtra(a))}: ${bs(a.monto)}, vencido el ${dmy(a.vence)}.</p>${enlace('/empresa/suscripciones', 'Ver suscripciones')}`),
    `Se suspendió el acceso a los libros transcritos de ${a.parroquia}. ${queExtra(a)}: ${bs(a.monto)}, vencido el ${dmy(a.vence)}.`,
  );

// El mensaje es texto: cada línea en blanco separa un párrafo.
export const enviarAvisoMasivo = (destino, nombres, titulo, mensaje) =>
  enviar(
    destino,
    String(titulo).replace(/[\r\n]+/g, ' '),
    plantilla(`Hola, ${nombres}`, `<p style="font-weight:600">${escapar(titulo)}</p>
      ${String(mensaje).split(/\n\s*\n/).map((p) => `<p>${escapar(p).replace(/\n/g, '<br>')}</p>`).join('')}
      ${enlace('/inicio', 'Ver en Párroco Control')}`),
    `${titulo}\n\n${mensaje}\n\n${env.frontUrl}/inicio`,
  );

export const darBienvenidaRegistro = (destino, nombres, tipo) =>
  enviar(
    destino,
    'Bienvenido a Párroco Control',
    plantilla(`Bienvenido, ${nombres}`, `<p>${tipo === 'PEREGRINACIONES' ? 'Su movimiento' : 'Su parroquia'} ya está en Párroco Control. Ingrese con este correo y la contraseña que eligió.</p>
      <p>El contrato que aceptó queda en su suscripción. Si necesita ayuda, responda a este correo.</p>${enlace('/login', 'Ingresar al sistema')}`),
    `${tipo === 'PEREGRINACIONES' ? 'Su movimiento' : 'Su parroquia'} ya está en Párroco Control. Ingrese con este correo y la contraseña que eligió en ${env.frontUrl}/login`,
  );

export const recordarGastosProgramados = (destino, nombre, gastos) =>
  enviar(
    destino,
    gastos.length === 1 ? `Por vencer: ${sinSaltos(gastos[0].nombre)}` : `${gastos.length} gastos de la empresa por vencer`,
    plantilla(`Hola, ${nombre}`, `<p>Estos gastos de la empresa vencen pronto:</p>
      <ul>${gastos.map((g) => `<li><b>${escapar(g.nombre)}</b>: ${bs(g.monto)}, vence el ${dmy(g.proximo)}</li>`).join('')}</ul>
      <p>Al pagarlos, regístrelos en Gastos programados para que pasen al siguiente vencimiento.</p>${enlace('/empresa-contable/programados', 'Ver gastos programados')}`),
    `Gastos de la empresa por vencer: ${gastos.map((g) => `${g.nombre} (${bs(g.monto)}, ${dmy(g.proximo)})`).join('; ')}. ${env.frontUrl}/empresa-contable/programados`,
  );

export const recordarRespaldo = (destino, nombre, dias) =>
  enviar(
    destino,
    'Descargue el respaldo de Párroco Control',
    plantilla(`Hola, ${nombre}`, `<p>Hace <b>${dias} días</b> que nadie descarga el respaldo. Las copias del servidor se borran a los 14 días y, si se pierde el servidor, se pierden con él.</p>
      <p>Descárguelo y guárdelo en otro lugar seguro. Se abre sólo con RESPALDO_CLAVE.</p>${enlace('/empresa/respaldos', 'Descargar el respaldo')}`),
    `Hace ${dias} días que nadie descarga el respaldo de Párroco Control. Descárguelo en ${env.frontUrl}/empresa/respaldos y guárdelo en otro lugar seguro.`,
  );

export const avisarAuditoriaAtrasada = (destino, nombre, pendientes, desde) =>
  enviar(
    destino,
    'La auditoría no se está guardando en su base',
    plantilla(`Hola, ${nombre}`, `<p>Hay <b>${pendientes}</b> registros de auditoría esperando desde el ${dmy(desde)}: la API no puede escribir en la base de auditoría.</p>
      <p>El sistema sigue funcionando y no se pierde nada: lo pendiente se traslada solo cuando la base vuelva a responder. Revise el registro de la API (docker compose logs api).</p>`),
    `Hay ${pendientes} registros de auditoría esperando desde el ${dmy(desde)}: la API no puede escribir en la base de auditoría. Revise docker compose logs api.`,
  );

// ---------------------------------------------------------------- entrega de parroquia
export const invitarEntrega = (a) =>
  enviar(
    a.correo_entrante,
    `Entrega de la ${String(a.parroquia).replace(/[\r\n]+/g, ' ')}`,
    plantilla(`Estimado P. ${a.nombre_entrante}`, `<p>${a.iniciada_por_empresa ? 'Por disposición del arzobispado, se' : `El P. ${escapar(a.saliente)}`} le ${a.iniciada_por_empresa ? 'entrega' : 'entrega'} la <b>${escapar(a.parroquia)}</b> en Párroco Control, con todos sus libros, partidas y registros.</p>
      ${a.observaciones ? `<p>${escapar(a.observaciones)}</p>` : ''}
      <p>Revise el acta y acepte la entrega para empezar a administrarla.</p>${enlace('/entregas', 'Ver la entrega')}`),
    `Se le entrega la ${a.parroquia} en Párroco Control. Revise y acepte en ${env.frontUrl}/entregas`,
  );

export const avisarRespuestaEntrega = (a) =>
  enviar(
    a.correo_saliente,
    a.estado === 'ACEPTADA' ? `Entrega aceptada: ${a.parroquia}` : `Entrega rechazada: ${a.parroquia}`,
    plantilla(`Estimado P. ${a.nombre_saliente}`, a.estado === 'ACEPTADA'
      ? `<p>El P. ${escapar(a.entrante)} aceptó la entrega de la <b>${escapar(a.parroquia)}</b>. Desde ahora la administra él; usted ya no tiene acceso a ella.</p><p>El tiempo pagado de su suscripción sigue a su favor.</p>`
      : `<p>El P. ${escapar(a.entrante)} no aceptó la entrega de la <b>${escapar(a.parroquia)}</b>.</p><p>${escapar(a.motivo ?? '')}</p>`),
    a.estado === 'ACEPTADA' ? `${a.entrante} aceptó la entrega de la ${a.parroquia}.` : `${a.entrante} no aceptó la entrega de la ${a.parroquia}: ${a.motivo ?? ''}`,
  );

export const avisarInvitacion = (destino, i) =>
  enviar(
    destino,
    `Invitación a colaborar: ${i.parroquia}`,
    plantilla(`Estimado P. ${i.nombre}`, `<p>La <b>${escapar(i.parroquia)}</b> le invita a colaborar${i.misa ? ` en la misa del ${escapar(i.misa)}` : ''}.</p>
      ${i.mensaje ? `<p>${escapar(i.mensaje)}</p>` : ''}
      <p><a style="color:#5fe0f5" href="${env.frontUrl}/colaboraciones">Responder la invitación</a></p>`),
    `La ${i.parroquia} le invita a colaborar${i.misa ? ` en la misa del ${i.misa}` : ''}. ${i.mensaje ?? ''} Responda en ${env.frontUrl}/colaboraciones`,
  );

// Solicitud de sacramento enviada desde la página web de la parroquia.
export const avisarSolicitudSacramento = (a) =>
  enviar(
    a.correo_parroquia,
    `Solicitud de ${String(a.sacramento).toLowerCase()} desde la página: ${String(a.nombre).replace(/[\r\n]+/g, ' ')}`,
    plantilla('Nueva solicitud desde la página web', `<p><b>${escapar(a.nombre)}</b> pide <b>${escapar(a.sacramento)}</b> para el ${escapar(a.fecha)}.</p>
      <p>Teléfono: ${escapar(a.telefono)}${a.correo ? `<br>Correo: ${escapar(a.correo)}` : ''}</p>
      ${a.mensaje ? `<p>${escapar(a.mensaje)}</p>` : ''}${enlace('/parroquia/pagina?ver=solicitudes', 'Ver las solicitudes')}`),
    `${a.nombre} pide ${a.sacramento} para el ${a.fecha}. Teléfono: ${a.telefono} ${a.correo ?? ''}\n${a.mensaje ?? ''}\nVea las solicitudes en ${env.frontUrl}/parroquia/pagina?ver=solicitudes`,
  );

export const avisarReservaCatequesis = (a) =>
  enviar(
    a.correo_parroquia,
    `Reserva de catequesis desde la página: ${String(a.nombre).replace(/[\r\n]+/g, ' ')}`,
    plantilla('Nueva reserva de catequesis', `<p><b>${escapar(a.nombre)}</b> reservó cupo en <b>${escapar(a.curso)}</b>, ${escapar(a.grupo)}, para: ${escapar(a.personas)}.</p>
      <p>Teléfono: ${escapar(a.telefono)}${a.correo ? `<br>Correo: ${escapar(a.correo)}` : ''}</p>
      ${a.mensaje ? `<p>${escapar(a.mensaje)}</p>` : ''}${enlace('/catequesis?ver=reservas', 'Confirmar la reserva')}`),
    `${a.nombre} reservó cupo en ${a.curso}, ${a.grupo}, para: ${a.personas}. Teléfono: ${a.telefono} ${a.correo ?? ''}\n${a.mensaje ?? ''}\nConfírmela en ${env.frontUrl}/catequesis?ver=reservas`,
  );

// ---------------------------------------------------------------- campañas: entradas y rifas
// Un pedido trae su propio detalle (varias líneas, entrega, dónde recoger); una compra suelta, sus números.
const numeros = (a) => a.detalle ?? (a.tipo === 'RIFA' ? `Números: ${a.numeros.join(', ')}` : `${a.numeros.length} entrada(s)`);
const enlaceCompra = (a) => a.enlace ?? `/p/${a.slug}/compra/${a.codigo}`;
// Las compras de un viaje van en su moneda; las de una campaña, en bolivianos.
const totalCompra = (a) => (a.moneda ? `${a.moneda} ${Number(a.monto ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : bs(a.monto));
const sinSaltos = (t) => String(t ?? '').replace(/[\r\n]+/g, ' ');

export const avisarReserva = (a) =>
  enviar(
    a.correo,
    `Su reserva: ${sinSaltos(a.oferta)}`,
    plantilla(`Hola, ${a.nombre}`, `<p>Reservamos su compra de <b>${escapar(a.oferta)}</b> (${escapar(a.campana)}). ${escapar(numeros(a))}. Total: <b>${totalCompra(a)}</b>.</p>
      <p>Pague por QR y suba el comprobante antes del <b>${new Date(a.reserva_hasta).toLocaleString('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'short', timeStyle: 'short' })}</b>; si no, la reserva se libera.</p>
      ${enlace(enlaceCompra(a), 'Pagar y subir el comprobante')}`),
    `Reservamos su compra de ${a.oferta} (${a.campana}). ${numeros(a)}. Total: ${totalCompra(a)}. Pague y suba el comprobante en ${env.frontUrl}${enlaceCompra(a)}`,
  );

export const enviarTickets = (a, pdf) =>
  enviar(
    a.correo,
    `Sus tickets: ${sinSaltos(a.oferta)}`,
    plantilla(`Hola, ${a.nombre}`, `<p>Su compra de <b>${escapar(a.oferta)}</b> (${escapar(a.campana)}) está confirmada. ${escapar(numeros(a))}.</p>
      <p>Adjuntamos sus tickets. Cada uno tiene un código QR que se controla una sola vez.</p>${enlace(enlaceCompra(a), 'Ver mi compra')}`),
    `Su compra de ${a.oferta} (${a.campana}) está confirmada. ${numeros(a)}. Sus tickets: ${env.frontUrl}${enlaceCompra(a)}`,
    [{ nombre: 'tickets.pdf', contenido: pdf }],
  );

export const avisarRechazoCompra = (a) =>
  enviar(
    a.correo,
    `Su pago no se pudo confirmar: ${sinSaltos(a.oferta)}`,
    plantilla(`Hola, ${a.nombre}`, `<p>${escapar(a.quien ?? 'La parroquia')} no pudo confirmar el pago de su compra de <b>${escapar(a.oferta)}</b> (${escapar(a.campana)}).</p>
      <p>${escapar(a.motivo ?? '')}</p><p>Los tickets quedaron libres. Si cree que es un error, comuníquese con ${a.quien ? escapar(a.quien) : 'la parroquia'}${a.correo_parroquia ? ` (${escapar(a.correo_parroquia)})` : ''}.</p>`),
    `${a.quien ?? 'La parroquia'} no pudo confirmar el pago de su compra de ${a.oferta}: ${a.motivo ?? ''}`,
  );

export const avisarComprobanteCompra = (a) =>
  enviar(
    a.correo_parroquia,
    `Comprobante por confirmar: ${sinSaltos(a.oferta)}`,
    plantilla('Comprobante por confirmar', `<p><b>${escapar(a.nombre)}</b> subió el comprobante de su compra de <b>${escapar(a.oferta)}</b> (${escapar(a.campana)}) por ${totalCompra(a)}.</p>
      ${enlace(a.enlace_gestion ?? '/campanas', a.enlace_gestion ? 'Ver el viaje' : 'Ver las campañas')}`),
    `${a.nombre} subió el comprobante de ${a.oferta} (${a.campana}) por ${totalCompra(a)}. ${env.frontUrl}${a.enlace_gestion ?? '/campanas'}`,
  );

export const avisarGanador = (a) =>
  enviar(
    a.correo,
    `¡Ganó en la rifa ${sinSaltos(a.rifa)}!`,
    plantilla(`¡Felicidades, ${a.nombre}!`, `<p>Su número <b>${a.numero}</b> ganó <b>${escapar(a.premio)}</b> en la rifa ${escapar(a.rifa)} (${escapar(a.campana)}).</p>
      <p>Comuníquese con la ${escapar(a.parroquia)}${a.telefono_parroquia ? ` al ${escapar(a.telefono_parroquia)}` : ''}${a.correo_parroquia ? ` o a ${escapar(a.correo_parroquia)}` : ''} para recibir su premio. Lleve su ticket.</p>`),
    `Su número ${a.numero} ganó ${a.premio} en la rifa ${a.rifa}. Comuníquese con la ${a.parroquia} ${a.telefono_parroquia ?? ''} ${a.correo_parroquia ?? ''}.`,
  );

// ---------------------------------------------------------------- peregrinaciones
export const avisarPreinscripcion = (a) =>
  enviar(
    a.correo,
    `Recibimos su inscripción: ${sinSaltos(a.viaje)}`,
    plantilla(`Hola, ${a.nombres}`, `<p>Recibimos su inscripción a <b>${escapar(a.viaje)}</b>. El organizador la revisará y le avisaremos por correo cuando la acepte.</p>
      <p>Su código de inscripción es <b>${escapar(a.codigo)}</b>.</p>`),
    `Recibimos su inscripción a ${a.viaje}. Su código es ${a.codigo}. Le avisaremos cuando el organizador la acepte.`,
  );

export const avisarNuevaInscripcion = (destinos, a) =>
  enviar(
    destinos.join(','),
    `Nueva inscripción por aceptar: ${sinSaltos(a.viaje)}`,
    plantilla('Nueva inscripción', `<p><b>${escapar(a.nombres)}</b> se inscribió en <b>${escapar(a.viaje)}</b> desde la página del viaje.</p>${enlace('/peregrinaciones', 'Revisar las inscripciones')}`),
    `${a.nombres} se inscribió en ${a.viaje}. Revise las inscripciones en ${env.frontUrl}/peregrinaciones`,
  );

export const avisarInscripcion = (a) => {
  const aceptada = a.estado === 'INSCRITA';
  return enviar(
    a.correo,
    `${aceptada ? 'Inscripción aceptada' : 'Inscripción no aceptada'}: ${sinSaltos(a.viaje)}`,
    plantilla(`Hola, ${a.nombres}`, aceptada
      ? `<p>Su inscripción a <b>${escapar(a.viaje)}</b> (${escapar(a.organiza)}) fue aceptada. Entre al sistema y elija <b>${escapar(a.organiza)}</b> para ver el itinerario, su opción y los contactos del viaje.</p>${enlace('/mi-peregrinacion', 'Ver mi peregrinación')}`
      : `<p>Su inscripción a <b>${escapar(a.viaje)}</b> no fue aceptada.</p>${a.motivo ? `<p>Motivo: ${escapar(a.motivo)}</p>` : ''}`),
    aceptada ? `Su inscripción a ${a.viaje} fue aceptada. Véala en ${env.frontUrl}/mi-peregrinacion` : `Su inscripción a ${a.viaje} no fue aceptada. ${a.motivo ?? ''}`,
  );
};

const FUNCIONES = { ORGANIZADOR: 'organizador', COORDINADOR: 'coordinador de una delegación', AGENCIA: 'agencia' };
export const avisarEquipo = (a) =>
  enviar(
    a.correo,
    `Lo sumaron al equipo de ${sinSaltos(a.viaje)}`,
    plantilla(`Hola, ${a.nombres}`, `<p>${escapar(a.organiza)} lo sumó como <b>${escapar(FUNCIONES[a.funcion] ?? a.funcion)}</b> del viaje <b>${escapar(a.viaje)}</b>. Entre al sistema y elija <b>${escapar(a.organiza)}</b>.</p>${enlace('/peregrinaciones', 'Ver el viaje')}`),
    `${a.organiza} lo sumó como ${FUNCIONES[a.funcion] ?? a.funcion} del viaje ${a.viaje}. Entre en ${env.frontUrl}/peregrinaciones`,
  );

// ---------------------------------------------------------------- pagos de peregrinaciones
const monto = (m, moneda) => `${moneda} ${Number(m ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fechaCorta = (f) => String(f ?? '').slice(0, 10).split('-').reverse().join('/');

export const avisarPagoEnviado = (a) =>
  enviar(
    a.equipo.join(','),
    `Comprobante por verificar: ${sinSaltos(a.participante)}`,
    plantilla('Comprobante por verificar', `<p><b>${escapar(a.participante)}</b> subió un comprobante por <b>${monto(a.monto, a.moneda)}</b> para <b>${escapar(a.viaje)}</b>.</p>
      ${enlace('/peregrinaciones', 'Verificar el pago')}`),
    `${a.participante} subió un comprobante por ${monto(a.monto, a.moneda)} para ${a.viaje}. Verifíquelo en ${env.frontUrl}/peregrinaciones`,
  );

export const avisarResultadoPagoViaje = (a) => {
  const ok = a.estado === 'CONFIRMADO';
  const saldo = a.cuenta ? monto(a.cuenta.saldo, a.moneda_viaje) : '';
  return enviar(
    a.correo,
    `${ok ? 'Pago confirmado' : 'Pago no aceptado'}: ${sinSaltos(a.viaje)}`,
    plantilla(`Hola, ${a.nombres}`, ok
      ? `<p>${escapar(a.organiza)} confirmó tu pago de <b>${monto(a.monto, a.moneda)}</b>: se abonó <b>${monto(a.monto_abonado, a.moneda_viaje)}</b> a tu cuenta de <b>${escapar(a.viaje)}</b>.</p>
         <p>Te falta pagar <b>${saldo}</b>.</p>${enlace('/mi-peregrinacion', 'Ver mi estado de cuenta')}`
      : `<p>${escapar(a.organiza)} no aceptó tu comprobante de <b>${monto(a.monto, a.moneda)}</b> para <b>${escapar(a.viaje)}</b>.</p>${a.motivo ? `<p>Motivo: ${escapar(a.motivo)}</p>` : ''}
         ${enlace('/mi-peregrinacion', 'Ver mi peregrinación')}`),
    ok ? `Se confirmó tu pago de ${monto(a.monto, a.moneda)} para ${a.viaje}. Te falta ${saldo}.` : `Tu comprobante de ${monto(a.monto, a.moneda)} para ${a.viaje} no fue aceptado. ${a.motivo ?? ''}`,
  );
};

export const avisarCuotaParticipante = (p, a) =>
  enviar(
    p.correo,
    `Tu pago de ${sinSaltos(a.viaje)} está pendiente`,
    plantilla(`Hola, ${p.nombre}`, `<p>El ${fechaCorta(a.fecha_limite)} era la fecha límite del plan de pagos de <b>${escapar(a.viaje)}</b> (${escapar(a.organiza)}).</p>
      <p>Hasta esa fecha se esperaba <b>${monto(p.esperado, a.moneda)}</b> y llevas abonado <b>${monto(p.neto, a.moneda)}</b>: te falta <b>${monto(p.falta, a.moneda)}</b>.</p>
      <p>Puedes abonar cuando quieras, el monto que puedas. Si necesitas ayuda, habla con tu coordinador o con el organizador.</p>${enlace('/mi-peregrinacion', 'Pagar o ver mi estado de cuenta')}`),
    `El ${fechaCorta(a.fecha_limite)} era la fecha límite del plan de pagos de ${a.viaje}. Te falta ${monto(p.falta, a.moneda)}. ${env.frontUrl}/mi-peregrinacion`,
  );

export const avisarCuotaEquipo = (destino, nombres, a, lista) =>
  enviar(
    destino,
    `${lista.length} participante(s) no llegaron al plan de pagos: ${sinSaltos(a.viaje)}`,
    plantilla(`Hola, ${nombres}`, `<p>Al ${fechaCorta(a.fecha_limite)} estas personas de <b>${escapar(a.viaje)}</b> no llegaron a lo que pide el plan de pagos:</p>
      <ul>${lista.map((p) => `<li>${escapar(p.nombre)}${p.delegacion ? ` (${escapar(p.delegacion)})` : ''}: le falta ${monto(p.falta, a.moneda)}</li>`).join('')}</ul>
      <p>Les avisamos por correo a quienes lo tienen registrado.</p>${enlace('/peregrinaciones', 'Ver los pagos del viaje')}`),
    `Al ${fechaCorta(a.fecha_limite)} no llegaron al plan de pagos de ${a.viaje}: ${lista.map((p) => `${p.nombre} (falta ${monto(p.falta, a.moneda)})`).join('; ')}`,
  );

export const avisarPagoServicio = (a) =>
  enviar(
    env.correo.avisos,
    `Pago de peregrinación por confirmar: ${sinSaltos(a.organiza)}`,
    plantilla('Pago por confirmar', `<p><b>${escapar(a.organiza)}</b> envió el comprobante del cobro de <b>${escapar(a.viaje)}</b> por <b>${bs(a.monto)}</b>.</p>${enlace('/empresa/movimientos', 'Revisar los cobros')}`),
    `${a.organiza} envió el comprobante del cobro de ${a.viaje} por ${bs(a.monto)}. ${env.frontUrl}/empresa/movimientos`,
  );

export const avisarResultadoServicio = (a) =>
  enviar(
    a.correos.join(','),
    `${a.estado === 'PAGADO' ? 'Pago confirmado' : 'Pago no aceptado'}: ${sinSaltos(a.viaje)}`,
    plantilla(a.estado === 'PAGADO' ? 'Pago confirmado' : 'Pago no aceptado', a.estado === 'PAGADO'
      ? `<p>Párroco Control confirmó el pago de <b>${bs(a.monto)}</b> del viaje <b>${escapar(a.viaje)}</b>. Gracias.</p>`
      : `<p>Párroco Control no aceptó el comprobante del cobro de <b>${escapar(a.viaje)}</b> por ${bs(a.monto)}.</p>${a.motivo ? `<p>Motivo: ${escapar(a.motivo)}</p>` : ''}${enlace('/peregrinaciones', 'Pagar de nuevo')}`),
    a.estado === 'PAGADO' ? `Se confirmó el pago de ${bs(a.monto)} del viaje ${a.viaje}.` : `No se aceptó el comprobante de ${a.viaje}. ${a.motivo ?? ''}`,
  );

// ---------------------------------------------------------------- preparación de peregrinaciones
export const avisarReunion = (destino, a) => {
  const cuando = `${fechaCorta(a.fecha)}${a.hora_inicio ? ` a las ${a.hora_inicio}` : ''}`;
  const donde = [a.lugar, a.enlace].filter(Boolean).join(' · ');
  return enviar(
    destino,
    `Reunión de ${sinSaltos(a.viaje)}: ${sinSaltos(a.titulo)}`,
    plantilla(a.titulo, `<p>${escapar(a.organiza)} convoca a una reunión de <b>${escapar(a.viaje)}</b> el <b>${cuando}</b>${a.modalidad === 'VIRTUAL' ? ' (virtual)' : ''}.</p>
      ${a.lugar ? `<p>Lugar: ${escapar(a.lugar)}</p>` : ''}${a.enlace ? `<p>Enlace: <a style="color:#5fe0f5" href="${escapar(a.enlace)}">${escapar(a.enlace)}</a></p>` : ''}
      ${a.descripcion ? `<p style="white-space:pre-line">${escapar(a.descripcion)}</p>` : ''}
      ${a.controla_asistencia ? '<p>Ese día marca tu asistencia desde Mi peregrinación.</p>' : ''}${enlace('/mi-peregrinacion', 'Ver mi peregrinación')}`),
    `${a.organiza} convoca a una reunión de ${a.viaje}: ${a.titulo}, el ${cuando}. ${donde}`,
  );
};

export const avisarDocumentosPendientes = (destino, nombres, a, lista) =>
  enviar(
    destino,
    `${lista.length} participante(s) sin entregar ${sinSaltos(a.documento)}: ${sinSaltos(a.viaje)}`,
    plantilla(`Hola, ${nombres}`, `<p>El ${fechaCorta(a.fecha_limite)} era la fecha límite para entregar <b>${escapar(a.documento)}</b> en <b>${escapar(a.viaje)}</b>. Todavía no lo entregaron:</p>
      <ul>${lista.map((p) => `<li>${escapar(p.nombre)}${p.delegacion ? ` (${escapar(p.delegacion)})` : ''}${p.celular ? ` · ${escapar(p.celular)}` : ''}${p.correo ? ` · ${escapar(p.correo)}` : ''}</li>`).join('')}</ul>
      <p>Comuníquese con cada uno para que lo entregue.</p>${enlace('/peregrinaciones', 'Ver los documentos del viaje')}`),
    `No entregaron ${a.documento} (${a.viaje}): ${lista.map((p) => p.nombre).join('; ')}`,
  );

// ---------------------------------------------------------------- ayudas y becas de peregrinaciones
export const avisarEnlaceAyuda = (a) =>
  enviar(
    a.correo,
    `Su ayuda para ${sinSaltos(a.participante)}`,
    plantilla('Gracias por querer ayudar', `<p>Va a ayudar a <b>${escapar(a.participante)}</b> a participar en <b>${escapar(a.viaje)}</b>.</p>
      <p>En este enlace están las cuentas con su QR. Deposite, suba el comprobante y el monto (puede quedar anónimo). El enlace vale 7 días.</p>
      ${enlace(`/peregrinacion/aporte/${a.token}`, 'Hacer el aporte')}`),
    `Va a ayudar a ${a.participante} (${a.viaje}). Haga su aporte en ${env.frontUrl}/peregrinacion/aporte/${a.token}`,
  );

const quien = (a) => (a.anonimo ? 'Una persona que prefirió no dar su nombre' : (a.donante ?? 'Alguien'));
export const avisarAporteRecibido = (a) => {
  const envios = [];
  if (a.destino === 'AYUDA' && a.correo_participante) {
    envios.push(enviar(a.correo_participante, `Te enviaron una ayuda para ${sinSaltos(a.viaje)}`,
      plantilla('Recibiste una ayuda', `<p>${escapar(quien(a))} envió una ayuda de <b>${monto(a.monto, a.moneda)}</b> para tu viaje <b>${escapar(a.viaje)}</b>.</p>
        <p>Se abonará a tu cuenta cuando la organización confirme el depósito.</p>${enlace('/mi-peregrinacion', 'Ver mi peregrinación')}`),
      `${quien(a)} envió una ayuda de ${monto(a.monto, a.moneda)} para tu viaje ${a.viaje}. Se abonará cuando la organización la confirme.`));
  }
  if (a.equipo?.length) {
    envios.push(enviar(a.equipo.join(','), `${a.destino === 'AYUDA' ? 'Ayuda' : 'Donación para becas'} por verificar: ${sinSaltos(a.viaje)}`,
      plantilla('Aporte por verificar', `<p>${escapar(a.donante ?? 'Alguien')} envió ${a.destino === 'AYUDA' ? `una ayuda para <b>${escapar(a.participante)}</b>` : 'una donación para becas'} de <b>${monto(a.monto, a.moneda)}</b>.</p>
        ${enlace('/peregrinaciones', 'Verificar el aporte')}`),
      `${a.donante ?? 'Alguien'} envió ${a.destino === 'AYUDA' ? `una ayuda para ${a.participante}` : 'una donación para becas'} de ${monto(a.monto, a.moneda)}.`));
  }
  return Promise.all(envios);
};

export const avisarAporteResultado = (a) => {
  const ok = a.estado === 'CONFIRMADO';
  const envios = [enviar(a.correo, `${ok ? 'Recibimos su aporte' : 'No pudimos confirmar su aporte'}: ${sinSaltos(a.viaje)}`,
    plantilla(ok ? '¡Gracias!' : 'Aporte no confirmado', ok
      ? `<p>${escapar(a.organiza)} confirmó su ${a.destino === 'AYUDA' ? `ayuda para <b>${escapar(a.participante)}</b>` : 'donación para becas'} de <b>${monto(a.monto, a.moneda)}</b>. Gracias por su generosidad.</p>`
      : `<p>${escapar(a.organiza)} no pudo confirmar su aporte de ${monto(a.monto, a.moneda)}.</p>${a.motivo ? `<p>Motivo: ${escapar(a.motivo)}</p>` : ''}`),
    ok ? `${a.organiza} confirmó su aporte de ${monto(a.monto, a.moneda)}. Gracias.` : `No se confirmó su aporte de ${monto(a.monto, a.moneda)}. ${a.motivo ?? ''}`)];
  if (ok && a.destino === 'AYUDA' && a.correo_participante && Number(a.abonado) > 0) {
    envios.push(enviar(a.correo_participante, `Se abonó una ayuda a tu cuenta: ${sinSaltos(a.viaje)}`,
      plantilla('Ayuda abonada', `<p>Se abonaron <b>${monto(a.abonado, a.moneda_viaje)}</b> de la ayuda de ${escapar(quien(a))} a tu cuenta de <b>${escapar(a.viaje)}</b>.</p>${enlace('/mi-peregrinacion', 'Ver mi estado de cuenta')}`),
      `Se abonaron ${monto(a.abonado, a.moneda_viaje)} de una ayuda a tu cuenta de ${a.viaje}.`));
  }
  return Promise.all(envios);
};

// Tickets de soporte. "t" viene de empresa.f_correo_ticket; la ruta del enlace la decide quien llama (el seguimiento de
// una persona sin cuenta lleva su enlace privado).
export const avisarTicket = (destino, nombre, t, ruta) => {
  const parrafos = (x) => String(x ?? '').split(/\n\s*\n/).map((p) => `<p>${escapar(p).replace(/\n/g, '<br>')}</p>`).join('');
  const asunto = sinSaltos(t.asunto);
  let titulo;
  let intro;
  let boton;
  if (t.para === 'SOPORTE') {
    if (t.estado === 'CERRADO') {
      titulo = `${t.codigo} cerrado`;
      intro = `${escapar(t.solicitante)} confirmó la solución${t.calificacion ? ` y calificó la atención con <b>${t.calificacion} de 5</b>` : ''}.`;
    } else {
      titulo = t.nuevo ? `Nuevo ticket ${t.codigo}` : `${t.codigo}: respuesta del solicitante`;
      intro = `<b>${escapar(t.solicitante)}</b>${t.lugar ? ` (${escapar(t.lugar)})` : ''} escribió:`;
    }
    boton = 'Atender el ticket';
  } else if (t.estado === 'RESUELTO') {
    titulo = `${t.codigo} resuelto`;
    intro = `Marcamos su ticket como resuelto. Confírmelo y califique la atención, o respóndanos si todavía necesita ayuda. Si no hay respuesta, se cerrará solo en ${t.dias_cierre} días.`;
    boton = 'Confirmar o responder';
  } else {
    titulo = `Respuesta a su ticket ${t.codigo}`;
    intro = 'Soporte de Párroco Control le respondió:';
    boton = 'Ver y responder';
  }
  const aviso = t.origen === 'PORTAL' && t.para !== 'SOPORTE' ? `<p style="font-size:12px;color:#98a7af">El enlace es personal y vale ${t.dias_enlace} días; cada respuesta nuestra trae uno nuevo.</p>` : '';
  return enviar(
    destino,
    `${titulo}: ${asunto}`,
    plantilla(nombre ? `Hola, ${nombre}` : titulo, `<p style="font-weight:600">${escapar(t.codigo)} · ${escapar(t.asunto)}</p><p>${intro}</p>
      ${t.estado === 'CERRADO' && t.para === 'SOPORTE' ? '' : parrafos(t.texto)}
      ${t.articulo ? `<p>Artículo de ayuda: <b>${escapar(t.articulo)}</b></p>` : ''}${enlace(ruta, boton)}${aviso}`),
    `${titulo}: ${t.asunto}\n\n${t.texto ?? ''}\n\n${env.frontUrl}${ruta}`,
  );
};

// Donaciones al proyecto. "a" viene de empresa.f_aviso_donacion; "ruta" es el enlace privado de seguimiento, que sólo
// existe al registrar (después no se guarda el enlace, sólo su huella).
export const avisarDonacionRecibida = (a, ruta) => {
  const donante = a.nombre ?? 'Una persona anónima';
  const envios = [enviar(env.correo.avisos, `Donación por verificar: ${bs(a.monto)}`,
    plantilla('Donación por verificar', `<p>${escapar(donante)} envió el comprobante de una donación de <b>${bs(a.monto)}</b>.</p>${enlace('/empresa/donaciones', 'Verificar la donación')}`),
    `${donante} envió el comprobante de una donación de ${bs(a.monto)}. Verifíquela en ${env.frontUrl}/empresa/donaciones`)];
  if (a.correo) {
    envios.push(enviar(a.correo, 'Recibimos su donación a Párroco Control',
      plantilla('¡Gracias por su apoyo!', `<p>Recibimos el comprobante de su donación de <b>${bs(a.monto)}</b>. Verificaremos el depósito y le enviaremos la constancia por este medio.</p>
        <p>También puede seguirla con este enlace privado; guárdelo y no lo comparta:</p>${enlace(ruta, 'Ver mi donación')}`),
      `Recibimos el comprobante de su donación de ${bs(a.monto)}. Le enviaremos la constancia al verificarla. Enlace privado: ${env.frontUrl}${ruta}`));
  }
  return Promise.all(envios);
};

export const avisarDonacionResultado = (a, pdf) => {
  const ok = a.estado === 'CONFIRMADA';
  return enviar(a.correo, ok ? `Constancia de su donación ${a.numero}` : 'No pudimos confirmar su donación',
    plantilla(ok ? '¡Gracias por apoyar Párroco Control!' : 'Donación no confirmada', ok
      ? `<p>Confirmamos su donación de <b>${bs(a.monto)}</b>. Adjuntamos la constancia <b>${escapar(a.numero)}</b>.</p><p>Su apoyo ayuda a que más parroquias cuiden su información.</p>`
      : `<p>No pudimos confirmar su donación de ${bs(a.monto)}.</p>${a.motivo ? `<p>Motivo: ${escapar(a.motivo)}</p>` : ''}<p>Si cree que es un error, escríbanos desde el portal con el botón de soporte.</p>`),
    ok ? `Confirmamos su donación de ${bs(a.monto)}. Adjuntamos la constancia ${a.numero}.` : `No pudimos confirmar su donación de ${bs(a.monto)}. ${a.motivo ?? ''}`,
    ok && pdf ? [{ nombre: `constancia-${a.numero}.pdf`, contenido: pdf }] : []);
};
