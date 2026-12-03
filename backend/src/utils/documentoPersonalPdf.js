import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { encajar, incrustarLogo, texto } from './impresion.js';

// Documento de respaldo del personal según su vínculo, en carta y listo para firmar:
//  - CONTRATO_TRABAJO: contrato individual de trabajo con el contenido que pide la normativa laboral para su refrendo.
//  - SERVICIOS_EVENTUALES: contrato de servicios eventuales, por una tarea concreta y de duración limitada.
//  - VOLUNTARIADO: acuerdo de servicio voluntario, gratuito y sin dependencia laboral.
// Lo que falta en el registro sale como línea para completar a mano.

const MM = 72 / 25.4;
const ANCHO = 216 * MM;
const ALTO = 279 * MM;
const M = 25 * MM;
const UTIL = ANCHO - 2 * M;
const TINTA = rgb(0.08, 0.1, 0.12);
const GRIS = rgb(0.42, 0.45, 0.48);
const BLANCO = '____________________';

// ---------------------------------------------------------------- textos auxiliares
const UNIDADES = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince',
  'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis',
  'veintisiete', 'veintiocho', 'veintinueve'];
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
const menorDeMil = (n) => {
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100);
  const r = n % 100;
  const resto = r < 30 ? UNIDADES[r] : `${DECENAS[Math.floor(r / 10)]}${r % 10 ? ` y ${UNIDADES[r % 10]}` : ''}`;
  return [CENTENAS[c], resto].filter(Boolean).join(' ');
};
// 1520.5 → «mil quinientos veinte 50/100»
export const enLetras = (valor) => {
  const v = Math.round(Number(valor ?? 0) * 100);
  const entero = Math.floor(v / 100);
  const centavos = String(v % 100).padStart(2, '0');
  const millones = Math.floor(entero / 1e6);
  const miles = Math.floor((entero % 1e6) / 1000);
  const resto = entero % 1000;
  const partes = [];
  if (millones) partes.push(millones === 1 ? 'un millón' : `${menorDeMil(millones)} millones`);
  if (miles) partes.push(miles === 1 ? 'mil' : `${menorDeMil(miles)} mil`);
  if (resto) partes.push(menorDeMil(resto));
  return `${partes.join(' ') || 'cero'} ${centavos}/100`;
};

