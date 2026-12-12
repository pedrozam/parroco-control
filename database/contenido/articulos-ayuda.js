// Base inicial de artículos de ayuda (2026-12-04), escrita a partir de las funciones del sistema. La carga la migración
// 1842900000000_articulos-de-ayuda; soporte los edita, archiva o amplía después en Atención › Artículos de ayuda.
// Formato del contenido (PcTextoLegal): "# " es un título, "- " un punto de una lista y una línea en blanco separa párrafos.
// Campos: m = códigos de MODULO_AYUDA (deciden en qué pantallas se ofrece), pub = se ve en el Centro de ayuda público
// (y también con sesión), perf = perfiles que lo ven con sesión (vacío: todos). Los perfiles propios de una parroquia
// no son perfiles del sistema, por eso los artículos de la parroquia van sin perfiles y se filtran por módulo.
// Sin precios: pueden cambiar.

const EMPRESA = ['SUPERADMIN', 'SOPORTE'];

export const ARTICULOS = [
  // ------------------------------------------------------------------ Portal y público
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: '¿Qué es Párroco Control y qué puede hacer mi parroquia con él?',
    r: 'Una plataforma web hecha en Bolivia para llevar en orden los libros, sacramentos, Misas, economía y bienes de la parroquia, desde la computadora o el celular.',
    c: `Párroco Control reúne en un solo lugar la administración de la parroquia: las solicitudes y los libros de sacramentos con sus certificados, la programación de Misas e intenciones, el clero, la catequesis, la contabilidad con sus cierres y reportes, los bienes, el personal, los grupos, las campañas y la página web de cada parroquia.

# Cómo está organizado
- Módulos: cada parroquia usa los módulos de su plan. El plan base cubre lo esencial (feligreses, sacramentos, Misas e intenciones, cobros y comunión a domicilio) y se pueden agregar módulos adicionales.
- Perfiles: párroco, secretaría, contador, vicario, diácono, sacristán y otros. Cada uno ve sólo lo que le corresponde.
- Varias parroquias: un párroco con varias parroquias a su cargo las administra desde la misma cuenta.

# Dónde funciona
En cualquier navegador, sin instalar programas. También hay una app para Android y se puede instalar en la computadora o agregar al inicio del iPhone (vea el artículo «Instalar la app en el celular o la computadora»).

# Seguridad de los datos
Los nombres y documentos de las personas se guardan cifrados con una clave propia de cada parroquia, y cada parroquia ve sólo su información.

Para conocer más, abra «Qué es Párroco Control» en el portal o escríbanos con el botón de soporte.`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Cómo solicitar el acceso para una parroquia o un movimiento',
    r: 'Pasos para registrar su parroquia o movimiento desde el portal: elegir el plan, completar los datos, confirmar el correo y aceptar el contrato.',
    c: `El registro se hace desde el portal, sin ir a ninguna oficina.

# Pasos
- En el portal pulse «Solicitar» (en el celular está en la barra inferior).
- Elija el plan y, si lo necesita, los módulos adicionales.
- Complete los datos de la parroquia o del movimiento y los suyos como responsable.
- Escriba el código que le enviamos a su correo para confirmarlo.
- Cree su contraseña o, si ya tiene una cuenta de Párroco Control, use la misma.
- Lea y acepte el contrato en línea.

# Después del registro
- Al ingresar por primera vez, el párroco recibe un asistente de configuración con los pasos de cada módulo. Puede dejarlo para luego y continuar desde el menú.
- La suscripción, su vencimiento y los pagos se ven en Configuración › Suscripción.

# Tenga en cuenta
- Si el correo no llega, revise la carpeta de correo no deseado. Sólo vale el último código enviado.
- Si su parroquia ya está registrada por el párroco anterior, no la registre de nuevo: pídale que se la entregue (vea «Entregar la parroquia al nuevo párroco»).`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Cómo ingresar al sistema',
    r: 'Ingrese con su correo y contraseña de Párroco Control o con Google, y elija dónde va a trabajar si tiene acceso a varios lugares.',
    c: `# Ingresar
- Pulse «Ingresar» en la parte superior del portal o de la página de su parroquia.
- Escriba su correo electrónico y su contraseña.
- Si su cuenta tiene la verificación en dos pasos, escriba el código que le enviamos a su correo.

# Ingresar con Google
Si su cuenta ya fue creada con un correo de Google, puede ingresar con el botón de Google. Este botón no crea cuentas nuevas: primero alguien debe darle acceso (el párroco, el responsable del movimiento o la empresa).

# Si trabaja en varios lugares
Después de ingresar verá «¿Dónde va a trabajar?». Elija la parroquia o el movimiento. Puede cambiar de lugar más tarde desde el menú de su cuenta.

# Primer ingreso
Si le dieron una contraseña temporal, el sistema le pedirá cambiarla. Algunos perfiles deben aceptar un acuerdo de confidencialidad antes de continuar.

# Al cerrar sesión
Si trabaja en una parroquia, al cerrar sesión volverá a la página pública de su parroquia, y la app abrirá allí.`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Olvidé mi contraseña',
    r: 'Pida un enlace para crear una contraseña nueva desde la pantalla de ingreso.',
    c: `# Pasos
- En la pantalla de ingreso pulse «¿Olvidó su contraseña?».
- Escriba el correo de su cuenta y pulse «Enviar enlace».
- Abra el correo que le enviamos y pulse el enlace.
- Escriba la contraseña nueva dos veces y guarde.

# Tenga en cuenta
- El enlace vence después de un tiempo. Si venció, pida otro.
- Si no llega, revise el correo no deseado.
- Si su cuenta está bloqueada por varios intentos fallidos o ya no tiene acceso a ese correo, pida ayuda a su párroco o escríbanos con el botón de soporte: la empresa puede desbloquearla o corregir el correo.`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Verificación en dos pasos',
    r: 'Qué es, cómo activarla o desactivarla en Mi cuenta y qué hacer si no llega el código.',
    c: `La verificación en dos pasos pide, además de la contraseña, un código que le enviamos a su correo cada vez que ingresa. Así, aunque alguien conozca su contraseña, no puede entrar sin acceso a su correo.

# Activarla
- Abra Mi cuenta (menú de su usuario).
- En «Verificación en dos pasos» pulse activar, confirme su contraseña y escriba el código que le llega al correo.

# Tenga en cuenta
- Algunos perfiles la tienen obligatoria; en ese caso verá «Su perfil la exige» y no podrá desactivarla.
- Si el código no llega, revise el correo no deseado y pulse «Enviar otro código». Sólo vale el último código enviado.
- Si perdió el acceso a su correo, la empresa puede retirar los dos pasos después de verificar su identidad: escríbanos con el botón de soporte.`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Instalar la app en el celular o la computadora',
    r: 'Con el botón «Instalar» del portal o de la página de su parroquia: en Android se descarga la app, en computadora se instala desde el navegador y en iPhone se agrega al inicio.',
    c: `# Dónde está
El botón «Instalar» está en la portada del portal y en la página pública de cada parroquia.

# Según su equipo
- Android: descarga la app. Ábrala desde las descargas y permita la instalación si el teléfono lo pide. La app se actualiza sola.
- Windows o Mac: instala Párroco Control como una aplicación del navegador, con su propio ícono.
- iPhone o iPad: le explica cómo usar «Compartir › Agregar a inicio» en Safari.

# Sin conexión
Si no hay internet, la app lo avisa. Lo que guardó para Peregrinaciones sigue disponible sin conexión, protegido con un PIN (vea «Usar Peregrinaciones sin internet»).`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Cómo pedir ayuda a soporte',
    r: 'Use el botón de soporte del portal o abra un ticket desde Ayuda › Ayuda y soporte; le responderemos por correo y podrá seguir la conversación.',
    c: `# Si no tiene cuenta
- Pulse el botón de soporte del portal y escriba su consulta con su nombre y correo.
- Si hace falta seguimiento, la convertimos en un ticket y le llega por correo un enlace privado para ver las respuestas, responder y, al final, confirmar y calificar la atención.

# Si trabaja en una parroquia o un movimiento
- Abra Ayuda › Ayuda y soporte y busque primero en los artículos: muchas dudas se resuelven allí.
- Si no encuentra la respuesta, pulse «Nuevo ticket», elija el tema, describa lo que pasa y adjunte capturas si ayudan.
- Recibirá las respuestas por correo y en la misma pantalla.

# Cómo termina un ticket
- Cuando soporte lo marca como resuelto, pulse «Confirmar y calificar» o responda si el problema sigue: el ticket se reabre.
- Si no responde, se cierra solo después de unos días.

# Tenga en cuenta
- El párroco titular ve también los tickets que abrió su personal.
- También puede escribir por WhatsApp a las líneas de soporte que aparecen en el portal.`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Cómo pedir un sacramento a la parroquia por internet',
    r: 'En la página de la parroquia, en «Pedidos en línea», elija el sacramento, el templo, la fecha y la hora, y envíe su solicitud.',
    c: `Cada parroquia decide qué sacramentos se pueden pedir por internet y con cuánta anticipación.

# Pasos
- Abra la página de la parroquia (puede buscarla en el directorio de parroquias del portal).
- En «Pedidos en línea» pulse «Pedir un sacramento».
- Elija el sacramento, el templo, la fecha y la hora.
- Complete los datos que se piden y envíe la solicitud.

# Tenga en cuenta
- Si la hora ya está ocupada por una Misa, otro sacramento u otro pedido, el sistema lo avisa y no deja enviar: elija otra.
- Tampoco se puede pedir una hora en que ningún sacerdote de la parroquia está disponible: la página la muestra como «Sin sacerdote disponible».
- La fecha debe respetar la anticipación mínima y máxima que fijó la parroquia.
- Al elegir el sacramento, la página muestra los requisitos que debe llevar y si pide un curso o catequesis.
- La solicitud no es una confirmación: la secretaría la revisa, se comunica con usted y la confirma cuando presente los requisitos.`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Cómo reservar un cupo en la catequesis por internet',
    r: 'En la página de la parroquia, en «Requisitos para los sacramentos», elija el curso y el grupo, anote a las personas y envíe la reserva.',
    c: `Algunas parroquias publican en su página los requisitos de cada sacramento y los cursos o la catequesis que se deben pasar antes. Si el curso tiene inscripción abierta, puede reservar su cupo desde ahí.

# Pasos
- Abra la página de la parroquia y vaya a «Requisitos para los sacramentos».
- Abra el sacramento: verá los requisitos, el curso y los grupos con sus días, horas y lugares libres.
- Pulse «Reservar cupo» en el grupo que le convenga.
- Anote a cada persona que pasará el curso, por ejemplo los padres y los padrinos de un bautizo (hasta 6 por reserva).
- Complete sus datos de contacto y envíe la reserva.

# Tenga en cuenta
- Cada persona ocupa un lugar. Si el grupo tiene cupo, la página le dice cuántos lugares quedan.
- Por internet se reserva hasta el día en que empieza el curso. Después, comuníquese con la parroquia.
- Los lugares quedan apartados hasta que la secretaría confirme la reserva y los inscriba.`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Cómo anotar una intención de Misa por internet',
    r: 'Desde la página de la parroquia elija la Misa, anote una o varias intenciones con sus nombres y pague la ofrenda por QR o en la oficina.',
    c: `# Pasos
- En la página de la parroquia pulse «Anotar una intención».
- Elija el templo, la fecha y la Misa.
- Indique el tipo de intención (por ejemplo, difuntos, acción de gracias o salud), por quién se ofrece (un nombre por renglón) y, si quiere, el tiempo u ocasión.
- En una Misa que recibe varias intenciones puede pulsar «Agregar otro tipo de intención» para anotar, en el mismo pedido, intenciones de otro tipo con sus nombres.
- Pague la ofrenda:
- Por QR: escanee el código, pague desde su banco y anote el número de operación y el comprobante.
- En la oficina: la hora queda reservada hasta que pague.

# Tenga en cuenta
- La ofrenda es por cada nombre y la página muestra el total. En una Misa particular se anota una sola intención, con todos sus nombres.
- La intención queda como pedido por confirmar hasta que la secretaría la anota en la Misa.
- Si pide una Misa particular a una hora ocupada, el sistema lo avisa y no deja enviar.`,
  },
  {
    m: ['GENERAL', 'CAMPANAS'], pub: true, perf: [],
    t: 'Comprar entradas, rifas, comida o productos de una campaña parroquial',
    r: 'En la página de la parroquia, entre a la campaña, agregue al carrito, pague por QR con un solo comprobante y reciba sus tickets con código QR.',
    c: `# Pasos
- En la página de la parroquia, abra la sección «Campañas» y elija la campaña.
- Agregue al carrito lo que desee: entradas, números de rifa, comida o productos de la misma campaña.
- Escriba sus datos de comprador.
- Pague todo junto por QR y suba el comprobante.
- Guarde el enlace de su compra: allí verá cuándo se confirma el pago y podrá descargar sus tickets.

# Comida
- Elija el día y el horario de entrega, o «para llevar» con la hora en que recogerá.
- Si hay delivery, el costo por zona es estimado y se paga al recibir: no entra en el pago por QR.

# Tenga en cuenta
- Los tickets llevan un código QR que se escanea al ingresar o al recoger el pedido.
- Si compró números de rifa, verá los números en su compra y luego los ganadores.`,
  },
  {
    m: ['GENERAL', 'PEREGRINACIONES'], pub: true, perf: [],
    t: 'Cómo inscribirse en una peregrinación',
    r: 'Desde la página pública del viaje, complete la inscripción, pague la inscripción o la cuota y siga su viaje en «Mi peregrinación».',
    c: `# Pasos
- Abra el enlace del viaje que le compartieron, o búsquelo en la página de su parroquia.
- Revise el itinerario, las opciones y el plan de pagos.
- Pulse inscribirse y complete sus datos. Si elige una delegación, quedará registrado también en esa parroquia.
- Pague el monto de inscripción por QR y suba el comprobante, o pague en efectivo a quien organiza.
- Le llegará un correo con su acceso como participante.

# Después de inscribirse
En «Mi peregrinación» verá sus pagos y cuotas, los documentos que debe presentar, la ficha médica, las reuniones, su grupo de viaje y los avisos del viaje.

# Ayudas
Su familia o amigos pueden aportar a su viaje con el código de ayuda que le da el sistema (vea «Recibir ayudas para el viaje»).`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: 'Donar al proyecto Párroco Control',
    r: 'En la sección «Apoya este proyecto» del portal, pague con el QR, suba el comprobante y siga su donación con un enlace privado.',
    c: `# Pasos
- En el portal, abra la sección «Apoya este proyecto».
- Escanee el QR y pague desde su banco.
- Suba el comprobante. Su nombre y correo son opcionales.
- Si deja su correo, le enviamos un enlace privado para seguir la donación.

# Después
Cuando confirmamos el pago, emitimos una constancia numerada que puede descargar desde el enlace.

Las donaciones a una parroquia se hacen en la página de esa parroquia, no aquí.`,
  },
  {
    m: ['GENERAL'], pub: true, perf: [],
    t: '¿Cómo se protegen los datos de las personas?',
    r: 'Cifrado por parroquia, aislamiento entre parroquias, auditoría de cambios, respaldos y verificación en dos pasos.',
    c: `# Medidas principales
- Cifrado: nombres, documentos e intenciones se guardan cifrados con una clave propia de cada parroquia. El párroco puede rotarla cuando quiera.
- Aislamiento: cada parroquia ve sólo sus datos; la base de datos lo impone, no sólo la pantalla.
- Perfiles: cada usuario ve y hace sólo lo que su perfil permite, y el párroco ajusta esos permisos.
- Auditoría: los cambios e ingresos quedan registrados en una base separada con un sello encadenado que permite verificar que nadie los alteró.
- Respaldos diarios de la base y los archivos.
- Cuentas: verificación en dos pasos por correo y bloqueo tras varios intentos fallidos.

La política de privacidad completa está en el pie del portal.`,
  },

  // ------------------------------------------------------------------ Inicio y mi cuenta
  {
    m: ['GENERAL'], pub: false, perf: [],
    t: 'Moverse por el sistema: módulos, menú, buscador y barra inferior',
    r: 'Cómo elegir un módulo, buscar una opción en el menú y personalizar los accesos de la barra.',
    c: `# Módulos
El sistema se organiza en módulos (Sacramentos, Misas e intenciones, Contabilidad…). Al elegir un módulo, el menú muestra sólo sus opciones y se abre su Inicio, con los indicadores y accesos directos de ese módulo.

# Buscador del menú
Escriba lo que busca en el buscador del menú: primero aparecen las opciones del módulo actual y luego las de otros módulos. Al elegir una opción de otro módulo, el sistema pasa a ese módulo.

# Barra inferior
En el celular y en la computadora hay una barra inferior con accesos rápidos. Puede elegir qué accesos muestra en cada módulo; es una preferencia suya, no cambia la de los demás.

# Configuración
Parámetros, clasificadores, aranceles, suscripción y estadísticas están en Configuración, separados de los módulos de trabajo.

# Ayuda en cada pantalla
En Ayuda › Ayuda y soporte puede filtrar los artículos por módulo; cada pantalla ofrece primero los de su módulo.`,
  },
  {
    m: ['GENERAL'], pub: false, perf: [],
    t: 'Mi cuenta: datos, contraseña, Google y calendario',
    r: 'Qué puede cambiar en Mi cuenta: contraseña, verificación en dos pasos, ingreso con Google y la conexión con Google Calendar.',
    c: `Abra Mi cuenta desde el menú de su usuario.

# Qué puede hacer
- Cambiar contraseña: escriba la actual y la nueva dos veces. Al cambiarla se cierran sus sesiones en otros dispositivos.
- Verificación en dos pasos: actívela para recibir un código en su correo al ingresar.
- Ingreso con Google: vincule su cuenta de Google para ingresar con un clic.
- Mi calendario en Google: conecte Google Calendar para ver allí sus Misas, sacramentos e intenciones.

# Tenga en cuenta
Su correo es el dato con el que se recupera la cuenta. Si necesita cambiarlo, escriba a soporte.`,
  },
  {
    m: ['GENERAL'], pub: false, perf: [],
    t: 'Trabajar en varias parroquias o cambiar de lugar',
    r: 'Si tiene acceso a varias parroquias o movimientos, elija dónde trabajar al ingresar y cambie de lugar sin cerrar sesión.',
    c: `- Al ingresar verá «¿Dónde va a trabajar?» con los lugares a los que tiene acceso.
- Para cambiar después, use la opción de cambiar de lugar en el menú de su usuario.
- Cada parroquia tiene sus propios datos, perfiles y permisos: lo que ve en una no se mezcla con otra.

# Si no ve ningún lugar
Su usuario todavía no tiene acceso. Pida al párroco o al responsable que lo agregue en Usuarios y seguridad › Usuarios.

# Entregas de parroquia
Si otro párroco le entrega una parroquia, la verá en «Parroquias que le entregan» para aceptarla o rechazarla.`,
  },
  {
    m: ['GENERAL'], pub: false, perf: [],
    t: 'Avisos de la campana',
    r: 'Los avisos de Párroco Control llegan a la campana de la cabecera; algunos se abren solos y piden «Ya he leído».',
    c: `- La campana, junto al botón de tema claro u oscuro, muestra un número rojo con los avisos pendientes.
- Púlsela para leer los avisos vigentes cuando quiera.
- Algunos avisos se abren solos durante unos días y piden pulsar «Ya he leído»; después no vuelven a abrirse.
- Los avisos importantes también aparecen en el Inicio hasta que los marque como leídos y pueden llegar por correo.`,
  },
  {
    m: ['GENERAL'], pub: false, perf: [],
    t: 'Manuales y documentos en PDF',
    r: 'En Ayuda › Manuales y documentos están los manuales de sus perfiles, para ver en pantalla o descargar.',
    c: `- Abra Ayuda › Manuales y documentos.
- Verá los documentos de sus perfiles, ordenados por categoría. Use el buscador para encontrarlos por palabras.
- Pulse «Ver» para leerlo en la misma página o «Descargar» para guardarlo.

El párroco ve también los manuales de los perfiles de su personal, para orientarlos.`,
  },
  {
    m: ['GENERAL', 'PARROQUIA'], pub: false, perf: [],
    t: 'El asistente de configuración del párroco',
    r: 'Una guía paso a paso para dejar lista la parroquia: datos, templos, horarios, aranceles, usuarios y cada módulo contratado.',
    c: `Al ingresar por primera vez, el párroco recibe una bienvenida y un asistente con los pasos de cada módulo de su plan.

# Pasos habituales
- Datos de la parroquia y logotipo (Configuración › Parámetros).
- Templos y capillas.
- Horarios de misa y de oficina.
- Aranceles: aceptar la escala de la jurisdicción y fijar los montos.
- Libros de sacramentos.
- Usuarios del personal y sus perfiles.
- Cuentas y cajas de la contabilidad, si la contrató.

# Tenga en cuenta
Puede dejar el asistente para luego y continuarlo desde el menú. Cada paso lleva a la pantalla donde se hace.`,
  },
  {
    m: ['GENERAL'], pub: false, perf: [],
    t: 'Un formulario me pide un dato que está en otro módulo',
    r: 'Los datos que ya existen se eligen de una lista; si falta, use el enlace del formulario para agregarlo en su módulo.',
    c: `En Párroco Control los datos no se escriben dos veces: si una persona, un templo o un sacerdote ya están registrados, se eligen de una lista.

- Si no lo encuentra, escriba parte del nombre: la búsqueda no distingue acentos.
- Junto a los buscadores de personas hay un botón para agregar al feligrés sin salir del formulario.
- Si falta otro dato (un templo, una cuenta, un concepto de arancel), use el enlace del formulario que lleva a la pantalla donde se agrega.
- Al guardar con un feligrés elegido, sus datos de contacto se actualizan si los cambió. Un campo que deje vacío no borra lo guardado.`,
  },

  // ------------------------------------------------------------------ Feligreses
  {
    m: ['PERSONAS'], pub: false, perf: [],
    t: 'Registrar y buscar feligreses',
    r: 'Cómo agregar una persona, buscarla por nombre o documento y qué datos conviene completar.',
    c: `# Registrar
- Abra Feligreses › Feligreses y pulse el botón de agregar.
- Escriba nombres, apellidos y, si los tiene, documento de identidad, fecha de nacimiento y datos de contacto.
- Si ya existe una persona con un nombre parecido, el sistema lo avisa: revise antes de guardar para no duplicarla.

# Buscar
Escriba el nombre o el número de documento. Los nombres y documentos se guardan cifrados, pero la búsqueda funciona igual.

# Datos que se usan en otros módulos
Documento, sexo, nacimiento, estado civil, nacionalidad, domicilio y celular se usan en certificados, contratos y documentos. Si faltan, el formulario que los necesita los pide y los guarda en la ficha.

# Padres, padrinos y testigos
Al registrar un sacramento, padres, padrinos y testigos también quedan como feligreses; el padre y la madre completan la ficha de la persona.`,
  },
  {
    m: ['PERSONAS'], pub: false, perf: [],
    t: 'Posibles duplicados: fusionar dos fichas de la misma persona',
    r: 'El sistema detecta fichas que podrían ser la misma persona; el párroco las revisa y las fusiona, y la fusión se puede revertir.',
    c: `- Abra Feligreses › Posibles duplicados.
- Revise cada pareja: nombre, documento, fecha de nacimiento y sacramentos.
- Si son la misma persona, fusione: los sacramentos y registros de ambas fichas pasan a una.
- Si no lo son, descarte la sugerencia.

# Tenga en cuenta
- Sólo el párroco puede fusionar.
- La fusión se puede deshacer si se hizo por error.`,
  },
  {
    m: ['PERSONAS'], pub: false, perf: [],
    t: 'Dar de baja a un feligrés o eliminarlo',
    r: 'Dar de baja oculta a la persona de las listas sin perder su historia; eliminar la borra y sólo lo hace el párroco.',
    c: `# Dar de baja
Use «Dar de baja» cuando la persona ya no participa o se mudó. Su historia sacramental se conserva y puede «Dar de alta» cuando quiera.

# Eliminar
Eliminar borra el registro y sólo lo hace el párroco, con un motivo. Si la persona tiene sacramentos u otros registros, no se elimina y el sistema dice cuáles la usan. La copia queda en Configuración › Registros eliminados.

En casi todos los casos, lo correcto es dar de baja.`,
  },

  // ------------------------------------------------------------------ Sacramentos
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'De la solicitud a la partida: el camino de un sacramento',
    r: 'Un sacramento pasa por solicitud, programación, celebración y registro de la partida en el libro.',
    c: `Abra Sacramentos › Partidas y solicitudes.

# Estados
- Solicitado: se pulsa «Nueva solicitud», se elige el sacramento, la persona, padres y padrinos o testigos.
- Programado: se fija fecha, hora, templo y celebrante. Puede celebrarse dentro de una Misa; si la Misa cambia de fecha, hora o templo, el sacramento la sigue.
- Celebrado: después de la celebración se marca como celebrado.
- Registrado: se pulsa «Registrar partida» y se anota el libro, la página y el número. Desde ese momento se pueden emitir certificados.
- Anulado: si no se realizó.

# Choques de horario
Si el templo o el celebrante ya tienen una Misa o un sacramento a esa hora, el sistema lo avisa.

# Cobro
Si el sacramento tiene arancel, se cobra desde el mismo registro con «Registrar cobro» (vea «Registrar un cobro»).

# Partidas antiguas
Para pasar al sistema una partida que ya está en un libro, regístrela directamente con sus datos de libro, página y número, o impórtela desde Excel.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'Sacramentos de emergencia',
    r: 'Cómo registrar un bautismo o unción de emergencia, y por qué vicario y diácono sólo pueden registrar estos.',
    c: `- Al crear la solicitud, marque «Es de emergencia».
