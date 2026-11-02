import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const transporte = env.correo.modo === 'smtp'
  ? nodemailer.createTransport({
      host: env.correo.host,
      port: env.correo.puerto,
      secure: env.correo.puerto === 465,
      auth: { user: env.correo.usuario, pass: env.correo.password },
    })
  : null;

const escapar = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const plantilla = (titulo, cuerpo) => `
  <div style="font-family:Arial,sans-serif;background:#0f0e0d;color:#eeeae4;padding:32px">
    <div style="max-width:520px;margin:auto;background:#1a1816;border-radius:12px;padding:28px">
      <h2 style="margin:0 0 16px;font-size:20px">${escapar(titulo)}</h2>
      ${cuerpo}
      <p style="margin-top:28px;font-size:12px;color:#a29a90">Párroco Control. Si no reconoce este mensaje, ignórelo.</p>
    </div>
  </div>`;

const enviar = async (destino, asunto, html, texto) => {
  if (!transporte) {
    console.log(`[correo:consola] para ${destino}: ${asunto}\n${texto}`);
    return;
  }
  await transporte.sendMail({ from: `"Párroco Control" <${env.correo.usuario}>`, to: destino, subject: asunto, html, text: texto });
};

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
    env.correo.usuario,
    `Nueva solicitud del sitio: ${String(s.nombre).replace(/[\r\n]+/g, ' ')}`,
    plantilla('Nueva solicitud', `<p><b>${escapar(s.nombre)}</b> (${escapar(s.correo)}) ${s.telefono ? `· ${escapar(s.telefono)}` : ''}</p>
      <p>${escapar(s.parroquia ?? 'Sin parroquia indicada')}</p>
      <p>${escapar(s.mensaje ?? '')}</p>
      <p><a style="color:#d9b36c" href="${env.frontUrl}/empresa/solicitudes">Ver solicitudes</a></p>`),
    `${s.nombre} (${s.correo}) ${s.telefono ?? ''}\n${s.parroquia ?? ''}\n${s.mensaje ?? ''}`,
  );

export const enviarBienvenida = (destino, nombre, password) =>
  enviar(
    destino,
    'Su acceso a Párroco Control',
    plantilla(`Bienvenido, ${nombre}`, `<p>Ya tiene acceso al sistema. Deberá cambiar esta contraseña temporal al ingresar.</p>
      <p>Usuario: <b>${escapar(destino)}</b><br>Contraseña temporal: <b>${escapar(password)}</b></p>
      <p><a style="color:#d9b36c" href="${env.frontUrl}/login">Ingresar al sistema</a></p>`),
    `Usuario: ${destino}. Contraseña temporal: ${password}. Ingrese en ${env.frontUrl}/login`,
  );