const bs = (v) => Number(v ?? 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const monto = (v) => `Bs ${bs(v)} (${enLetras(v)} bolivianos)`;
const fechaLarga = (v) => (v ? new Date(`${String(v).slice(0, 10)}T12:00:00Z`).toLocaleDateString('es-BO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : BLANCO);
const edad = (v) => {
  if (!v) return null;
  const n = new Date(`${String(v).slice(0, 10)}T12:00:00Z`);
  const h = new Date();
  return h.getUTCFullYear() - n.getUTCFullYear() - (h.getUTCMonth() < n.getUTCMonth() || (h.getUTCMonth() === n.getUTCMonth() && h.getUTCDate() < n.getUTCDate()) ? 1 : 0);
};
const DIAS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const minutos = (h) => { const [a, b] = h.split(':').map(Number); return a * 60 + b; };
// «lunes a viernes de 08:00 a 12:00 y de 15:00 a 19:00; sábado de 09:00 a 13:00»
export const horarioEnTexto = (horario) => {
  const grupos = [];
  for (const d of horario ?? []) {
    const turnos = d.turnos.map((t) => `de ${t.desde} a ${t.hasta}`).join(' y ');
    const ultimo = grupos.at(-1);
    if (ultimo && ultimo.turnos === turnos && ultimo.hasta === d.dia - 1) ultimo.hasta = d.dia;
    else grupos.push({ desde: d.dia, hasta: d.dia, turnos });
  }
  return grupos.map((g) => `${DIAS[g.desde]}${g.hasta > g.desde ? `${g.hasta - g.desde > 1 ? ' a ' : ' y '}${DIAS[g.hasta]}` : ''} ${g.turnos}`).join('; ');
};
export const horasSemana = (horario) => (horario ?? []).reduce((s, d) => s + d.turnos.reduce((x, t) => x + minutos(t.hasta) - minutos(t.desde), 0), 0) / 60;
const horasTexto = (h) => `${Number.isInteger(h) ? h : h.toFixed(1).replace('.', ',')} horas`;

// ---------------------------------------------------------------- cláusulas
const ORDINALES = ['PRIMERA', 'SEGUNDA', 'TERCERA', 'CUARTA', 'QUINTA', 'SEXTA', 'SÉPTIMA', 'OCTAVA', 'NOVENA', 'DÉCIMA', 'UNDÉCIMA', 'DUODÉCIMA',
  'DECIMOTERCERA', 'DECIMOCUARTA', 'DECIMOQUINTA'];

const partes = (d, o, quien) => {
  const persona = [
    `${d.nombre}`,
    d.documento ? `con ${d.documento.charAt(0).toLowerCase()}${d.documento.slice(1)}` : `con cédula de identidad N° ${BLANCO}`,
    `de ${edad(d.fecha_nacimiento) ?? '____'} años de edad`,
    `estado civil ${d.estado_civil?.toLowerCase() ?? BLANCO}`,
    `de nacionalidad ${o.nacionalidad || BLANCO}`,
    `con domicilio en ${d.direccion ?? BLANCO}`,
  ].join(', ');
  return `${d.parroquia}, con domicilio en ${d.direccion_parroquia ?? BLANCO}${d.ciudad ? `, ${d.ciudad}` : ''}${o.nit ? `, con NIT ${o.nit}` : ''}, `
    + `representada por ${o.firmante || BLANCO}, con cédula de identidad N° ${o.ci_firmante || BLANCO}, en su calidad de párroco y responsable de la parroquia, `
    + `que en adelante se denominará «LA PARROQUIA»; y ${persona}, que en adelante se denominará «${quien}».`;
};
const funciones = (d, o) => o.funciones || [d.cargo, d.area ? `en el área de ${d.area.toLowerCase()}` : null].filter(Boolean).join(', ') || BLANCO;
const lugar = (d, o) => o.lugar || [d.direccion_parroquia, d.ciudad].filter(Boolean).join(', ') || BLANCO;
const horario = (d) => (d.horario?.length ? horarioEnTexto(d.horario) : null);

const contratoTrabajo = (d, o) => {
  const fijo = o.plazo === 'FIJO';
  const h = horasSemana(d.horario);
  return {
    titulo: 'CONTRATO INDIVIDUAL DE TRABAJO',
    subtitulo: fijo ? 'A plazo fijo' : 'A plazo indefinido',
    intro: 'Conste por el presente documento privado, que con el solo reconocimiento de firmas surtirá efectos de instrumento público, el Contrato Individual de Trabajo que se suscribe al amparo de la Ley General del Trabajo, su Decreto Reglamentario y demás disposiciones laborales vigentes, de acuerdo con las cláusulas siguientes:',
    clausulas: [
      ['De las partes', `Intervienen en la suscripción del presente contrato: ${partes(d, o, 'EL TRABAJADOR')}`],
      ['Del objeto', `LA PARROQUIA contrata los servicios personales de EL TRABAJADOR para que desempeñe el cargo de ${d.cargo || BLANCO}${d.area ? ` en el área de ${d.area.toLowerCase()}` : ''}, con las siguientes funciones: ${funciones(d, o)}. EL TRABAJADOR cumplirá además las tareas afines a su cargo que razonablemente le encomiende LA PARROQUIA.`],
      ['Del lugar de trabajo', `EL TRABAJADOR prestará sus servicios en ${lugar(d, o)}, y en los templos, capillas y ambientes de LA PARROQUIA cuando sus funciones lo requieran.`],
      ['De la duración', fijo
        ? `El presente contrato rige desde el ${fechaLarga(d.fecha_ingreso)} hasta el ${fechaLarga(o.fecha_fin)}, a plazo fijo, por la naturaleza temporal del trabajo: ${o.motivo_plazo || BLANCO}. Si a su vencimiento EL TRABAJADOR continúa prestando servicios sin nuevo contrato, la relación se entenderá a plazo indefinido.`
        : `El presente contrato rige desde el ${fechaLarga(d.fecha_ingreso)} por tiempo indefinido. Los primeros noventa (90) días se consideran período de prueba, conforme a la normativa laboral vigente.`],
      ['De la jornada y el horario', `La jornada de trabajo no excederá de ocho (8) horas diarias ni de cuarenta y ocho (48) horas semanales, conforme al artículo 46 de la Ley General del Trabajo.${horario(d) ? ` El horario de trabajo es: ${horario(d)}, con un total de ${horasTexto(h)} a la semana.` : ` El horario de trabajo será: ${BLANCO}.`} EL TRABAJADOR goza de un día de descanso semanal. Por la naturaleza de las celebraciones religiosas, cuando el trabajo deba prestarse en domingo o feriado, LA PARROQUIA otorgará el descanso compensatorio o el pago que corresponda por ley.`],
      ['De la remuneración', `LA PARROQUIA pagará a EL TRABAJADOR un haber mensual de ${d.sueldo_mensual ? monto(d.sueldo_mensual) : `Bs ${BLANCO}`}, pagadero por mes vencido mediante planilla de sueldos, del cual se descontarán únicamente los aportes laborales a la seguridad social y los descuentos autorizados por ley. El haber no será inferior al salario mínimo nacional vigente.`],
      ['De los beneficios sociales', 'EL TRABAJADOR tendrá derecho al aguinaldo de Navidad, a las vacaciones anuales según su antigüedad, al bono de antigüedad cuando corresponda, y a la indemnización y el desahucio en los casos que establece la ley, además de los demás beneficios sociales reconocidos por la normativa laboral vigente.'],
      ['De la seguridad social', 'LA PARROQUIA afiliará a EL TRABAJADOR al ente gestor de salud de corto plazo y al Sistema Integral de Pensiones, y depositará oportunamente los aportes patronales y laborales que correspondan.'],
      ['De las obligaciones de EL TRABAJADOR', 'EL TRABAJADOR se obliga a: a) cumplir sus funciones con diligencia, puntualidad y buena fe; b) cumplir el horario y las instrucciones de LA PARROQUIA relativas al trabajo; c) cuidar los bienes, objetos litúrgicos, libros y documentos de LA PARROQUIA a su cargo; d) guardar reserva sobre los datos personales de los feligreses, los libros sacramentales y la información que conozca por su trabajo, aun después de terminado el contrato; e) mantener un trato respetuoso, acorde con el carácter religioso de LA PARROQUIA.'],
      ['De las obligaciones de LA PARROQUIA', 'LA PARROQUIA se obliga a: a) pagar puntualmente la remuneración y los beneficios sociales; b) proporcionar los medios y condiciones de seguridad e higiene necesarios para el trabajo; c) respetar la dignidad y los derechos laborales de EL TRABAJADOR.'],
      ['De la conclusión del contrato', 'El contrato concluye por las causas previstas en la ley. EL TRABAJADOR que decida retirarse voluntariamente comunicará su decisión con al menos treinta (30) días de anticipación. LA PARROQUIA podrá concluir el contrato sin pago de indemnización únicamente por las causales del artículo 16 de la Ley General del Trabajo y su reglamento, debidamente comprobadas; en los demás casos pagará los beneficios sociales que correspondan por ley.'],
      ['Del refrendo y la normativa aplicable', 'El presente contrato será presentado para su visado o refrendo ante la Jefatura Departamental de Trabajo que corresponda. En todo lo no previsto se aplicarán la Ley General del Trabajo, su Decreto Reglamentario y las demás disposiciones laborales vigentes. Ninguna cláusula de este contrato implica renuncia a los derechos reconocidos a EL TRABAJADOR.'],
      ['De la conformidad', 'Las partes declaran su plena conformidad con todas las cláusulas del presente contrato y lo firman en tres ejemplares de igual tenor.'],
    ],
    firmas: ['LA PARROQUIA', 'EL TRABAJADOR'],
  };
};

const serviciosEventuales = (d, o) => {
  const diario = d.modalidad_pago === 'DIARIO';
  const pago = diario
    ? `${d.pago_diario ? monto(d.pago_diario) : `Bs ${BLANCO}`} por cada día de servicio efectivamente prestado`
    : `${d.sueldo_mensual ? monto(d.sueldo_mensual) : `Bs ${BLANCO}`} por cada mes de servicio`;
  return {
    titulo: 'CONTRATO DE SERVICIOS EVENTUALES',
    subtitulo: 'Por tarea determinada y tiempo limitado',
    intro: 'Conste por el presente documento privado, que con el solo reconocimiento de firmas surtirá efectos de instrumento público, el contrato de servicios eventuales que se suscribe de acuerdo con las cláusulas siguientes:',
    clausulas: [
      ['De las partes', `Intervienen en la suscripción del presente contrato: ${partes(d, o, 'EL PRESTADOR')}`],
      ['Del objeto', `LA PARROQUIA requiere, de manera eventual y no permanente, el servicio de: ${funciones(d, o)}. Este servicio responde a una necesidad temporal y concreta de LA PARROQUIA y no forma parte de un puesto de trabajo permanente.`],
      ['De la duración', `El servicio se prestará desde el ${fechaLarga(d.fecha_ingreso)} hasta el ${fechaLarga(o.fecha_fin)}${o.motivo_plazo ? `, o hasta la conclusión de: ${o.motivo_plazo}` : ''}. Concluido el plazo o la tarea, el contrato termina sin necesidad de aviso previo. Si fuera necesario continuar, las partes suscribirán un nuevo documento.`],
      ['Del lugar y los días del servicio', `El servicio se prestará en ${lugar(d, o)}.${horario(d) ? ` Los días y horas acordados para el servicio son: ${horario(d)}.` : ''} EL PRESTADOR organiza la forma de realizar la tarea con sus propios conocimientos y criterio, dentro de lo acordado.`],
      ['Del pago', `LA PARROQUIA pagará a EL PRESTADOR ${pago}, contra la presentación de la factura correspondiente o, en su defecto, con la retención de los impuestos de ley. El pago comprende la totalidad de lo que corresponde a EL PRESTADOR por el servicio.`],
      ['De la naturaleza del contrato', 'Las partes reconocen que el presente contrato tiene por objeto un servicio eventual y determinado, que EL PRESTADOR no ocupa un puesto permanente en LA PARROQUIA y que puede prestar servicios a otras personas o instituciones. EL PRESTADOR declara que no ha sido contratado para cubrir funciones permanentes y que conoce el carácter temporal del servicio.'],
      ['De la conclusión anticipada', 'Cualquiera de las partes podrá dar por concluido el contrato antes de su vencimiento comunicándolo a la otra con al menos cinco (5) días de anticipación; LA PARROQUIA pagará el servicio prestado hasta esa fecha.'],
      ['De las obligaciones de EL PRESTADOR', 'EL PRESTADOR se obliga a: a) realizar el servicio con diligencia y en el tiempo acordado; b) cuidar los bienes y ambientes de LA PARROQUIA que use para el servicio; c) guardar reserva sobre los datos de los feligreses y la información que conozca; d) observar un trato respetuoso, acorde con el carácter religioso de LA PARROQUIA.'],
      ['De la conformidad', 'Las partes declaran su conformidad con todas las cláusulas del presente contrato, que firman en dos ejemplares de igual tenor. En lo no previsto, las partes se someten a la normativa vigente.'],
    ],
    firmas: ['LA PARROQUIA', 'EL PRESTADOR'],
  };
};

const voluntariado = (d, o) => ({
  titulo: 'ACUERDO DE SERVICIO VOLUNTARIO',
  subtitulo: 'Servicio pastoral gratuito',
  intro: 'Conste por el presente documento el acuerdo de servicio voluntario que se suscribe de acuerdo con las cláusulas siguientes:',
  clausulas: [
    ['De las partes', `Intervienen en el presente acuerdo: ${partes(d, o, 'EL VOLUNTARIO')}`],
    ['Del servicio', `EL VOLUNTARIO ofrece libremente su tiempo y sus capacidades para colaborar en ${funciones(d, o)}, como expresión de su fe y de su compromiso con la comunidad parroquial, sin buscar un beneficio económico.`],
    ['De la gratuidad', `El servicio es gratuito. EL VOLUNTARIO no percibirá sueldo, salario ni remuneración alguna por su colaboración.${o.reembolso ? ` LA PARROQUIA podrá reembolsarle, contra comprobante, los gastos de ${o.reembolso} en que incurra por el servicio; estos reembolsos no constituyen remuneración.` : ' LA PARROQUIA podrá reembolsarle, contra comprobante, los gastos razonables en que incurra por el servicio (transporte, alimentación o materiales); estos reembolsos no constituyen remuneración.'}`],
    ['De la ausencia de relación laboral', 'Las partes reconocen expresamente que el presente acuerdo no crea una relación laboral ni de dependencia, y que EL VOLUNTARIO no está sujeto a subordinación, horario obligatorio ni sanciones disciplinarias. Por ello no corresponden sueldos, beneficios sociales, aportes ni indemnizaciones.'],
    ['De la disponibilidad', `${horario(d) ? `EL VOLUNTARIO indica que, en principio, puede colaborar ${horario(d)}. ` : ''}Los días y horas de colaboración son orientativos y se acuerdan según la disponibilidad de EL VOLUNTARIO, quien puede modificarlos avisando con anticipación.`],
    ['De la duración y la conclusión', `El acuerdo rige desde el ${fechaLarga(d.fecha_ingreso)} por tiempo indefinido. Cualquiera de las partes puede darlo por concluido en cualquier momento, comunicándolo a la otra, sin que ello genere obligación alguna.`],
    ['De los compromisos de EL VOLUNTARIO', 'EL VOLUNTARIO se compromete a: a) colaborar con responsabilidad y respeto; b) cuidar los bienes, objetos litúrgicos y ambientes de LA PARROQUIA; c) guardar reserva sobre los datos de los feligreses y la información que conozca por su servicio, aun después de terminado el acuerdo; d) respetar las orientaciones pastorales de LA PARROQUIA.'],
    ['De los compromisos de LA PARROQUIA', 'LA PARROQUIA se compromete a: a) informar a EL VOLUNTARIO sobre las actividades en que colabora; b) brindarle un ambiente seguro y un trato digno; c) extenderle, a su solicitud, una constancia del servicio voluntario prestado.'],
    ['De la conformidad', 'Las partes declaran su conformidad con el presente acuerdo, que firman en dos ejemplares de igual tenor, de manera libre y voluntaria.'],
  ],
  firmas: ['LA PARROQUIA', 'EL VOLUNTARIO'],
});

export const TIPOS_DOCUMENTO = { CONTRATO_TRABAJO: contratoTrabajo, SERVICIOS_EVENTUALES: serviciosEventuales, VOLUNTARIADO: voluntariado };

// ---------------------------------------------------------------- PDF
export const documentoPersonalPdf = async (d, o = {}, { logo: logoDatos } = {}) => {
  const doc = TIPOS_DOCUMENTO[d.tipo](d, o);
  const pdf = await PDFDocument.create();
  pdf.setTitle(texto(`${doc.titulo} - ${d.nombre}`));
  const normal = await pdf.embedFont(StandardFonts.TimesRoman);
  const negrita = await pdf.embedFont(StandardFonts.TimesRomanBold);
  const logo = await incrustarLogo(pdf, logoDatos);
  let pagina = pdf.addPage([ANCHO, ALTO]);
  let y = ALTO - M;

  const nueva = () => { pagina = pdf.addPage([ANCHO, ALTO]); y = ALTO - M; };
  const espacio = (alto) => { if (y - alto < M + 10) nueva(); };
  const escribir = (t, x, opciones = {}) => pagina.drawText(texto(t), { x, y, font: opciones.fuente ?? normal, size: opciones.tamano ?? 11, color: opciones.color ?? TINTA });
  const centrado = (t, opciones = {}) => escribir(t, (ANCHO - (opciones.fuente ?? normal).widthOfTextAtSize(texto(t), opciones.tamano ?? 11)) / 2, opciones);
  // Párrafo justificado; el primer renglón puede empezar con un título en negrita.
  const parrafo = (cuerpo, { titulo = null, tamano = 11, interlineado = 15 } = {}) => {
    const palabras = [...(titulo ? texto(titulo).split(' ').map((p) => ({ p, f: negrita })) : []), ...texto(cuerpo).split(/\s+/).filter(Boolean).map((p) => ({ p, f: normal }))];
    const renglones = [];
    let actual = [];
    let ancho = 0;
    const espacioAncho = normal.widthOfTextAtSize(' ', tamano);
    for (const w of palabras) {
      const a = w.f.widthOfTextAtSize(w.p, tamano);
      if (actual.length && ancho + espacioAncho + a > UTIL) { renglones.push(actual); actual = []; ancho = 0; }
      ancho += (actual.length ? espacioAncho : 0) + a;
      actual.push({ ...w, a });
    }
    if (actual.length) renglones.push(actual);
    renglones.forEach((r, i) => {
      espacio(interlineado);
      y -= interlineado;
      const total = r.reduce((s, w) => s + w.a, 0);
      const ultimo = i === renglones.length - 1;
      const hueco = !ultimo && r.length > 1 ? (UTIL - total) / (r.length - 1) : espacioAncho;
      let x = M;
      for (const w of r) { pagina.drawText(w.p, { x, y, font: w.f, size: tamano, color: TINTA }); x += w.a + hueco; }
    });
  };

  if (logo) {
    const t = encajar(logo, 30 * MM, 18 * MM);
    pagina.drawImage(logo, { x: (ANCHO - t.width) / 2, y: y - t.height, width: t.width, height: t.height });
    y -= t.height + 6;
  }
  y -= 14; centrado(doc.titulo, { fuente: negrita, tamano: 15 });
  y -= 16; centrado(doc.subtitulo, { tamano: 11, color: GRIS });
  y -= 6;
  parrafo(doc.intro);
  doc.clausulas.forEach(([titulo, cuerpo], i) => {
    y -= 6;
    parrafo(cuerpo, { titulo: `${ORDINALES[i]}.- (${titulo}).` });
  });
  y -= 10;
  parrafo(`En ${o.ciudad_firma || d.ciudad?.split(' - ')[0] || BLANCO}, a ${fechaLarga(o.fecha_firma || new Date().toLocaleDateString('en-CA', { timeZone: 'America/La_Paz' }))}.`);

  // Firmas
  espacio(110);
  y -= 80;
  const largo = UTIL / 2 - 20;
  const nombres = [o.firmante || '', d.nombre];
  doc.firmas.forEach((rol, k) => {
    const x = M + k * (UTIL / 2 + 20);
    pagina.drawLine({ start: { x, y }, end: { x: x + largo, y }, thickness: 0.6, color: TINTA });
    const yy = y;
    y = yy - 13; escribir(nombres[k] || ' ', x, { tamano: 10 });
    y = yy - 26; escribir(rol, x, { fuente: negrita, tamano: 10 });
    y = yy;
  });

  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    const t = `${doc.titulo} · ${d.nombre} · Hoja ${i + 1} de ${paginas.length}`;
    p.drawText(texto(t), { x: M, y: M / 2, size: 8, font: normal, color: GRIS });
  });
  return pdf.save();
};