- Complete lo que sepa: la persona, el lugar y quién lo celebró.
- Luego la secretaría o el párroco completan los datos y registran la partida.

# Tenga en cuenta
- Vicario y diácono registran sólo sacramentos de emergencia, salvo que el párroco les dé más permisos en Usuarios y seguridad › Perfiles.
- Un certificado emitido con formato de emergencia se reimprime con ese mismo formato.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'Libros de sacramentos',
    r: 'Cree los libros de cada sacramento con su numeración para que las partidas tengan libro, página y número.',
    c: `- Abra Sacramentos › Libros y pulse «Nuevo libro».
- Elija el sacramento, el número o nombre del libro, y desde qué fecha se usa.
- Las partidas que registre se ubican en el libro con su página y número.

# Libros antiguos
Si va a cargar partidas antiguas, cree primero el libro y luego impórtelas con la plantilla de Excel o pida la transcripción.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'Emitir e imprimir un certificado de sacramento',
    r: 'Desde una partida registrada se genera el certificado, se elige el formato y el firmante, y se imprime en PDF.',
    c: `# Pasos
- Busque la partida en Sacramentos › Partidas y solicitudes, o abra Sacramentos › Certificados.
- Pulse generar certificado. Indique quién lo solicita, la fecha de emisión y el firmante.
- Si la parroquia usa el formulario del Arzobispado, anote el número impreso en el formulario; si no, el sistema numera.
- Elija el formato entre las plantillas del sacramento y pulse «Imprimir certificado».

# Cobro
Si el certificado tiene arancel, cóbrelo en el mismo formulario.

# Tenga en cuenta
- Sólo se emiten certificados de partidas registradas en el libro.
- El historial de certificados emitidos queda en la partida.
- Una partida provisional se puede usar mientras se completa el registro, si el sacramento lo permite.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'Plantillas de certificados',
    r: 'Ajuste el texto y el diseño de los certificados de cada sacramento, con los datos que se completan solos.',
    c: `- Abra Sacramentos › Plantillas.
- Elija el sacramento y el formato.
- Edite el texto. Los datos de la partida (nombres, fechas, libro, página, número, padres, padrinos, celebrante) se insertan como campos que se completan al imprimir.
- Guarde y pruebe imprimiendo un certificado.

El logotipo de la parroquia, que se sube en Configuración › Parámetros, aparece en los certificados.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'Importar partidas desde Excel y exportar los libros',
    r: 'Descargue la plantilla del sacramento, llénela, impórtela y revise las filas rechazadas; exporte los libros a Excel cuando lo necesite.',
    c: `# Importar
- Abra Sacramentos › Importar y exportar.
- Elija el sacramento y el libro, y pulse «Descargar plantilla».
- Llene una fila por partida sin cambiar las columnas.
- Pulse «Importar» y elija el archivo.
- Si hay filas con errores, pulse «Descargar filas rechazadas»: el archivo dice qué falló en cada una. Corríjalas e impórtelas de nuevo.

# Personas
Si una fila trae el número de documento de una persona ya registrada, la partida se vincula a ella; si no, se crea el feligrés.

# Exportar
Elija el libro y pulse «Exportar». Cada exportación queda registrada en la auditoría.`,
  },
  {
    m: ['SACRAMENTOS', 'PARROQUIA'], pub: false, perf: [],
    t: 'Pedir la transcripción de libros antiguos',
    r: 'La empresa transcribe sus libros manuscritos al sistema: cotización por tramos, acceso temporal del operador y pago por lo transcrito.',
    c: `# Pedir
- Abra Sacramentos › Transcripción de libros y pulse «Solicitar».
- Elija los libros que ya existen en el sistema y la cantidad aproximada de partidas.
- Recibirá la cotización según los tramos de la tarifa.

# Durante el trabajo
- Un operador de la empresa recibe acceso temporal sólo a la transcripción de su parroquia.
- El párroco puede suspender ese acceso cuando quiera.

# Pago
- Se paga por lo transcrito, desde que el trabajo concluye hasta el cobro de la siguiente mensualidad, cuando se suma a ella.
- Puede pedir pagarlo en cuotas; la empresa lo aprueba.
- Si no se paga, a los 15 días de vencido el plazo se suspende el acceso a los libros transcritos. Antes llegan avisos por correo.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: ['OPERADOR_TRANSCRIPCION', 'TRANSCRIPTOR'],
    t: 'Transcribir partidas (operadores de transcripción)',
    r: 'Cómo ver sus trabajos y transcribir las partidas de cada libro.',
    c: `- Abra Mis trabajos para ver los trabajos en curso de cada parroquia.
- Pulse «Transcribir» en el trabajo: se abre la parroquia con el libro asignado.
- Pulse «Transcribir partida», complete los datos tal como están en el libro y guarde.
- El avance se cuenta por partida transcrita.

# Tenga en cuenta
- Sólo ve los libros de sus trabajos y mientras su acceso esté vigente.
- El párroco puede suspender el acceso en cualquier momento.
- Copie los datos tal cual; si algo no se lee, use la observación de la partida.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'Clero de la parroquia y acceso al sistema',
    r: 'Registre a los sacerdotes y diáconos, búsquelos en el directorio y deles acceso con su correo.',
    c: `# Agregar
- Abra Clero › Clero.
- Use «Buscar en el directorio» para encontrar sacerdotes que ya están en Párroco Control, o «Agregar» para registrar uno nuevo.

# Dar acceso
En la ficha, en «Acceso al sistema y Google Calendar», escriba el correo y marque la casilla para crear su usuario. El párroco, vicario o diácono verá su agenda en todas las parroquias donde celebra.

# Datos para documentos
La cédula del clero se usa cuando firma contratos o certificados de trabajo.

# Tenga en cuenta
Al dar acceso a un usuario con perfil de párroco, vicario o diácono, queda registrado en el clero automáticamente.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'Catequesis: cursos, grupos, asistencia y aprobación',
    r: 'Cree cursos por sacramento, forme grupos con días y responsables, tome asistencia y apruebe según el porcentaje.',
    c: `# Curso
- Abra Catequesis › Catequesis y pulse «Nuevo curso».
- Elija el sacramento y las fechas.

# Grupos
- En el curso pulse «Agregar grupo».
- Indique los días de la semana (pueden ser varios) y el horario.
- Elija responsables: pueden ser usuarios, feligreses o miembros de grupos parroquiales.
- Si quiere, indique un cupo: los inscritos y las reservas de la página lo ocupan. Vacío, no hay límite.

# Reservas desde la página
- Si el sacramento pide curso y el curso se muestra en la página (Sacramentos › Requisitos y preparación), los fieles reservan su cupo en un grupo hasta el día de inicio.
- Las reservas aparecen arriba en Catequesis. Pulse «Confirmar e inscribir», busque a cada persona en feligreses (o regístrela) y quedan inscritas.
- Si no corresponde, pulse «Descartar» e indique el motivo: los lugares quedan libres.

# Inscripción y asistencia
- Pulse «Inscribir» para agregar a los catequizandos.
- En cada sesión marque la asistencia. Use «Lista para imprimir» si la toma en papel.
- El botón de WhatsApp abre el chat con el responsable.

# Aprobación
Al final, quienes llegan al porcentaje de asistencia exigido quedan aprobados y pueden pasar a la solicitud del sacramento.`,
  },
  {
    m: ['SACRAMENTOS', 'WEB'], pub: false, perf: [],
    t: 'Requisitos y preparación de los sacramentos',
    r: 'Indique qué pide cada sacramento para solicitarlo, si pide curso o catequesis y qué se muestra en la página de la parroquia.',
    c: `Abra Sacramentos › Requisitos y preparación. Cada sacramento tiene su tarjeta; pulse «Configurar».

# Requisitos
- Marque «Pide presentar requisitos». El sistema carga requisitos sugeridos: revíselos, quite los que no pide y agregue los suyos.
- La sección agrupa los requisitos (por ejemplo «Padrinos casados» o «Novios»). El detalle es una aclaración opcional, como «Anotar el número de celular».
- Ordene los requisitos con las flechas. Con «Cargar los sugeridos» vuelve a la lista sugerida.

# Curso o catequesis
- Marque «Pide pasar un curso o catequesis» y descríbalo, por ejemplo cuándo y dónde se da.
- Con el módulo Catequesis, el sacramento se liga con sus cursos: al programarlo, el sistema avisa si la persona no aprobó la catequesis. Es la misma casilla de Catequesis › Requisitos.
- Sin el módulo Catequesis, el sistema recuerda al programar que el sacramento pide curso.

# En la página de la parroquia
- Marque «Mostrar los requisitos en la página web» o «Mostrar el curso en la página web»: aparecen en «Requisitos para los sacramentos».
- Si el sacramento se pide por la página, el pedido muestra los requisitos aunque no estén publicados, para que el fiel sepa qué llevar.
- Con el curso publicado y un curso abierto, el fiel reserva su cupo en un grupo hasta el día en que empieza.

# Al programar
Si el sacramento pide requisitos, el sistema recuerda revisar que se hayan presentado. Los avisos no impiden programar.`,
  },
  {
    m: ['SACRAMENTOS'], pub: false, perf: [],
    t: 'Comunión a domicilio: solicitudes, ministros y hoja semanal',
    r: 'Registre a los enfermos, asigne un ministro, envíe la lista semanal por WhatsApp o imprímala y marque cada visita.',
    c: `# Solicitud
- Abra Comunión a domicilio y pulse «Nueva solicitud».
- Elija al feligrés, la dirección, los días de visita y el sacerdote o ministro (uno por solicitud).

# Ministros
- Pulse «Agregar ministros» para elegir varios feligreses a la vez y sumarlos al grupo de ministros de la comunión.
- La lista de ministros junta al clero autorizado y a los miembros activos de los grupos de ministros.
- Sin el módulo Grupos sólo se puede elegir al clero.

# Semana
- Avance o retroceda con «Semana anterior» y «Semana siguiente».
- Envíe a cada ministro su lista por WhatsApp o pulse «Imprimir» para la hoja en PDF con casillas.

# Control de entrega
Si el párroco activa el control de entrega, cada visita se marca como entregada y queda quién y cuándo. Empieza apagado.`,
  },

  // ------------------------------------------------------------------ Misas e intenciones
  {
    m: ['MISAS'], pub: false, perf: [],
    t: 'Horarios de misa: programar las Misas automáticamente',
    r: 'Cargue los horarios fijos por templo y día; el sistema programa las Misas de los próximos meses y las extiende solo.',
    c: `- Abra Misas e intenciones › Horarios de misa y pulse «Nuevo horario».
- Elija el templo, la hora, los días de la semana (puede marcar varios a la vez) y la vigencia.
- Opcionalmente, elija el celebrante habitual; si no, se asigna en cada Misa.
- Al guardar, el sistema programa las Misas de los próximos meses y sigue extendiéndolas.

# Cambios
- Editar el horario cambia las Misas futuras que aún no tienen intenciones ni otros registros.
- Para quitar una sola Misa o toda la serie desde hoy, vea «Cancelar o eliminar Misas».

Los horarios aparecen en la página pública de la parroquia.`,
  },
  {
    m: ['MISAS'], pub: false, perf: [],
    t: 'Programar una Misa extraordinaria',
    r: 'Misas fuera del horario, con duración propia, en un templo o fuera de él.',
    c: `- Abra Misas e intenciones › Misas programadas y pulse «Programar misa».
- Elija el tipo de Misa, la fecha, la hora y la duración.
- Elija el templo, o marque «Fuera del templo» e indique la dirección y el enlace de Maps.
- Elija el celebrante.

# Choques
El sistema no deja programar si el celebrante o el templo ya están ocupados a esa hora.`,
  },
  {
    m: ['MISAS'], pub: false, perf: [],
    t: 'Asignar celebrantes y pedir a un sacerdote externo',
    r: 'Asigne celebrantes a mano o automáticamente por disponibilidad y equidad, e invite a sacerdotes externos cuando el clero está ocupado.',
    c: `# Asignación automática
- En Misas programadas pulse «Asignar celebrantes».
- El sistema propone a los sacerdotes libres, repartiendo las Misas con equidad y respetando la agenda de cada sacerdote (los tiempos en que no está disponible).
- Revise la propuesta y confirme.

# En una Misa
Abra la Misa y elija el celebrante, o pulse «Proponer» para que el sistema sugiera uno libre.

# Sacerdote externo
- «Invitar del directorio»: invita a un sacerdote que tiene cuenta; lo acepta desde Clero › Colaboraciones.
- «Pedir por WhatsApp»: abre un mensaje editable para un sacerdote sin cuenta; cuando confirme, márquelo a mano.
- Sólo si no aparece en ningún lado, escriba su nombre como celebrante externo.`,
  },
  {
    m: ['MISAS'], pub: false, perf: [],
    t: 'Registrar intenciones de Misa',
    r: 'Agregue una o varias intenciones a una Misa, cóbrelas con un solo recibo e imprímalas o envíelas al celebrante.',
    c: `# Pasos
- Abra la Misa en Misas e intenciones › Misas programadas.
- Pulse «Agregar intenciones».
- Por cada intención, elija el tipo (difuntos, salud, acción de gracias…) y escriba los nombres. Indique quién las pide.
- Al guardar, todas se cobran juntas con un solo recibo; la ofrenda sale de los aranceles.

# Para el celebrante
- «Imprimir intenciones»: hoja con el logotipo de la parroquia.
- «Enviar al celebrante por WhatsApp»: manda la lista al sacerdote.

# Pedidos desde la página
Las intenciones que piden los fieles por internet llegan como pedidos por confirmar: la secretaría las anota en la Misa (o programa la Misa particular) y cobra lo que se pague en oficina.

Las intenciones se guardan cifradas y también se ven en el calendario y en Google Calendar.`,
  },
  {
    m: ['MISAS'], pub: false, perf: [],
    t: 'Colecta de una Misa y Misa celebrada',
    r: 'Registre la colecta ordinaria de cada Misa y márquela como celebrada.',
    c: `- Abra la Misa y pulse «Registrar colecta». Escriba el monto: entra solo como ingreso en la contabilidad.
- Después de la celebración pulse «Marcar celebrada».

Las colectas especiales para la arquidiócesis se registran aparte (vea «Colectas especiales para la arquidiócesis»).`,
  },
  {
    m: ['MISAS'], pub: false, perf: [],
    t: 'Cancelar o eliminar Misas',
    r: 'Cancelar deja constancia; el párroco puede eliminar una sola Misa de un horario o toda la serie desde hoy.',
    c: `# Cancelar
Abra la Misa y pulse «Cancelar misa». Queda registrada como cancelada.

# Eliminar (sólo el párroco)
- Una sola Misa: el horario ya no vuelve a programar esa fecha.
- Toda la serie desde hoy: se eliminan las Misas futuras del horario; las que tienen intenciones u otros registros se conservan como Misas sueltas.

Lo eliminado queda con su motivo en Configuración › Registros eliminados.`,
  },
  {
    m: ['MISAS'], pub: false, perf: [],
    t: 'Mi agenda, colaboraciones y Google Calendar (clero)',
    r: 'El sacerdote ve sus celebraciones en todas sus parroquias, responde invitaciones y conecta su Google Calendar.',
    c: `# Mi agenda
Clero › Mi agenda muestra sus Misas, sacramentos e intenciones de dos semanas en todas las parroquias donde celebra.

# Compromisos y días no disponibles
En la misma pantalla, en «Mi disponibilidad», anote sus compromisos y los días u horas en que no atiende, una vez o repetidos (por ejemplo, todos los martes). Lo que anota usted rige en todas sus parroquias. Vea «Agenda del sacerdote: compromisos y días no disponibles».

# Colaboraciones
- En Clero › Colaboraciones verá las invitaciones de otras parroquias: pulse «Aceptar» o «No puedo».
- «Editar mi ficha» controla cómo aparece en el directorio de sacerdotes.

# Google Calendar y celular
Pulse «Conectar» en Mi agenda o en Mi cuenta para que sus celebraciones aparezcan en su Google Calendar y en su celular.`,
  },
  {
    m: ['MISAS'], pub: false, perf: [],
    t: 'Agenda del sacerdote: compromisos y días no disponibles',
    r: 'Cada sacerdote anota sus compromisos y los días u horas en que no atiende, una vez o repetidos; en ese tiempo no se le asignan Misas ni sacramentos.',
    c: `# Dónde se anota
- El sacerdote, con su usuario: Clero › Mi agenda › «Mi disponibilidad».
- El párroco o la secretaría, por cualquier sacerdote: Clero › Clero, abra la ficha del sacerdote y vaya a «Agenda».

# Qué se anota
- **No disponible:** días u horas en que no atiende. En ese tiempo no se le asignan Misas ni sacramentos, ni a mano ni de forma automática.
- **Compromiso:** algo que no es de la parroquia, como una reunión o una visita. Si marca «Me deja no disponible», bloquea igual; si no, solo se ve en el calendario.

# Cuándo
- **Una vez:** de una fecha a otra.
- **Cada semana:** los días que elija, por ejemplo todos los martes.
- **Cada mes:** un día del mes (el 15), o un día de una semana del mes (el primer lunes, el último viernes).
- Todo el día o de una hora a otra. Las repeticiones pueden tener fecha de fin o seguir sin fin.

# Tenga en cuenta
- No se puede guardar un tiempo no disponible que choque con Misas o sacramentos ya programados de ese sacerdote. Primero reasígnelos a otro celebrante o cámbielos de fecha.
- Lo que anota el propio sacerdote rige en todas las parroquias donde celebra; lo que anota la secretaría, solo en esa parroquia.
- El sacerdote puede marcar lo suyo como **privado**: los demás ven solo «Ocupado».
- Con «Mostrar en la página», la página de la parroquia lo publica junto al horario de oficina. Cuando ningún sacerdote de la parroquia está disponible, la página no deja pedir esa hora.`,
  },
  {
    m: ['PARROQUIA', 'MISAS'], pub: false, perf: [],
    t: 'Templos y capillas',
    r: 'Registre el templo principal y las capillas con su ubicación y fotos; se usan en Misas, sacramentos y la página pública.',
    c: `- Abra Misas e intenciones › Templos y capillas y pulse «Agregar».
- Escriba el nombre, la dirección y el enlace de ubicación.
- Marque cuál es el templo principal.
- Suba fotos: aparecen en la página pública con el botón «Cómo llegar».

Cada horario, Misa y sacramento se programa en un templo, y el sistema evita dos celebraciones a la vez en el mismo templo.`,
  },
  {
    m: ['PASTORAL', 'MISAS'], pub: false, perf: [],
    t: 'Calendario parroquial',
    r: 'Un calendario con Misas, sacramentos, intenciones y actividades pastorales, por día, semana o mes.',
    c: `- Abra Misas e intenciones › Calendario.
- Elija la vista y use «Anterior», «Hoy» y «Siguiente».
- Filtre por sacerdote para ver la agenda de uno solo.
- La capa «Agenda del clero» muestra los compromisos y los tiempos en que cada sacerdote no está disponible. Lo privado se ve como «Ocupado».
- Pulse una actividad para ver el detalle.

# En su celular
Use «Google Calendar y celular» para suscribir su calendario personal.`,
  },

  // ------------------------------------------------------------------ Cobros
  {
    m: ['COBROS', 'CONTABILIDAD'], pub: false, perf: [],
    t: 'Registrar un cobro',
    r: 'Los sacramentos, certificados, intenciones y otros servicios se cobran desde su propio registro, con monto según el arancel y recibo automático.',
    c: `# Desde el servicio
- En el sacramento, certificado o Misa, pulse «Registrar cobro».
- El monto sale de los aranceles de la parroquia.
- Elija el medio de pago (efectivo, QR o transferencia) y, si no es efectivo, el número de referencia o comprobante.
- Pulse «Cobrar». Se emite el recibo y puede imprimirlo.

# Otros servicios
Para conceptos que no van con un sacramento ni una intención (por ejemplo, alquiler de un salón), use «Cobrar otro servicio» en Contabilidad › Cobros.

# Montos distintos
- «Pedir otro monto» manda la solicitud al párroco, que la autoriza en Contabilidad › Ajustes y correcciones.
- «Exonerado por el párroco» registra el servicio sin cobro.
- Si un servicio no tiene monto en Aranceles, no se puede cobrar hasta que el párroco lo defina.

# Dónde va el dinero
El cobro entra solo en la caja de quien cobra y en la contabilidad.`,
  },
  {
    m: ['COBROS', 'CONTABILIDAD'], pub: false, perf: [],
    t: 'Corregir un cobro o pedir un monto distinto',
    r: 'Las correcciones de medio, referencia, monto o servicio emiten un recibo nuevo; las de días pasados necesitan autorización del párroco.',
    c: `- Abra el cobro y pulse «Corregir cobro» (o «Pedir corrección» si necesita autorización).
- Indique qué cambia y el motivo.
- Siempre se emite un recibo nuevo; el anterior queda anulado.

# Quién puede
- Del mismo día: párroco, secretaría o contador.
- De días pasados o de una caja ya arqueada: con autorización del párroco en Contabilidad › Ajustes y correcciones. Lo ya firmado en el arqueo no cambia.

# Tenga en cuenta
Los cobros anteriores a un reinicio de la contabilidad ya no se pueden corregir.`,
  },
  {
    m: ['COBROS', 'CONTABILIDAD'], pub: false, perf: [],
    t: 'Talonarios de recibos y sigla de la parroquia',
    r: 'Use talonarios automáticos o preimpresos; el número de recibo nunca se repite.',
    c: `- Abra Contabilidad › Talonarios.
- «Cambiar sigla» define la sigla que antecede al número de recibo.
- «Nuevo talonario»: elija automático (el sistema numera) o preimpreso (anote el rango de su talonario en papel).
- Con un talonario preimpreso, al cobrar se escribe el número del recibo de papel.

El Inicio avisa cuando a un talonario le quedan pocos números.`,
  },
  {
    m: ['COBROS', 'CONTABILIDAD'], pub: false, perf: [],
    t: 'Imprimir recibos: tamaños y datos',
    r: 'El recibo se imprime en carta, media carta o tamaño factura, con o sin firmas y con un QR a la página de la parroquia.',
    c: `- Al cobrar, pulse «Imprimir comprobante».
- Elija el tamaño: carta vertical u horizontal, media carta o tamaño factura, y si lleva firmas.
- El recibo muestra el logotipo de la parroquia, «Presentado a», «Registrado por» y un QR a la página pública.

El logotipo se sube en Configuración › Parámetros.`,
  },

  // ------------------------------------------------------------------ Contabilidad
  {
    m: ['CONTABILIDAD'], pub: false, perf: [],
    t: 'Primeros pasos en la contabilidad',
    r: 'Configure permisos, cuentas, categorías y centros de costo antes de registrar movimientos.',
    c: `# Orden recomendado
- Permisos (Contabilidad › Permisos): el párroco decide quién registra, quién aprueba y quién ve los reportes. Vicario y diácono se pueden habilitar.
- Cuentas (Contabilidad › Cuentas): cada persona que cobra tiene su caja; agregue las cuentas de banco con su saldo inicial y, si cobran por QR, márquelo.
- Categorías y centros de costo: ingresos y gastos con subcategorías, y centros de costo para separar campañas, grupos o actividades.

# Lo que entra solo
Cobros, colectas, pagos al clero, ventas de campañas y pagos de personal entran solos en la contabilidad y siguen a su documento: si se corrige el documento, se corrige el movimiento.`,
  },
  {
    m: ['CONTABILIDAD'], pub: false, perf: [],
    t: 'Registrar ingresos, gastos y transferencias',
    r: 'Cada movimiento lleva número correlativo, categoría, cuenta, comprobante en PDF y adjunto opcional.',
    c: `- Abra Contabilidad › Movimientos y pulse «Registrar».
- Elija el tipo: ingreso, gasto o transferencia entre cuentas.
- Elija la cuenta, la categoría, el centro de costo si corresponde, la fecha y el monto.
- Adjunte la factura o el respaldo (opcional) y guarde.
- Se genera el comprobante con su número, en PDF.

# Filtrar
Filtre por fechas, tipo, cuenta, categoría o centro de costo, y pulse «Ver» para el detalle.

# Tenga en cuenta
No se registran movimientos en meses cerrados.`,
  },
  {
    m: ['CONTABILIDAD'], pub: false, perf: [],
    t: 'Cajas y arqueo',
    r: 'Cada persona que cobra tiene una caja que se abre con el primer cobro; el arqueo cuenta billetes y monedas, verifica los QR y deja un reporte para firmar.',
    c: `# Cómo funciona la caja
- Se abre sola con el primer cobro y acumula efectivo, QR y transferencias.
- Los QR y transferencias se verifican aparte: quien cobra pulsa «Verificar» cuando confirma el pago en el banco.

# Arquear
- Abra Contabilidad › Cajas y arqueo y pulse «Arquear» en la caja.
- Cuente billetes y monedas. El sistema compara con el efectivo esperado y muestra sobrante o faltante.
- Indique qué pasa con el efectivo: se queda en la caja o pasa a otra cuenta.
- Pulse «Registrar arqueo» y descargue el «Reporte PDF» para firmar. También hay detalle en Excel con cada recibo.

# Cerrar la caja
El párroco decide cuándo cerrarla. Lo verificado por QR pasa a la cuenta de banco elegida.

# Dinero recibido
Si otra cuenta le entrega dinero, queda por confirmar y el párroco debe resolverlo antes de cerrar.`,
  },
  {
    m: ['CONTABILIDAD'], pub: false, perf: [],
    t: 'Cajitas de diezmo',
    r: 'Registre cada cajita por ubicación y anote lo que se recoge en cada apertura.',
    c: `- Abra Contabilidad › Cajitas de diezmo y pulse «Nueva cajita».
- Indique la ubicación (templo, capilla o lugar).
- Cada vez que se abre, pulse «Registrar apertura» con la fecha, la cuenta y el monto: entra como ingreso con su categoría.

Así puede ver cuánto aporta cada cajita en los reportes.`,
  },
  {
    m: ['CONTABILIDAD'], pub: false, perf: [],
    t: 'Conciliación de bancos',
    r: 'Compare los movimientos de cada cuenta de banco con el extracto y marque los conciliados.',
    c: `- Abra Contabilidad › Conciliación de bancos.
- Elija la cuenta de banco y pulse «Conciliar con un extracto».
- Indique la fecha y el saldo del extracto.
- Marque los movimientos que aparecen en el extracto. La diferencia debe llegar a cero.
- Guarde. Las conciliaciones anteriores quedan en «Conciliaciones».

Los movimientos conciliados ya no se pueden eliminar.`,
  },
  {
    m: ['CONTABILIDAD'], pub: false, perf: [],
    t: 'Cerrar el mes y reabrirlo',
    r: 'Los meses se cierran en orden; sólo el párroco reabre uno, con un código que llega a su correo.',
    c: `- Abra Contabilidad › Cierres de mes.
- Revise que las cajas estén arqueadas y los movimientos completos.
- Cierre el mes más antiguo abierto: se cierran en orden.

# Reabrir
Sólo el párroco puede reabrir un mes. Le enviamos un código a su correo para confirmarlo.

# Después del cierre
No se pueden registrar, corregir ni eliminar movimientos de un mes cerrado.`,
  },
  {
    m: ['CONTABILIDAD'], pub: false, perf: [],
    t: 'Reportes de la contabilidad',
    r: 'Balance, ingresos y gastos por categoría y centro de costo, por mes o año, en PDF y Excel.',
    c: `- Abra Contabilidad › Reportes.
- Elija el reporte, el año y el mes.
- Descárguelo en PDF para firmar o en Excel para trabajar.

Para gráficas a medida, use Configuración › Estadísticas.`,
  },
  {
    m: ['CONTABILIDAD'], pub: false, perf: [],
    t: 'Reiniciar la contabilidad',
    r: 'El párroco puede empezar la contabilidad de cero después de descargar un respaldo en Excel.',
    c: `Úselo sólo si los datos cargados no sirven (por ejemplo, después de una prueba).

- Abra Contabilidad › Reiniciar contabilidad.
- Lea «Qué se borra» y «Qué queda».
- Pulse «Descargar respaldo en Excel».
- Confirme y pulse «Continuar con el reinicio».

# Tenga en cuenta
- Sólo el párroco puede hacerlo.
- Los cobros anteriores al reinicio ya no se pueden corregir.`,
  },
  {
    m: ['ARQUIDIOCESIS', 'CONTABILIDAD'], pub: false, perf: [],
    t: 'Reportes a la arquidiócesis',
    r: 'Genere los reportes del período que pide la arquidiócesis con los datos ya registrados.',
    c: `- Abra Contabilidad › Arquidiócesis › Reportes.
- Elija el año, el mes o el período.
- Descargue el reporte: toma los sacramentos, colectas y movimientos registrados.`,
  },
  {
    m: ['ARQUIDIOCESIS', 'CONTABILIDAD'], pub: false, perf: [],
    t: 'Colectas especiales para la arquidiócesis',
    r: 'Registre las colectas que se reservan para la arquidiócesis y su entrega.',
    c: `- Abra Contabilidad › Arquidiócesis › Colectas especiales y pulse «Nueva colecta especial».
- Elija el tipo de colecta y las fechas en que se recoge.
- Lo recaudado queda reservado para entregar a la arquidiócesis; la lista muestra lo recaudado, lo entregado y lo que falta entregar.
- Al llevar el dinero, pulse «Entregar» y registre la entrega.`,
  },
  {
    m: ['ARQUIDIOCESIS', 'CONTABILIDAD'], pub: false, perf: [],
    t: 'Estipendio mensual del clero',
    r: 'El párroco fija el estipendio, el sistema liquida cada mes y se registran los pagos con líneas adicionales.',
    c: `- Abra Contabilidad › Arquidiócesis › Estipendio mensual.
- Pulse «Fijar monto» para definir el estipendio de cada sacerdote.
- Cada mes revise la liquidación y registre el pago. Puede agregar líneas adicionales (bonos, descuentos).
- El pago entra solo como gasto en la contabilidad.`,
  },

  // ------------------------------------------------------------------ Bienes
  {
    m: ['BIENES'], pub: false, perf: [],
    t: 'Inmuebles y ambientes',
    r: 'Registre los inmuebles de la parroquia con su situación legal, documentos, fotos y ambientes.',
    c: `- Abra Inmuebles y activos › Inmuebles y pulse «Nuevo inmueble».
- Escriba el nombre, la dirección, las superficies del terreno y construida, el estado de conservación y el enlace del mapa.
- Estado legal: titular del derecho, folio real o matrícula, código catastral y situación.
- Suba los documentos (escrituras, planos) y fotos.
- Agregue los ambientes (salones, oficinas, depósitos) con su capacidad y el grupo a cargo: se usan para ubicar activos y mejoras.`,
  },
  {
    m: ['BIENES'], pub: false, perf: [],
    t: 'Activos fijos',
    r: 'Inventario de los bienes muebles con su tipo, ubicación y estado.',
    c: `- Abra Inmuebles y activos › Activos fijos y pulse «Nuevo activo».
- Elija el tipo y escriba el nombre, la marca, el modelo, el número de serie o placa, la fecha de adquisición y el valor estimado.
- Indique dónde está (inmueble y ambiente) y su estado de conservación.
- Filtre por tipo o ubicación para hacer el inventario.
- Un activo que ya no se usa se da de baja con motivo; se puede reactivar.`,
  },
  {
    m: ['BIENES'], pub: false, perf: [],
    t: 'Mejoras y mantenimiento',
    r: 'Registre una obra o arreglo, compare cotizaciones y lleve los pagos.',
    c: `- Abra Inmuebles y activos › Mejoras y mantenimiento y pulse «Nueva mejora».
- Elija el inmueble y el ambiente, y describa el trabajo.
- Agregue las cotizaciones recibidas y elija la aprobada.
- Registre los pagos: entran como gastos en la contabilidad con su centro de costo.`,
  },

  // ------------------------------------------------------------------ Personal
  {
    m: ['PERSONAL'], pub: false, perf: [],
    t: 'Registrar al personal y su vínculo',
    r: 'Registre a cada persona con su vínculo (dependiente, eventual o voluntario), cargo, funciones, horario y pago.',
    c: `- Abra Personal › Personal y pulse «Nueva persona».
- Si la persona tiene usuario en el sistema, elíjalo: su ficha de feligrés sale de ahí. Si no, busque o agregue al feligrés.
- Elija el vínculo: trabajo dependiente, servicio eventual o servicio voluntario.
- Escriba el cargo y las funciones.
- Indique los días y el horario de trabajo (hasta dos turnos) y el pago por mes o por día.

# Avisos
Si el horario o el pago contradicen el vínculo (por ejemplo, un voluntario con jornada completa), el sistema lo avisa.`,
  },
  {
    m: ['PERSONAL'], pub: false, perf: [],
    t: 'Contratos y certificados de trabajo',
    r: 'Cada persona tiene su contrato y su certificado según el vínculo, sin líneas en blanco; se suben las copias firmadas.',
    c: `# Documento de respaldo
- Trabajo dependiente: contrato de trabajo con las cláusulas para su refrendo.
- Eventual: contrato de servicios eventuales.
- Voluntario: acuerdo de servicio voluntario.

# Certificado
Según el vínculo, certificado de trabajo, de trabajo eventual o de servicio voluntario, con el tiempo de servicio en presente o pasado según siga o se haya retirado. Puede incluir el horario, el pago y un texto propio del párroco.

# Datos que faltan
Los documentos no llevan líneas en blanco: si falta un dato (documento, nacimiento, estado civil, nacionalidad, domicilio, celular, cédula de quien firma), el formulario lo pide y lo guarda en su registro.

# Copias firmadas
Suba el escaneo firmado en la ficha; puede retirarlo y subir otro.`,
  },
  {
    m: ['PERSONAL'], pub: false, perf: [],
    t: 'Planillas de sueldos, beneficios y vacaciones',
    r: 'Genere la planilla del mes con los pagos de cada persona, beneficios sociales y vacaciones.',
    c: `- Abra Personal › Planillas de sueldos y pulse «Generar planilla».
- Elija el mes. El sistema calcula a cada persona según su pago mensual o diario y sus días de trabajo.
- Revise el detalle, agregue bonos o descuentos y guarde los cambios.
- Pulse «Pagar»: el pago entra en la contabilidad. Una planilla se puede anular con motivo.

# En la ficha de cada persona
- «Registrar vacaciones» y los beneficios sociales.
- «Registrar retiro» cuando deja de trabajar, y «Reincorporar» si vuelve.`,
  },
  {
    m: ['PERSONAL'], pub: false, perf: [],
    t: 'Turnos de limpieza y mantenimiento',
    r: 'Organice semanalmente quién limpia o cuida cada lugar.',
    c: `- Abra Personal › Turnos de limpieza y pulse «Nuevo turno».
- Elija la persona, el lugar, el día y el horario.
- Use «Semana anterior» y «Semana siguiente» para revisar o planificar.`,
  },

  // ------------------------------------------------------------------ Grupos, pastoral y campañas
  {
    m: ['GRUPOS'], pub: false, perf: [],
    t: 'Grupos parroquiales, miembros y servicios litúrgicos',
    r: 'Registre los grupos, sus miembros y responsables, y asígneles servicios en las Misas.',
    c: `- Abra Grupos parroquiales y pulse «Nuevo grupo».
- Elija el tipo (coro, monaguillos, ministros de la comunión, pastoral juvenil…).
- Agregue miembros y marque a los responsables.
- Asigne servicios litúrgicos en las Misas (coro, lecturas, monaguillos): aparecen en la Misa.

# Responsables de grupo
Los responsables pueden registrar feligreses para su grupo.

# Eliminar miembros
Se pueden eliminar miembros que se agregaron por error.`,
  },
  {
    m: ['PASTORAL'], pub: false, perf: [],
    t: 'Plan pastoral: objetivos y actividades',
    r: 'Organice el plan pastoral en objetivos con actividades, responsables y fechas, y márquelas como realizadas.',
    c: `- Abra Plan pastoral.
- Cree los objetivos del año.
- Agregue actividades con fecha, responsable y descripción. Aparecen en el calendario.
- Al terminar una actividad, márquela como «Realizada».

# Eliminar
El párroco puede eliminar actividades en cualquier estado; un objetivo se elimina cuando ya no tiene actividades.`,
  },
  {
    m: ['CAMPANAS'], pub: false, perf: [],
    t: 'Crear una campaña con meta y centro de costo',
    r: 'Cree una campaña para una kermés, rifa o colecta, con meta de dinero y centro de costo propio.',
    c: `- Abra Actividades y campañas › Campañas y pulse «Nueva campaña».
- Escriba el título, la descripción, las fechas y la meta.
- Cada campaña tiene su centro de costo: sus ingresos y gastos se separan en la contabilidad.
- Marque «Publicar en la página web de la parroquia» para que los fieles compren en línea.

El avance de la meta se ve en la lista de campañas.`,
  },
  {
    m: ['CAMPANAS'], pub: false, perf: [],
    t: 'Vender entradas, rifas, comida y productos en una campaña',
    r: 'Agregue a la venta lo que ofrece la campaña, venda en la parroquia o en línea, y lleve la lista de ventas.',
    c: `# Agregar a la venta
En la campaña pulse «Agregar a la venta» y elija el tipo:
- Entrada o rifa: con talonario automático o preimpreso (rango desde–hasta). Con preimpreso sólo se venden números del rango y se anota el número vendido.
- Comida: con categoría, fecha y horario de entrega, para llevar y delivery por zonas con costo estimado.
- Producto: adornos, artesanías y otros. Las categorías se amplían en Configuración › Clasificadores.

# Vender en la parroquia
- Pulse «Vender» y agregue líneas de la misma campaña a un solo pedido.
- Registre al comprador y el pago. Se emite un recibo con el número del ingreso en contabilidad, y los tickets.

# Lista de ventas
Cada oferta muestra sus ventas: por defecto las suyas; quien gestiona la campaña ve las de todos, con recibo y tickets para reimprimir.

# Ventas en línea
Los pedidos de la página pública llegan con su comprobante para confirmar el pago.`,
  },
  {
    m: ['CAMPANAS'], pub: false, perf: [],
    t: 'Escanear tickets y entregar pedidos',
    r: 'Al escanear un ticket se deja pasar al evento o se marca el pedido en proceso de entrega y entregado.',
    c: `- Escanee el QR del ticket con el celular: se abre «Control de ticket».
- Entrada: pulse «Dejar pasar». Un ticket ya usado lo avisa.
- Comida o producto: pulse «Marcar en proceso de entrega» y luego «Marcar todo el pedido como entregado». Un pedido de varios platos se marca entero con un solo ticket.`,
  },
  {
    m: ['CAMPANAS'], pub: false, perf: [],
    t: 'Rifas: premios y ganadores',
    r: 'Registre los premios de la rifa y, después del sorteo, los números ganadores.',
    c: `- Al agregar la rifa a la venta, use «Agregar premio» para cargar los premios en orden.
- Después del sorteo pulse «Registrar ganadores» y anote el número ganador de cada premio.
- Se avisa por correo a cada ganador y los números se publican en la página de la campaña.`,
  },
  {
    m: ['CAMPANAS'], pub: false, perf: [],
    t: 'Bolsa de profesionales',
    r: 'Una lista de feligreses que ofrecen su oficio o profesión para servir a la parroquia.',
    c: `- Abra Actividades y campañas › Bolsa de profesionales.
- Pulse «Agregar», elija al feligrés y su oficio.
- Busque por oficio o filtre por estado cuando necesite a alguien.`,
  },

  // ------------------------------------------------------------------ Peregrinaciones
  {
    m: ['PEREGRINACIONES'], pub: false, perf: [],
    t: 'Crear un viaje o peregrinación',
    r: 'Cree el viaje con sus destinos, itinerario, opciones, delegaciones, equipo y página pública de inscripción.',
    c: `- Abra Peregrinaciones y pulse «Nuevo viaje».
- Escriba el título, las fechas y los destinos (puede tener varios).
- Arme el itinerario día por día.
- Defina las opciones (por ejemplo, tipo de habitación) y las delegaciones de otras parroquias.
- Agregue al equipo: coordinación o agencia.
- Publique la página del viaje y comparta su enlace para que las personas se inscriban.

# Movimientos
Los movimientos de la Iglesia también organizan viajes sin depender de una parroquia; el servicio se cobra por participantes.`,
  },
  {
    m: ['PEREGRINACIONES'], pub: false, perf: [],
    t: 'Pagos de los participantes: cuotas, cuentas y reembolsos',
    r: 'Defina el plan de cuotas y la inscripción, cobre por QR o efectivo, registre traspasos y reembolse según la política.',
    c: `# Plan de pagos
Defina el monto de inscripción y el plan de cuotas con sus fechas. El sistema avisa a los participantes antes de cada cuota.

# Cuentas
Registre las cuentas del viaje con QR y efectivo. Cada participante tiene su cuenta con lo pagado y lo pendiente.

# Movimientos del viaje
El viaje lleva una contabilidad simplificada: pagos recibidos, gastos y traspasos entre cuentas.

# Reembolsos
Según la política del viaje; sólo se devuelve lo que pagó el participante, no las ayudas recibidas.`,
  },
  {
    m: ['PEREGRINACIONES'], pub: false, perf: [],
    t: 'Documentos, ficha médica y reuniones del viaje',
    r: 'Pida los documentos según cada persona, revise la ficha médica cifrada y registre las reuniones con asistencia y acuerdos.',
    c: `# Documentos
Defina los documentos requeridos (por edad, nacionalidad u otras condiciones). Los participantes los suben y el equipo los revisa; el sistema avisa lo que falta.

# Ficha médica
Cada participante llena su ficha médica, que se guarda cifrada y se reutiliza en otros viajes, más las preguntas propias del viaje.

# Reuniones
Registre las reuniones con su asistencia y los acuerdos. Pueden ser de todo el viaje o de un grupo.`,
  },
  {
    m: ['PEREGRINACIONES'], pub: false, perf: [],
    t: 'Recibir ayudas para el viaje: códigos, becas y fondo común',
    r: 'Los participantes reciben ayudas por código, el equipo asigna becas y el fondo común, y las actividades se reparten.',
    c: `- Código de ayuda: el participante comparte su código y cualquiera aporta por QR con comprobante. Hay un tope; lo que lo supera queda como excedente para decidir.
- Becas y fondo común: el equipo los asigna a los participantes.
- Actividades: lo recaudado en una actividad (por ejemplo, una venta) se reparte entre los participantes.
- Todo se abona en la cuenta del participante.

Si se anula una ayuda, vuelve como excedente por decidir.`,
  },
  {
    m: ['PEREGRINACIONES'], pub: false, perf: [],
    t: 'Logística: transporte, hospedaje, grupos y pasar lista',
    r: 'Organice transporte y hospedaje, forme grupos con coordinadores, pase lista y saque reportes.',
    c: `- Transporte y hospedaje: registre buses, vuelos, hoteles y casas de acogida, y asigne a los participantes.
- Grupos de viaje: forme grupos con sus coordinadores.
- Pasar lista: el coordinador abre su grupo y marca quién está, también sin internet.
- Encargos: tareas asignadas al grupo.
- Reportes: listas en PDF y Excel para la agencia, el hotel o el bus.

El viaje puede mostrarse como aviso en la página de la parroquia.`,
  },
  {
    m: ['PEREGRINACIONES'], pub: false, perf: [],
    t: 'Usar Peregrinaciones sin internet',
    r: 'Guarde los datos del viaje en el celular, protegidos con un PIN, para pasar lista y consultar sin conexión.',
    c: `- Con internet, abra el viaje y guarde los datos para usar sin conexión. Elija un PIN.
- Sin internet, abra «Mis viajes sin internet» y escriba su PIN.
- Puede ver participantes, grupos e itinerario, y pasar lista.
- Al volver la conexión, lo registrado se envía.

Los datos guardados en el celular quedan cifrados con su PIN.`,
  },
  {
    m: ['PEREGRINACIONES'], pub: false, perf: [],
    t: 'Mi peregrinación (participantes)',
    r: 'Lo que ve el participante: pagos, documentos, ficha médica, reuniones, grupo y avisos.',
    c: `Abra Mi peregrinación.

- Pagos: cuotas pagadas y pendientes, y cómo pagar por QR.
- Documentos: suba lo que le piden y vea si fue aprobado.
- Ficha médica: llénela una vez; se reutiliza en otros viajes.
- Reuniones y avisos del viaje.
- Su grupo y su coordinador.
- Su código de ayuda para que otros aporten a su viaje.`,
  },

  // ------------------------------------------------------------------ Página web
  {
    m: ['WEB'], pub: false, perf: [],
    t: 'La página pública de la parroquia',
    r: 'Edite la portada, horarios, templos, avisos, fotos, redes, donaciones y pedidos en línea de la página de su parroquia.',
    c: `Abra Página web parroquial › Página web. Cada sección se edita por separado; el enlace de abrir muestra la página como la ven los fieles.

# Secciones
- Nuestra parroquia: presentación e historia.
- Horarios de misa y oficina: salen de los horarios cargados.
- Templos con fotos y «Cómo llegar».
- Avisos parroquiales con imagen ampliable y días de publicación.
- Próximas actividades de la parroquia.
- Campañas y peregrinaciones abiertas.
- Donaciones por QR.
- Redes sociales con el nombre de la cuenta y publicaciones con vigencia.
- Pedidos en línea: sacramentos e intenciones.

# Afiche
La empresa puede generar un afiche de la parroquia con su QR para imprimir.`,
  },
  {
    m: ['WEB'], pub: false, perf: [],
    t: 'Fotos y galerías de la página parroquial',
    r: 'Suba hasta 12 fotos de la parroquia y galerías de eventos de hasta 40 fotos, publicadas hasta un año.',
    c: `- Fotos de la parroquia: hasta 12. La portada muestra una al azar en cada visita.
- Galerías de eventos: hasta 40 fotos cada una, con fecha de fin obligatoria de hasta un año. A los 30 días de terminar se borran.
- Fotos de templos: se suben en Misas e intenciones › Templos y capillas.`,
  },
  {
    m: ['WEB'], pub: false, perf: [],
    t: 'Habilitar pedidos de sacramentos e intenciones en la página',
    r: 'El párroco elige qué sacramentos se piden en línea y con qué anticipación; la secretaría atiende los pedidos.',
    c: `- En Página web, sección de pedidos en línea, habilite cada sacramento con su anticipación mínima y máxima.
- Habilite las intenciones y elija las cuentas con QR para la ofrenda.

# Atender pedidos
- Los pedidos de sacramento llegan como solicitudes para revisar.
- Las intenciones llegan por confirmar: la secretaría las anota en la Misa o programa la Misa particular, y cobra si se paga en oficina.
- La hora pedida queda bloqueada para que nadie más la tome.`,
  },
  {
    m: ['WEB'], pub: false, perf: [],
    t: 'Donaciones a la parroquia por QR',
    r: 'Elija las cuentas de banco que se muestran para donar en la página de la parroquia.',
    c: `- En Página web, sección Donaciones, elija las cuentas para donaciones. Se muestran en la página con su QR.
- Si no elige ninguna, la tarjeta de donaciones no aparece.
- Las donaciones llegan directamente a la cuenta: regístrelas como ingreso en Contabilidad › Movimientos y concilie el banco.`,
  },

  // ------------------------------------------------------------------ Mi parroquia: usuarios, seguridad y configuración
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Agregar usuarios del personal',
    r: 'Dé acceso a secretaría, contador, sacristán y otros con su correo y uno o varios perfiles.',
    c: `- Abra Usuarios y seguridad › Usuarios y pulse «Agregar».
- Escriba el correo, nombres y apellidos, y elija uno o varios perfiles.
- La persona recibe un correo de bienvenida. Si el correo falla, verá una vez la contraseña temporal para entregársela.

# Editar
El párroco (o el administrador parroquial) edita los datos y perfiles de cada usuario, o le quita el acceso.

# Límite del plan
Si llega al límite de usuarios del plan, el párroco titular puede agregar más: antes de guardar ve la mensualidad nueva y la confirma; rige desde el próximo período.

# Clero
Al dar perfil de párroco, vicario o diácono, la persona queda en el clero.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Perfiles y permisos de la parroquia',
    r: 'Ajuste qué puede hacer cada perfil, cree perfiles propios y limite los servicios que atiende cada uno.',
    c: `- Abra Usuarios y seguridad › Perfiles.
- Elija un perfil y marque por módulo qué puede hacer.
- «Nuevo perfil» crea uno propio (por ejemplo, Tesorería).
- Servicios que atiende: elija los sacramentos, las intenciones o los conceptos de arancel que el perfil puede registrar, cobrar y consultar. Si no elige ninguno, atiende todos.

# Tenga en cuenta
- Los cambios rigen sólo en su parroquia.
- Puede restablecer un perfil a su configuración inicial.
- Un usuario con varios perfiles suma los permisos de todos.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Clave de cifrado de la parroquia',
    r: 'Los datos personales se cifran con una clave propia de la parroquia; el párroco puede rotarla.',
    c: `- Abra Usuarios y seguridad › Clave de cifrado.
- Pulse rotar y confirme.
- El sistema genera una clave nueva y recifra todos los registros automáticamente. Puede seguir trabajando mientras tanto.
- La clave anterior se destruye: nadie la escribe ni la conoce.

# Cuándo rotarla
Si sospecha un acceso indebido o cambia el personal de confianza.

Sólo el párroco puede rotar la clave.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Auditoría de la parroquia',
    r: 'El párroco ve quién hizo cada cambio y quién ingresó, con filtros, y puede verificar que la auditoría no fue alterada.',
    c: `- Abra Usuarios y seguridad › Auditoría.
- Filtre por fecha, usuario, módulo o tipo de cambio.
- Cada registro muestra qué cambió, antes y después.
- «Verificar integridad» comprueba el sello encadenado: confirma que nadie modificó ni borró registros.

Los registros se conservan 2 años.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Parámetros, logotipo y horario de oficina',
    r: 'Datos de la parroquia, logotipo para recibos y certificados, horario de oficina y redes sociales.',
    c: `- Abra Configuración › Parámetros.
- Datos de la parroquia: nombre, dirección, teléfono y correo.
- Logotipo: aparece en recibos, certificados y la hoja de intenciones.
- Horario de oficina: se carga para varios días a la vez y se muestra en la página.
- Redes sociales: en su propio formulario.
- Tipos de sacramento: el párroco decide si cada uno cobra arancel.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Aranceles: escala de la jurisdicción y conceptos propios',
    r: 'Acepte la escala de ofrendas de su jurisdicción, ajuste los montos y cree conceptos propios.',
    c: `- Abra Configuración › Aranceles.
- Revise la escala de la jurisdicción y pulse «Aceptar escala».
- Ajuste los montos que correspondan.
- Conceptos propios: agregue lo que la parroquia cobra aparte (alquiler de salón, certificaciones especiales). Se cobran con «Cobrar otro servicio».

Un servicio sin monto no se puede cobrar.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Clasificadores de la parroquia',
    r: 'Agregue valores propios a las listas del sistema, como categorías de productos o tipos de grupo.',
    c: `- Abra Configuración › Clasificadores.
- Elija la lista y pulse «Agregar valor».

Sólo algunas listas aceptan valores propios; los valores que usa el sistema no se cambian.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Suscripción: plan, pagos, vencimiento y más parroquias',
    r: 'Vea su plan, pague la mensualidad con QR, cambie de plan, agregue parroquias y sepa qué pasa al vencer.',
    c: `Abra Configuración › Suscripción. La suscripción es del párroco titular.

# Pagar
Pague por QR y suba el comprobante. Puede pedir pagar en cuotas. Al confirmar el pago se emite la factura.

# Vencimiento
- Antes del vencimiento llegan recordatorios por correo, y el Inicio muestra la fecha de bloqueo.
- Al vencer hay días de gracia.
- Después, la parroquia queda en modo sólo consulta: puede ver sus datos y pedir ayuda, pero no registrar.

# Cambiar plan
Agregue módulos o amplíe la cantidad de parroquias en «Cambiar plan». Luego registre las parroquias con «Agregar parroquia». La mensualidad nueva rige desde el próximo período.

# Servicios extra
La transcripción y otros servicios se pagan hasta la siguiente mensualidad o en cuotas aprobadas.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Entregar la parroquia al nuevo párroco',
    r: 'Cuando cambia el párroco, se entrega la parroquia con un acta y todos sus datos pasan a la suscripción del nuevo párroco.',
    c: `- Abra Configuración › Entrega de parroquia.
- Antes de entregar, descargue lo que quiera conservar: libros en Excel, reportes contables y reportes a la arquidiócesis.
- Pulse «Iniciar entrega», escriba los nombres y el correo del nuevo párroco y las observaciones para el acta.
- El nuevo párroco recibe un correo para revisar el acta y aceptar. Si no tiene cuenta, se le crea.

# Qué pasa al aceptar
- La parroquia pasa a la suscripción del nuevo párroco con todos sus datos, y usted deja de tener acceso.
- Secretaría, contador y demás usuarios siguen con su acceso; el nuevo párroco decide.
- Los feligreses que comparte con sus otras parroquias quedan copiados en cada una.
- El tiempo pagado sigue a su favor para otra parroquia, o se le devuelve si lo pide.

Puede cancelar la entrega mientras no sea aceptada.`,
  },
  {
    m: ['PARROQUIA', 'EMPRESA'], pub: false, perf: [],
    t: 'Estadísticas y gráficas',
    r: 'Arme gráficas con filtros, elija qué medir y cómo agrupar, y descárguelas como imagen o Excel.',
    c: `- Abra Configuración › Estadísticas.
- Elija el reporte y «Qué medir».
- Elija «Graficar por» y el tipo de gráfica.
- Agregue filtros y el rango de fechas, y pulse «Aplicar».
- «Descargar imagen» o «Copiar imagen» para usarla en un informe; también puede descargar los datos en Excel.`,
  },
  {
    m: ['PARROQUIA'], pub: false, perf: [],
    t: 'Eliminar registros y registros eliminados',
    r: 'El párroco puede eliminar registros de cualquier módulo con motivo; la copia queda en Registros eliminados.',
    c: `- En el registro, use eliminar y escriba el motivo.
- Si otros registros lo usan, no se borra y el sistema dice cuáles.
- El dinero sólo se elimina en meses abiertos, con la caja sin arquear y sin conciliar. Al eliminar un cobro se anula su recibo.
- La copia queda en Configuración › Registros eliminados. Los nombres de personas se guardan cifrados y no se muestran allí.

Sólo el párroco puede eliminar.`,
  },

  // ------------------------------------------------------------------ Administración del sistema (empresa)
  {
    m: ['EMPRESA'], pub: false, perf: EMPRESA,
    t: 'Solicitudes de parroquias y movimientos',
    r: 'Revise las solicitudes del portal, habilítelas o recházalas; el registro directo crea la suscripción sola.',
    c: `- Abra Clientes › Solicitudes.
- Revise los datos, la diócesis y el plan elegido.
- Pulse «Habilitar» para crear el lugar y la suscripción, o rechace con motivo.

Las parroquias y movimientos que se registran directamente desde el portal (con código por correo y contrato aceptado) ya quedan creados y no pasan por aquí.`,
  },
  {
    m: ['EMPRESA'], pub: false, perf: EMPRESA,
    t: 'Suscripciones, pagos, cuotas y contratos de los clientes',
    r: 'Confirme pagos por QR, apruebe cuotas, emita facturas y administre las versiones del contrato.',
    c: `# Pagos
En Cobros › Pagos revise los comprobantes y confirme. Al confirmar se emite la factura y entra como ingreso en la contabilidad del Párroco Control.

# Suscripciones
En Cobros › Suscripciones vea el estado de cada cliente: al día, en gracia, sólo consulta o suspendida. Apruebe cuotas, prórrogas y cambios de plan.

# Contratos
En Cobros › Contratos publique versiones nuevas; cada versión se descarga en PDF como modelo. La plantilla de la carta aval también se edita aquí.

# Planes y escalas
Planes y módulos define precios, módulos y promociones; Escalas de ofrendas, los aranceles por jurisdicción.`,
  },
  {
    m: ['EMPRESA'], pub: false, perf: EMPRESA,
    t: 'Atender tickets de soporte',
    r: 'Responda tickets, adjunte artículos de ayuda, asigne responsables y convierta consultas del portal en tickets.',
    c: `- Abra Atención › Tickets de soporte. Filtre por estado.
- Abra el ticket, pulse «Responder» y escriba. Puede adjuntar archivos y un artículo de ayuda.
- «Asignar» lo deja a cargo de alguien del equipo.
- Márquelo como resuelto: el solicitante confirma y califica, o responde y se reabre. Si no responde, se cierra solo.

# Consultas del portal
Las consultas sin responder aparecen aquí; «Responder como ticket» las convierte y la persona recibe un enlace privado por correo.`,
  },
  {
    m: ['EMPRESA'], pub: false, perf: EMPRESA,
    t: 'Escribir y publicar artículos de ayuda',
    r: 'Cree artículos públicos o por perfil, agrúpelos por módulo y revise las búsquedas sin resultado.',
    c: `- Abra Atención › Artículos de ayuda y pulse «Nuevo artículo».
- Escriba título, resumen y contenido. En el contenido, una línea que empieza con «# » es un título, una con «- » es un punto de lista y una línea en blanco separa párrafos.
- Elija los módulos: el artículo se ofrece en las pantallas de esos módulos.
- Público: se ve en el Centro de ayuda del portal sin sesión. Si no es público, elija los perfiles que lo ven (ninguno: todos los usuarios).
- Se guarda como borrador: publíquelo cuando esté listo. Archívelo para dejar de mostrarlo.

# Mejorar
- Revise los votos «¿Le sirvió?» de cada artículo.
- «Búsquedas sin resultado» muestra lo que la gente busca y no encuentra: escriba ese artículo o descarte la búsqueda.`,
  },
  {
    m: ['EMPRESA'], pub: false, perf: EMPRESA,
    t: 'Avisos masivos a parroquias y movimientos',
    r: 'Envíe avisos con filtros por destinatario, programados o inmediatos, con popup y correo.',
    c: `- Abra Atención › Avisos y pulse «Nuevo aviso».
- Elija los destinatarios: parroquias, movimientos, personal de la empresa, colaboradores, transcriptores o la página pública. Filtre por diócesis o estado de la suscripción.
- Defina los días de publicación y, si quiere, el popup con «Ya he leído».
- Envíelo ahora o prográmelo. Los correos salen por tandas.`,
  },
  {
    m: ['EMPRESA'], pub: false, perf: EMPRESA,
    t: 'Administrar cuentas de usuario',
    r: 'Desbloquee cuentas, cierre sesiones, envíe enlaces de recuperación, suspenda, corrija correos y retire los dos pasos.',
    c: `- Abra Equipo › Usuarios y busque la cuenta.
- Acciones: desbloquear, cerrar sesiones, enviar enlace de recuperación, suspender, corregir el correo o retirar la verificación en dos pasos.
- Las acciones sensibles piden motivo y quedan en la auditoría.

Verifique la identidad de la persona antes de corregir un correo o retirar los dos pasos.`,
  },
  {
    m: ['EMPRESA'], pub: false, perf: EMPRESA,
    t: 'Portal, imágenes, videos y manuales',
    r: 'Edite las secciones del portal, las fotos que rotan al azar, los videos y los manuales en PDF por perfil.',
    c: `# Portal
En Sistema › Portal edite secciones, Qué es Párroco Control, redes sociales, imágenes (portada, Peregrinaciones, seguridad, galería y fondo del inicio de sesión) y videos en versión horizontal y vertical. El portal elige al azar entre las fotos visibles en cada visita.

# Manuales
En Atención › Manuales y documentos suba PDF por categoría y perfil, reemplácelos con una versión nueva, ordénelos u ocúltelos.`,
  },
  {
    m: ['EMPRESA'], pub: false, perf: EMPRESA,
    t: 'Respaldos, auditoría e instalaciones locales',
    r: 'Descargue respaldos, revise la auditoría con su verificación de integridad y emita licencias para instalaciones locales.',
    c: `- Respaldos (Sistema › Respaldos): respaldo diario de la base y los archivos; descargue los del servidor cuando lo necesite.
- Auditoría (Sistema › Auditoría): cambios e ingresos de todo el sistema, con filtros y «Verificar integridad».
- Instalaciones locales: emita la licencia firmada según lo pagado; se renueva por internet y bloquea el registro al vencer.`,
  },
  {
    m: ['CONTABILIDAD'], pub: false, perf: ['SUPERADMIN', 'CONTABILIDAD_EMPRESA'],
    t: 'Contabilidad del Párroco Control',
    r: 'La empresa lleva su propia contabilidad: ingresos automáticos de pagos, comisiones, gastos programados y sostenibilidad.',
    c: `- Los pagos confirmados de suscripciones, servicios de peregrinación, donaciones y devoluciones entran solos.
- Comisiones: de transcripción y comerciales, con tarifas por colaborador.
- Gastos programados: avisan por correo antes de su fecha.
- Sostenibilidad: ingresos y gastos por mes en una gráfica.
- Las cuentas de cobro con QR salen de las cuentas de banco de esta contabilidad.`,
  },
];
