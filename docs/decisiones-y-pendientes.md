# Decisiones y pendientes

## Fase 7: contabilidad

Parte 1, hecha:

- Permisos por parroquia que define el párroco: de entrada usan párroco, secretaría y contador; vicario y diácono se
  pueden habilitar. Párroco y contador administran; los demás registran sólo en su propia caja. Sin permiso no se ve el
  módulo, pero los cobros y colectas de esa persona se siguen registrando.
- Cuentas: una caja por persona y cuentas de banco, con saldo inicial al primer día de un mes, hasta 24 meses atrás
  (parámetro del sistema). Una caja se crea sola con el primer movimiento automático de esa persona, en Bs 0.
- Categorías base del sistema y las de la parroquia, con subcategorías; centros de costo por actividad, inmueble o campaña.
- Movimientos: ingreso, gasto o transferencia, con número correlativo por gestión, comprobante en PDF y adjunto opcional
  (PDF, JPG o PNG de hasta 2 MB). La fecha va desde el primer mes abierto hasta hoy. Del día anula quien usa la caja; de
  días pasados, quien administra.
- Automáticos: el cobro va a la caja de quien cobra y sigue sus correcciones; la colecta entra el día en que se registra,
  a la caja de quien la registra, y en cero se anula; el pago al clero sale de la cuenta elegida o de la caja de quien
  paga. No se editan a mano y no guardan nombres de feligreses.
- Cajitas de diezmo por ubicación: cada apertura registra un ingreso con la categoría de la cajita.
- Cierre de mes: contador o párroco, sólo meses terminados y en orden. Reabre sólo el párroco, con código al correo y
  motivo, y sólo el último cerrado. Con un mes cerrado no se cambia ningún saldo inicial.
- Pendiente de la parte 3: reportes en Excel y PDF, y reinicio con respaldo y código.
- Los cobros, colectas y pagos anteriores a esta parte no se pasan a movimientos: el saldo inicial de cada cuenta los cubre.

Parte 2, hecha:

- Cajas: una por persona, varias abiertas a la vez. Una caja se abre sola con su primer movimiento después del último
  cierre, con lo que quedó en ella. Al inicio arranca con su saldo inicial declarado, o en Bs 0.
- Arqueo: lo registran quien maneja la caja o quien administra, contando billetes y monedas. Desde ahí esa apertura queda
  congelada y lo que entre abre otra. Se puede volver a contar mientras no se cierre.
- Cierre: sólo el párroco, cuando quiera y en orden. Explica la diferencia, que queda como sobrante o faltante, y decide
  si el efectivo se queda o pasa, todo o en parte, a otra cuenta de efectivo o de banco. El reporte en PDF lleva las
  firmas de quien entrega y quien recibe.
- QR y transferencias: van aparte del efectivo. Los verifican quien cobra, en la aplicación con que cobra (por ejemplo
  Altoke), párroco o contador. El sistema no se conecta a esas aplicaciones: la verificación se marca a mano. Al cerrar,
  lo verificado pasa a la cuenta de banco que indica el párroco; lo demás sigue pendiente en esa caja.
- Banco: sólo párroco y contador ven sus saldos y movimientos.
- Dinero recibido: el párroco o el contador ingresan directo a la caja de otro. Si lo registra quien lo recibe, elige de
  qué cuenta salió sin ver su saldo: suma a su caja y descuenta del origen cuando el párroco confirma; si rechaza, sale de
  la caja. Con algo por confirmar, esa caja no se cierra.
- Corrección de cobros: sin autorización, sólo lo del día con la caja sin arquear. Si ya se arqueó, lo firmado no cambia:
  la diferencia entra como ajuste en la caja abierta.
- Un movimiento manual de una caja arqueada no se anula: se registra uno contrario.
- Conciliación: párroco o contador marcan lo que aparece en el extracto, con fecha de corte y saldo. Si no cuadra se
  explica. Se deshace sólo la última.

## Servicios adicionales

- Se muestran por grupos y subgrupos que se abren en el sitio público; un servicio también puede ir suelto. Un grupo sin
  servicios visibles no se muestra.
- El administrador, en *Planes y módulos > Servicios*, crea grupos y subgrupos (un solo nivel), cambia montos y oculta lo
  que no ofrece. Sin precio se muestra "A cotizar".
- El precio de los tramos de transcripción es uno solo: el del servicio es la tarifa con que se cotiza. Los tramos no se
  agregan desde ahí, sólo se cambia su precio.

## Ajustes acordados antes de la Fase 7

- Seleccionar en vez de escribir: si un dato existe en otro módulo se elige. Confirmados: lugar de sacramento y de
  grupo de catequesis (templos), firmante de certificado (clero), parroquia de origen de un sacerdote (directorio de
  sedes) y solicitante de intención o certificado (feligreses). En todos queda "Otro" si el dato no existe.
- Transcripción: el párroco elige libros existentes al solicitar y el operador sólo usa ésos. Ningún Excel crea libros.
- Cobros: el monto sale del arancel y está cerrado. Un concepto puede marcarse "no se cobra"; sin monto ni esa marca no
  se registra el cobro. Secretaría pide un ajuste con motivo y el párroco lo aprueba dentro del sistema, sin correo.
- Recibos: talonarios preimpresos con rango, número sugerido y editable dentro del rango, y automáticos con sigla única
  de la parroquia o del párroco, código, gestión y correlativo anual. Conviven y quien cobra elige. Un número no se
  repite en ningún servicio; anular un recibo queda registrado y no afecta el cuadre.
- Planes: un plan base (1 parroquia, 1 templo o capilla, 3 usuarios) con precio por unidad extra y por módulo adicional.
  Base inicial según el documento de rediseño. Uso gratis configurable en días o meses, por país o diócesis (gana la
  diócesis), desde la activación; al vencer sólo se consulta.
- Solicitud pública: país (Bolivia por defecto), diócesis y parroquias; si no está, se escribe y la empresa la agrega.
- Colaboradores públicos: comercializadores, transcriptores y profesionales con rubros configurables y currículum PDF
  privado de hasta 5 MB. Al aceptarlos quedan en un directorio de la empresa; ofrecerlos a parroquias viene después.
- La comunión a domicilio viene incluida en el plan base.
- Menú: barra superior con grupos en computadora y pantalla completa con mosaicos en el celular.
- Precios iniciales del plan, para revisar en *Administración > Planes y módulos*: base Bs 100, parroquia extra Bs 80,
  templo o capilla extra Bs 30, usuario extra Bs 10, módulo adicional Bs 30; el plan anual paga 10 meses.
- Revisado el 2026-11-09: el uso gratis, el bloqueo al vencer y los límites de templos, usuarios y módulos ya se aplican (ver "Límites del plan").
- Pendiente para la Fase 9: ofrecer a las parroquias los colaboradores aceptados.
- Personas de un sacramento o una misa: primero se buscan en feligreses y, si no están, se agregan con el botón junto
  al buscador, sin salir del formulario y sin exigir CI.
- Partidas (también por Excel y transcripción): padres, padrinos y testigos escritos sólo con su nombre se registran
  como feligreses al guardar. Si ya hay otro con el mismo nombre exacto, se crea igual y queda una alerta en Posibles
  duplicados (hasta 5 por persona). Al agregarle su CI, la alerta por documento y la fusión los unen. Un nombre sin
  apellido queda sólo como texto. Las partidas ya guardadas se vinculan cuando se vuelven a guardar.
- Padre y madre de un sacramento completan la ficha del feligrés si ese campo está vacío; nunca se reemplaza. Al elegir
  a una persona, el formulario propone los padres de su ficha.
- Celebrante: se busca en el clero y en el directorio de sacerdotes; sólo si no aparece se escribe. Un texto (por
  ejemplo de un Excel) se vincula si coincide con uno solo. Del directorio: en lo ya celebrado se vincula directo y
  queda por confirmar, sin acceso; en lo que está por celebrarse se le invita y se vincula cuando acepta.
- Un cobro no se anula: se corrige. Se puede cambiar medio, referencia, monto (el arancel vigente o el ajuste que
  autorizó el párroco, nunca uno escrito) y el servicio al que se cobró. Siempre se anula el recibo y se asocia uno
  físico o se genera uno automático; el cobro conserva su fecha y cajero, y la corrección queda con lo que había y lo
  que quedó. Un servicio ya cobrado no se anula; si fue un error, primero se mueve el cobro al servicio correcto.
- Del mismo día corrigen párroco, secretaría o contabilidad. De días pasados afecta el arqueo: el párroco corrige
  directo; los demás piden, el párroco autoriza y quien pidió aplica, una sola vez. Lo cobrado no se exonera.
- Los cobros de sacramentos sirven también para partidas antiguas si alguien los registra; nada obliga a cobrarlas.
- Formularios de registro en dialog, con su ruta para abrirlos por enlace. Los largos sólo se cierran con sus botones,
  para no perder lo escrito. Fuera de esta regla: inicio de sesión, cambio de contraseña, sitio público, filtros de
  búsqueda, el editor de plantillas y la subida de archivos.

## Página web, menú y clero (2026-12-01)

- Pedidos de sacramento: están todos los sacramentos; el párroco habilita cada uno con su anticipación mínima (0 a 365
  días) y máxima (hasta 730). El fiel elige templo o capilla, fecha y hora, o domicilio en los que lo admiten.
- Pedidos de intención: en una misa programada o, si la parroquia lo permite, a otra hora como misa particular. Se anota
  el tipo, por quién se ofrece y el tiempo u ocasión. Quedan como pedido por confirmar: la secretaría lo anota en la
  misa (y programa la particular). La ofrenda se paga por QR (número de operación y foto opcional del comprobante) o en
  la oficina; en ese caso la hora queda reservada hasta que pague.
- Ocupado: la página avisa y no deja enviar si el templo tiene misa, un sacramento programado u otro pedido por
  confirmar a esa hora, o si la misa particular ya tiene su intención. Un sacramento del mismo tipo a la misma hora se
  acepta (bautizos en grupo).
- Fotos: hasta 12 de la parroquia (la portada sale al azar en cada visita) y galerías de hasta 40 fotos, publicadas
  desde hoy o una fecha futura hasta una fecha obligatoria de un año como máximo. A los 30 días de terminar o retirarse
  se borran sus fotos. La fecha del evento es opcional y no puede ser futura. Cada foto se achica a 1600 px en WebP.
- Menú por módulos: cada grupo del menú es un módulo; quien tiene varios elige uno al entrar y el menú y la barra
  muestran sólo sus opciones, más lo general. El logotipo del módulo va en la cabecera. Cada usuario elige hasta 5
  accesos de la barra por módulo.
- Clero y usuarios: al activar un perfil de párroco, vicario o diácono la persona queda en el clero (se vincula a un
  registro propio con el mismo nombre o se crea). Desde el clero, con correo y «Darle acceso al sistema», se crea el
  usuario como vicario o diácono, respetando el límite de usuarios del plan.
- Google Calendar: lo conecta cada usuario con su propia cuenta en Mi cuenta, Mi agenda o Calendario. El detalle del
  clero muestra si ya lo conectó.

## Módulos del sistema (2026-12-02)

- El menú respeta los módulos que se ofrecen en el portal: cada uno es un grupo con sólo sus opciones (Usuarios y
  seguridad, Feligreses, Sacramentos, Misas e intenciones, Clero, Contabilidad, Catequesis, Comunión a domicilio,
  Grupos, Actividades y campañas, Inmuebles y activos, Personal, Página web, Plan pastoral, Peregrinaciones).
- Configuración va aparte (parámetros, clasificadores, aranceles, suscripción, entrega y estadísticas) y se muestra
  junto a cualquier módulo a quien tenga permiso. Templos y capillas van en Misas e intenciones.
- Contabilidad incluye cobros y talonarios y los reportes, colectas y estipendio de la arquidiócesis, en secciones.
- El Inicio de cada módulo muestra sólo sus bloques y sus accesos directos. Si un módulo necesita registrar algo de otro,
  hay un enlace «Agregar… · módulo» que abre ese módulo en otra pestaña.
- El menú tiene un buscador: primero el módulo actual, después lo general y los otros módulos; al elegir una opción de
  otro módulo se pasa a ese módulo. Sólo muestra lo que el perfil tiene habilitado.
- Aranceles propios: cada parroquia crea conceptos para otros servicios y los cobra en Cobros › Cobrar otro servicio.
- El párroco titular amplía la cantidad de parroquias en Cambiar plan y las registra con «Agregar parroquia».
- Horarios de misa y de oficina se cargan para varios días a la vez.
- Asistente de configuración del párroco: al entrar ve una bienvenida con los pasos que necesita su parroquia (datos,
  templos, clero, horarios, aranceles, libros, recibos y, opcionales, equipo, cuentas, página web, catequesis y Google
  Calendar). El avance lo calcula la base mirando los datos; los pasos están en parroquia.pasos_configuracion con su
  función de verificación. «Continuaré luego» lo guarda y desde entonces sólo se recuerda (Inicio y menú) hasta que toque
  «Continuar configuración». Mientras configura, una barra lo acompaña con «Ya lo hice», «Saltar» y «Salir de la guía».
- Eliminar registros: sólo el párroco (rol ELIMINAR_REGISTROS). Se borra con copia en Configuración › Registros
  eliminados (quién, cuándo, motivo). Si otros registros lo usan no se borra y se dice cuáles. Lo que mueve dinero sólo
  en meses abiertos, con la caja sin arquear y sin conciliar; su movimiento automático se borra con él y el recibo de un
  cobro queda anulado. No se eliminan: configuración, cierres, conciliaciones, permisos ni el dinero de las
  peregrinaciones (se anulan). Qué se puede eliminar está en workflow.wf_eliminables.
- Misas de un horario: se elimina una sola misa (su fecha queda omitida en misas.horario_omitidas y el horario no la
  vuelve a programar) o toda la serie desde hoy (el horario y sus misas). Las misas con intenciones u otros registros se
  conservan como misas sueltas; las anteriores a hoy quedan como historia.
- Feligreses: «Dar de baja» (antes «Eliminar») oculta al feligrés y se puede dar de alta; «Eliminar» lo borra de verdad
  (sólo el párroco). Los miembros de grupos también se eliminan, para poder borrar a un feligrés que estuvo en un grupo.
- Catequesis: un grupo se reúne uno o varios días; sus responsables pueden ser usuarios o feligreses (también miembros de
  los grupos parroquiales), con WhatsApp si tienen celular, y el párroco o la secretaría imprimen la lista en PDF.

## Decisiones de negocio

- **Reconciliación**: sólo horarios y estadísticas. Por el secreto de confesión no hay registro por persona.
- **Comunión a domicilio**: se agregó a `TIPO_SACRAMENTO`. La lleva el sacerdote o una persona autorizada.
- **Clave de cifrado**: la genera el sistema; el párroco la rota desde *Mi parroquia > Clave de cifrado* con
  un código enviado a su correo. Nadie la escribe ni la ve, porque una clave perdida haría irrecuperables
  los datos.
- **Facturación**: carga manual de la factura del SIAT. La integración directa queda para más adelante.
- **Personas**: pertenecen a una parroquia y se comparten entre las parroquias del mismo párroco.

## Postergado

- **Recargo por foto en transcripción**: el precio es por partida con foto, cobrado por la empresa como
  servicio adicional. No se implementa hasta ampliar el disco o contratar almacenamiento especializado en
  DigitalOcean. Las fotos muestran nombres en texto claro: al implementarlo deben guardarse cifradas y
  entregarse sólo con autorización.

## Por revisar en el directorio de sedes

`database/seeds/sedes_la_paz.json` combina la Hoja 2 de *Listado parroquias.xlsx* (96 sedes) con
`parroquiasLpz` de *BD datos parrocontrol.xlsx* (74). Resultaron 112 sedes en 10 vicarías.

- Las zonas Calvario, Río Abajo, Los Yungas y Sur de La Paz equivalen a las vicarías Norte, Illimani, Yungas y Sur.
- Cuando ambas listas difieren en la vicaría o el tipo, prevalece `parroquiasLpz`.
- Se mantuvieron separadas porque el tipo no coincide; podrían ser la misma sede:
  - Parroquia Nuestra Señora del Carmen y Capilla "Nuestra Señora del Carmen" (Central).
  - Parroquia Santa Bárbara y Capilla "Santa Barbara y San Ignacio" (Gran Poder).
  - Parroquia Señor de la Exaltación y Capilla "Señor de Exaltación" (Gran Poder).
  - Parroquia Iglesia Rectoral La Recoleta y Capilla "San José de la Recoleta" (Central).
- Las coordenadas de `parroquiasLpz` perdieron el punto decimal en Excel y se reconstruyeron. Divino Maestro
  y Divina Misericordia tienen una ubicación poco precisa.
- `par_eclesiastico` tiene una raíz por país: Jurisdicción Eclesiástica de Bolivia. De ella cuelgan las
  arquidiócesis, los vicariatos apostólicos y el Obispado Castrense; de las arquidiócesis, sus sufragáneas;
  y de la diócesis, sus vicarías. Sólo están cargadas las vicarías de La Paz.
- Sufragáneas verificadas en GCatholic y Wikipedia: Cochabamba (Oruro, Aiquile), La Paz (El Alto, Coroico),
  Santa Cruz (San Ignacio de Velasco). Falta confirmar en un directorio oficial Corocoro, y Potosí y Tarija
  bajo Sucre. Las sedes de Ñuflo de Chávez, Camiri y Reyes se dedujeron del nombre de sus catedrales.

## Registro de feligreses

- Se cifran nombres, apellidos y documentos. Fechas, contacto y dirección quedan en claro, a pedido del usuario.
- Nacimiento: desde la fecha mínima configurable (1800 por defecto) hasta hoy; exacta, sólo año o vacía. El
  parámetro se edita en *Administración > Configuración* y no admite fechas futuras.
- Fallecimiento: desde el nacimiento hasta hoy; exacta, sólo año o desconocida.
- Documentos: CI nacional con dígitos y complemento opcional, CI de extranjero alfanumérico, y certificado de
  nacimiento con letras, dígitos y guiones. El departamento de expedición no se registra.
- Gestionan Párroco, Administrador y Secretaría. Sólo el párroco elimina y restaura.
- Fusión de duplicados: sólo el párroco, desde *Posibles duplicados*. La principal conserva sus datos y completa
  los que le faltan; los documentos pasan a ella recifrados. Se deshace con *Deshacer fusión* en el listado.
- Todo módulo con una columna que apunte a una persona debe registrarla en `comun.persona_referencias`.
- Carga simulada de 100.000 personas en la PC de desarrollo: alta en 3,7 minutos; búsquedas entre 0,2 y 1,1
  segundos; recifrado de 500 personas en 2 segundos; 323 MB en disco. No se midió en el Droplet.
- Para importaciones masivas (Fase 5), `f_indexar_persona` debe llamarse con `p_nueva = true`.

## Sacramentos

- Flujo: Solicitado, Programado, Celebrado, Registrado. Registrado es el último estado; lo antiguo entra directo.
- Fecha programada: de hoy hasta N años, y N lo define cada párroco (2 por defecto). Celebración: desde la fecha mínima
  configurable hasta hoy, y no anterior al nacimiento. Las fechas adicionales del certificado usan ese mismo rango.
- Roles de participantes y campos del certificado se definen en los atributos de `TIPO_SACRAMENTO`.
- Gestionan y anotan sacramentos el párroco y la secretaría. Vicario y diácono sólo atienden los de emergencia; la regla
  está en `p_gestion_sacramento`, no sólo en la pantalla.
- Estipendio: se propone el monto del arancel aceptado (Bautizos, Confirmación, Matrimonio) al solicitar. Se anota si
  está pagado o exonerado y el Nº de recibo; nunca bloquea el trámite.
- Certificados (parte 2): los genera Secretaría, que puede editarlos y darlos por concluidos, y cada emisión queda en una
  tabla histórica. Cada párroco configura si usa los formularios del Arzobispado, cuyo Nº impreso se registra, o el formato
  propio, con numeración única en todo el sistema que incluye parroquia, sacramento y gestión, al estilo del CUSE.
- Comunión a domicilio (parte 3): es una solicitud organizativa, no una partida. La registran párroco, vicario, diácono o
  secretaría; puede ser semanal, con inicio desde hoy hasta 1 año y fin opcional hasta 2 años, y el listado se comparte por WhatsApp.
  El listado de cada ministro lleva nombre, dirección, celular, mapa y observaciones; nombre y observaciones se guardan cifrados.

## Catequesis

- Párroco y secretaría crean cursos e inscriben. Inicio: de un año atrás a un año adelante; cierre: hasta 2 años después del inicio.
- Cada curso tiene grupos con día, hora, lugar y uno o más responsables, que pueden ser cualquier usuario de la parroquia.
  Un responsable sólo ve sus cursos y los inscritos de sus grupos.
- Las sesiones se generan cada semana hasta el cierre y se pueden agregar o quitar a mano. La lista se pasa el día de
  la sesión o después, nunca antes. Una sesión con lista no se quita.
- La asistencia se calcula sobre las sesiones con lista. Con el porcentaje del curso, el responsable puede marcar que
  cumplió; quien no lo alcanza sólo lo aprueba el párroco, y queda marcado como aprobado por él.
- El porcentaje lo fija quien crea el curso (párroco o secretaría); el valor sugerido (75 %) es un parámetro de la parroquia.
- En *Requisitos* se eligen los sacramentos que exigen catequesis: al programarlos se avisa si falta, sin bloquear.

## Certificados

- Cada emisión es una fila de `sacramentos.certificados`: el historial dice cuántas veces se pidió. Los datos impresos se
  guardan cifrados como foto del momento, así que corregir el libro después no altera lo ya emitido.
- Genera, edita, concluye y anula sólo Secretaría. Fecha de emisión: de N días atrás hasta hoy (30 por defecto, parámetro del párroco).
- El Nº de un formulario no se puede repetir, ni siquiera si se anuló, porque esa hoja ya se usó.
- Formato propio: `PAR-00012-BAU-2026-000123`, único en todo el sistema. Se asigna al concluir.
- Las plantillas base se midieron sobre fotos: hay que calibrarlas imprimiendo en un formulario real.
- Un sacramento de emergencia aún no registrado emite el certificado provisional.

## Importación y exportación de libros (Fase 5)

- Párroco y secretaría importan y exportan en *Sacramentos > Importar y exportar*. Las columnas de cada
  plantilla salen de los atributos de `TIPO_SACRAMENTO`; lo exportado se puede volver a importar.
- Se importan las filas válidas y las rechazadas vuelven en un Excel con el motivo. Los libros nunca se crean solos: deben existir y elegirse; una fila con otro libro se rechaza.
- Personas: si el Nº de documento coincide con una sola persona, se vincula a ella; si no, se crea, con la
  alerta de posible duplicado cuando corresponde.
- Fechas: dd/mm/aaaa o aaaa-mm-dd; en el nacimiento basta el año. Hasta 5000 filas y 5 MB por archivo.
- Cada exportación queda en la auditoría, porque el archivo lleva nombres y documentos en texto claro.
- Rendimiento: 2000 partidas tardan unos 40 s. Las funciones de permisos del flujo tienen `search_path`
  propio para que PostgreSQL no replanifique su consulta en cada llamada.

## Servicio de transcripción (Fase 5)

- El párroco lo pide en *Mi parroquia > Transcripción de libros* indicando sacramento, libros y registros
  aproximados; ve la cotización y, al pedirlo, la acepta y autoriza el acceso de los operadores.
- Tarifa: el total define el tramo y su precio se aplica a todos los registros. Tramos cargados: 1 a 500
  a Bs 1,20; 501 a 2000 a Bs 0,90; desde 2001 a Bs 0,80. El Excel decía "hasta 500", "de 500 a 2000" y
  "desde 2000": se tomó que 500 y 2000 pertenecen al tramo más barato que los nombra primero. La empresa
  edita los precios en *Administración > Transcripciones > Tarifas*.
- La empresa crea operadores (perfil `OPERADOR_TRANSCRIPCION`), asigna uno o varios a cada trabajo y lo
  concluye. Se cobra lo realmente transcrito, sin contar las partidas que el operador quitó.
- Mientras un trabajo está en proceso, cada operador asignado tiene en esa parroquia el perfil `TRANSCRIPTOR`,
  que sólo registra partidas. Un operador puede tener trabajos en varias parroquias a la vez. El párroco
  puede suspender y reanudar el acceso; al concluir, cancelar o retirar al operador, el acceso se cierra.
- El operador transcribe en línea o sube un Excel con la plantilla, y ve y puede quitar sus propias partidas.
  El servidor no le deja usar ninguna otra ruta de la parroquia (feligreses, búsquedas, exportación).
- Seguridad: las rutas `/api/empresa` sólo exigían sesión; ahora exigen el rol de administración de la
  empresa. El menú de Catequesis ya no aparece en la administración del sistema.

## Misas e intenciones (Fase 6)

- Templos y capillas: catálogo simple en *Mi parroquia > Templos y capillas* (nombre, tipo, dirección, Maps);
  el primero queda como principal. El módulo de inmuebles lo ampliará.
- Horarios: cada horario (día, hora, duración, templo, tipo de misa, celebrante fijo opcional) programa sus
  misas desde hoy hasta `MISA_PROGRAMACION_MESES` (12 por defecto, lo cambia el párroco). Una tarea del
  servidor extiende la ventana cada 6 horas. Al editar un horario se rehacen las misas futuras sin intenciones.
  El "hasta" de un horario no tiene límite superior: la ventana de N meses ya limita lo que se programa.
- Misas extraordinarias: de hoy a N meses. Cada misa tiene su duración; `MISA_DURACION_MINUTOS` (60) sólo se propone.
  Pueden ser fuera del templo, con dirección, Maps y si vienen a recoger al celebrante.
- No se guarda una misa si el celebrante tiene otra misa o un sacramento programado que se superpone, ni si el
  templo ya tiene una misa o un sacramento a esa hora.
- Sacramentos con hora: cada uno tiene su duración (se propone `MISA_DURACION_MINUTOS`). No se programan si el
  celebrante tiene una misa u otro sacramento que se superpone, ni si el templo tiene una misa o un sacramento a otra
  hora. Varios a la misma hora en el mismo templo (bautizos en grupo) no chocan entre sí. A domicilio sólo se revisa
  al celebrante. Una invitación aceptada no asigna a un celebrante ocupado.
- Dentro de una misa: el sacramento toma su fecha, hora, duración y lugar, y no choca con ella. Si la misa cambia,
  sus sacramentos la siguen (si tienen otro celebrante, también debe estar libre). Con sacramentos programados la
  misa no se cancela, y el horario no la rehace.
- Celebrantes: sólo sacerdotes y obispos. El botón "Proponer" lista a los libres, primero quien menos celebra en el mes.
- Intenciones: tipos configurables (difunto, salud, acción de gracias, cumpleaños, aniversario, cuerpo presente,
  fiesta, otra). La misa comunitaria admite muchas; la particular, una. La ofrenda sale de los aranceles según
  el tipo de misa; en la comunitaria se multiplica por la cantidad de nombres con tope en el concepto
  `tope_concepto` (difuntos: el precio de la misa individual, que en La Paz da "más de 5 difuntos, Bs 100").
- Sólo en misas programadas de hoy en adelante. Una misa con intenciones no se cancela.
  Nombres y solicitante se guardan cifrados.
- La colecta se registra al marcar la misa como celebrada. Las cajitas de diezmo pasan a la contabilidad (Fase 7).
- El párroco vincula cada registro del clero con su usuario; así vicario, diácono y párroco ven *Mi agenda*,
  que reúne las celebraciones de todas las parroquias donde celebra.

## Colaboradores y estipendio del clero (Fase 6)

- Colaborador sin cuenta: desde la misa se le pide por WhatsApp con nombre, celular y parroquia de origen
  (opcional). El mensaje sale de `MISA_MENSAJE_INVITACION` (la empresa lo edita en Configuración) y se puede
  cambiar antes de enviarlo. Queda "por confirmar"; cuando responde, secretaría o el párroco marcan
  "Confirmó" y pasa a la lista de colaboradores externos, asignado a la misa si sigue libre.
- Sacerdote con cuenta: desde *Colaboraciones* decide aparecer en el directorio (con celular). Otra parroquia
  lo invita, con o sin misa; le llega en el sistema y por correo. Sólo él acepta o rechaza; al aceptar queda
  como colaborador de esa parroquia, sin acceso a sus datos.
- Estipendio: sólo el párroco lo configura (sin estipendio, por servicio con monto por misa y por sacramento,
  mensual o mixto). La liquidación del mes es una referencia; nada se paga solo. Cada pago lleva líneas
  (estipendio, transporte, refrigerio, alimentos u otro); el saldo sólo descuenta las de estipendio.
- Fecha del pago: de `CLERO_PAGO_DIAS_ATRAS` días atrás (60) hasta hoy. Mes liquidado: el actual o uno de los 12 anteriores.

## Aranceles

- La empresa carga en *Administración > Escalas de ofrendas* la escala de cada jurisdicción. Cargada: Arquidiócesis de La Paz, enero de 2022.
- Las parroquias de esa jurisdicción, con cualquiera de sus vicarías, aceptan la escala en *Mi parroquia > Aranceles*. Aceptar copia los montos:
  un cambio posterior no altera los precios hasta volver a aceptar. Lo editado por el párroco queda como propio y aceptar no lo pisa.
- Los montos de Confirmación (Bs 50) y Pase matrimonial (Bs 100) se leyeron de una foto inclinada: conviene confirmarlos.
- Los certificados toman el monto de la escala, salvo que el párroco defina uno específico. Confirmación y Primera Comunión no figuran en la escala.

## Portal público

Primera versión adelantada de la Fase 8: presentación, módulos, planes, servicios y formulario de contacto.
Planes, servicios y módulos son datos (`empresa.planes`, `empresa.servicios_adicionales`,
`empresa.portal_modulos`): al terminar un módulo se cambia su estado a `DISPONIBLE` con una migración.

- El teléfono, el WhatsApp y el texto del proyecto de grado están en `par_configuracion` (claves `PORTAL_*`).
- Las redes `@parrocontrol` del sitio anterior no se publicaron: falta confirmar que existen.
- Registro directo: hecho el 2026-11-09 (ver "Registro directo").
- La imagen de Actividades es una pintura y la de Página web es un montaje genérico; conviene reemplazarlas.
- Si llega un logo en vector, regenerar `frontend/public/img/marca` y los íconos desde él.

## Planes (hoja `Planes`)

Ya cargados como datos y publicados:

| Plan | Mensual (Bs) | Anual (Bs) | Templos | Capillas | Usuarios |
|---|---|---|---|---|---|
| Básico | 100 | 1000 | 1 | 1 | 3 |
| Intermedio | 200 | 2000 | 1 | 3 | 5 |
| Total | 450 | 4500 | Ilimitado | Ilimitado | 10 |

Transcripción por registro: hasta 500 a Bs 1,20; de 500 a 2000 a Bs 0,90; desde 2000 a Bs 0,80.
La hoja también lista servicios adicionales y externos.

Las páginas públicas (quiénes somos, servicios, planes, contacto) se rescatan del historial de git para
esta fase: `git show desarrollo:app-pc/src/pages/pagina_principal/QuienesSomosPage.vue`.

## Pendiente de la Fase 2

- Hecho el 2026-11-09: `backend/scripts/rotar-clave-maestra.mjs` (ver "Respaldo y seguridad" y docs/despliegue.md).

## Regla para la Fase 3

Toda tabla con datos cifrados lleva `version_clave`, y usa `parroquia.f_cifrar`, `f_descifrar` y
`f_indice_ciego`. Debe registrarse en `parroquia.registro_cifrado` con sus funciones de pendientes y
recifrado, y esta última debe recalcular los índices ciegos con la clave nueva.

## Reportes a la arquidiócesis (3.7, cierre de la Fase 7)

- Menú propio *Arquidiócesis*: Reportes, Colectas especiales y Estipendio mensual.
- Colectas especiales: párroco o secretaría crean la campaña (tipo configurable en `TIPO_COLECTA_ESPECIAL`, descripción,
  desde y hasta). Sin límite hacia atrás; hasta un año adelante; el final no antes del inicio. Al registrar la colecta
  de una misa de esas fechas se elige el destino: ordinaria o la campaña. El dinero entra a la caja de quien la
  registra con la categoría *Colectas para la arquidiócesis* y queda reservado hasta entregarlo.
- Entregas: las registra quien administra la contabilidad (párroco y contador), desde una o varias cajas o cuentas,
  con las mismas reglas de fecha que un gasto. Crean un gasto *Entregas de colectas a la arquidiócesis*. Lo recaudado
  no puede bajar de lo entregado; una campaña con entregas o colectas no se anula.
- Estipendio mensual: monto fijo que fija el párroco o el contador, desde un mes entre 12 meses atrás y el siguiente.
  Cada mes queda pendiente hasta pagarlo (también en partes) con un gasto *Estipendio a la arquidiócesis*. Un mes con
  pagos no cambia de monto: el nuevo rige desde un mes posterior.
- Reportes (párroco, secretaría y contador): estadística de sacramentos por mes (por año si el período pasa de un
  año), listas de matrimonios, bautizados y confirmados, colectas especiales y estipendio. Mes, año o rango; sin
  fechas futuras ni límite hacia atrás; PDF (las listas en horizontal) y Excel.
- Un reinicio de la contabilidad deja las entregas como historial, sin poder anularlas.

## Fase 8: panel de empresa

Acordado: la empresa aprueba cada alta; cobro con QR fijo de la empresa y comprobante que la empresa confirma; 5 días de
gracia configurables; la parroquia funciona en prueba y el contrato firmado se pide para pasar a suscripción pagada;
la factura del SIAT se sube después de confirmar el pago; cambios de plan desde el próximo período. En un traslado la
parroquia pasa al nuevo párroco si acepta, y el tiempo pagado queda con el saliente para otra parroquia o, si lo pide,
se le devuelve.

### Suscripciones (8.1)

- La suscripción es del párroco titular: lo contratado (parroquias, templos o capillas, usuarios y módulos adicionales),
  el monto mensual que resulta del plan y la periodicidad (mensual o anual).
- Vence en el mayor entre el fin del uso gratis y lo pagado. Avisa desde `SUSCRIPCION_DIAS_AVISO` (7) días antes; al
  vencer quedan `SUSCRIPCION_DIAS_GRACIA` (5) días y después sólo consulta. Ambos se cambian en *Configuración*.
- Sólo consulta: el backend pregunta a `empresa.f_bloqueo_escritura` antes de cada escritura. Quedan libres la propia
  suscripción, la clave de cifrado y el trabajo de los transcriptores de la empresa. Una suscripción suspendida por la
  empresa queda igual.
- Límites: templos y usuarios se controlan al crearlos o habilitarlos (quien ya tiene acceso en otra parroquia del
  mismo párroco no cuenta dos veces; los transcriptores no cuentan). Un módulo adicional no contratado no aparece en el
  menú ni en los accesos, y sus acciones se niegan (`modulo_comercial` en `wf_tablas`, `wf_menus` y
  `wf_accesos_directos`). Hoy sólo Catequesis se vende aparte.
- El párroco cambia templos, usuarios, módulos y periodicidad en *Mi parroquia > Suscripción*; no puede bajar de lo
  que usa. Las parroquias las cambia la empresa: una parroquia más del mismo párroco amplía el plan sola.
- Alta: en *Solicitudes* cada parroquia pedida tiene *Dar de alta*, que abre el formulario de parroquia completo con lo
  escrito. La primera crea la suscripción con lo pedido y el uso gratis de la promoción que tenía la solicitud; las
  demás se suman. La solicitud queda atendida cuando están todas.
- La empresa ve todas en *Administración > Suscripciones*: cambia el plan, extiende el uso gratis por días (de 1 a
  365, desde el fin actual o desde hoy si ya venció), suspende con motivo y reactiva.
- Las suscripciones que ya existían conservan lo que usan, con los módulos disponibles y dos meses de uso gratis desde
  la migración.
- La barra de menú completa se muestra desde 1280 px; por debajo, el menú de celular. Con todos los grupos entra justo:
  un grupo más en la barra pedirá agrupar o acortar nombres.

### Cobro, facturas y contratos (8.2)

- Cuentas para cobrar (*Administración > Pagos*): banco, titular, número y QR (PNG o JPG). El párroco las ve al pagar.
- El párroco paga desde *Mi parroquia > Suscripción*: de 1 a 12 meses, un año (con los meses sin costo) o, si
  `SUSCRIPCION_CUOTAS` está en Sí, el año en 3 cuotas sin recargo redondeadas a bolivianos (Bs 1000: 333, 333 y 334).
  Cada cuota cubre 4 meses; deshabilitar las cuotas no corta un plan ya empezado. Sube el comprobante (PDF, JPG o PNG
  de hasta 5 MB) y la empresa lo confirma o lo rechaza con motivo; el párroco recibe un correo en ambos casos y la
  empresa uno al llegar cada comprobante. Sólo hay un comprobante por confirmar a la vez.
- El período sigue sin cortes desde el vencimiento (también en días de gracia); si ya estaba en sólo consulta, corre
  desde que se confirma. La empresa también registra pagos directos, con comprobante opcional.
- Sin contrato firmado no se paga. La empresa redacta versiones en *Administración > Contratos* (títulos con `# `,
  variables entre llaves dobles) y publica una; publicar retira la anterior y los contratos firmados siguen valiendo.
  El párroco genera el suyo con sus datos, lo imprime, lo firma y sube el escaneo; la empresa puede anularlo.
  La versión 1 es un borrador para revisar con un abogado: no se puede pagar hasta publicarla.
- Los datos de la empresa para el contrato están en *Configuración* (`EMPRESA_RAZON_SOCIAL`, `EMPRESA_NIT`,
  `EMPRESA_REPRESENTANTE`, `EMPRESA_DOMICILIO`); los tres últimos dicen "(completar)".
- Factura: sobre un pago confirmado la empresa sube el PDF del SIAT con su número (y CUF opcional); se envía por correo
  con el PDF adjunto y queda para descargar. El XML se sube después. Una factura anulada permite subir la correcta.
- Recordatorios por correo al párroco: a los días de aviso, un día antes y al día siguiente de vencer. Corre en el
  servidor cada 6 horas y marca cada aviso sólo si el correo salió.
- Archivos en `ARCHIVOS_DIR/suscripciones/{pagos,facturas,contratos,qr}`.

### Entrega de parroquia (3.8)

- La inicia el párroco en *Mi parroquia > Entrega de parroquia* con correo y nombre de su sucesor. Si no puede, la
  empresa la inicia en *Administración > Entregas de parroquia* adjuntando el documento del arzobispado.
- El sucesor recibe un correo (y su contraseña temporal si no tenía cuenta). Al entrar ve "Le entregan una parroquia"
  y acepta o rechaza con motivo. El párroco o la empresa pueden cancelarla mientras no se responda.
- Al aceptar: la parroquia pasa a la suscripción del sucesor (o a una nueva con el uso gratis de la promoción de su
  diócesis) con todos sus datos; su plan se amplía con lo que trae la parroquia, incluidos los módulos, y el monto rige
  desde su próximo período. El saliente pierde el acceso a esa parroquia; los demás usuarios siguen.
- Personas compartidas entre la parroquia que sale y las que quedan: se copian del lado que las usa, cifradas con la
  clave de esa parroquia, y sus partidas, certificados, intenciones, inscripciones y visitas pasan a la copia. Las
  alertas de duplicado entre ambos lados se borran.
- Acta en PDF con libros y partidas, pendientes, cajas y cuentas con su saldo, colectas por entregar, templos y
  usuarios, para la firma de ambos párrocos. Antes de aceptar sale como borrador; al aceptar se guarda el inventario.
- El saliente conserva el tiempo pagado; su plan baja una parroquia desde su próximo período. Si queda sin parroquias,
  la empresa puede devolverle el saldo (por los días que faltan de cada pago confirmado; otro monto exige motivo) y la
  suscripción queda cancelada.

## Fase 9: crecimiento

Orden acordado: inmuebles y activos, después personal. Los dos son módulos adicionales: "Inmuebles y activos" (ya
figuraba en el sitio) y "Personal".

### Inmuebles, activos y mejoras (3.17 y 3.18)

- Un templo es un inmueble. *Templos y capillas* sigue en el plan base (lo usan misas y sacramentos) y cada templo tiene
  su inmueble, que guarda el estado legal, los ambientes, las fotos y las mejoras. Un inmueble de tipo templo o capilla
  se crea y se edita a través del templo; no puede cambiar a otro tipo.
- Estado legal: titular del derecho, situación (saneado, en trámite, sin documentos, comodato, alquilado), folio real,
  código catastral, superficies y documentos escaneados. Ambientes dentro de cada inmueble (oficinas, salones, aulas).
  La responsabilidad de un grupo sobre un ambiente queda para el módulo de grupos.
- Activos con código correlativo por parroquia (ACT-00001), ubicación (inmueble y ambiente), marca, modelo, serie o
  placa, fecha de adquisición (sin límite atrás, no futura), valor estimado sin depreciación, estado y hasta 6 fotos.
  Se dan de baja con motivo.
- Mejoras de un inmueble, un ambiente o un activo, con prioridad y fecha límite (de hoy a 3 años). El párroco elige en
  *Parámetros* si se llevan como lista simple o con cotizaciones: el párroco aprueba una, las demás se descartan y los
  pagos salen como gasto *Mantenimiento y mejoras de bienes* desde una caja o cuenta. Cada mejora guarda el modo con
  que se creó.
- Clasificadores nuevos: tipos de inmueble, titulares, situación legal, conservación, documentos, ambientes, activos y
  mejoras.
- Menú *Gestión* (Inmuebles, Activos fijos, Mejoras) que reunirá también Personal. Para que la barra entre desde 1280
  px, *Caja y cobros* pasó a *Cobros*, Inicio salió de la barra (el logo lleva ahí) y la cabecera usa más ancho.

### Personal (3.19)

- Módulo adicional *Personal* (Bs 30, ya en el sitio). La persona se elige de los feligreses; el vínculo es a
  contrato, eventual o voluntario, con área y cargo. Puede vincularse a un usuario de la parroquia (se crea antes en
  *Usuarios*). Ingreso entre hace 50 años y hoy; retiro entre el ingreso y hoy, con motivo y si hubo preaviso.
- Planilla mensual (de hace 12 meses al mes actual) para quienes están a contrato: mes comercial de 30 días, sueldo
  proporcional si entró o salió en el mes, bonos y descuentos a mano. Al pagarla sale un gasto *Sueldos y jornales*
  por el total. Los eventuales cobran con pagos sueltos (jornal, bono u otro) y los voluntarios no cobran.
- Beneficios según la normativa boliviana, como guía para revisar antes de pagar: aguinaldo proporcional de la
  gestión, indemnización de un sueldo promedio por año (proporcional por días), desahucio de 3 sueldos si fue despido
  sin preaviso y vacaciones no gozadas. Todos exigen 90 días trabajados. El sueldo promedio sale de las últimas 3
  planillas pagadas (sueldo y bonos, llevado a 30 días) o, si no hay, del sueldo vigente. Se pagan como gasto
  *Beneficios sociales*; indemnización y desahucio sólo al retiro.
- Vacaciones por antigüedad: 15 días hábiles desde el año 1, 20 desde el 5 y 30 desde el 10 (`PERSONAL_VACACIONES`);
  se cuentan de lunes a viernes, desde el ingreso hasta 6 meses adelante, sin cruzarse y sin pasar del saldo.
- Números en *Configuración*: `PERSONAL_DIAS_MINIMOS` (90), `PERSONAL_DESAHUCIO_SUELDOS` (3), `PERSONAL_VACACIONES`.
- Turnos de limpieza o mantenimiento: persona, ambiente (del módulo de inmuebles), días de la semana y tarea. Quien
  tiene usuario ve *Sus tareas de hoy* en su Inicio y las marca; la página de turnos muestra la semana con lo
  cumplido y lo que no se marcó. Al retirarse una persona se inhabilitan sus turnos.
- Permisos: registran el párroco y el administrador parroquial; el contador consulta; pagan quienes administran la
  contabilidad. La secretaría no ve sueldos.

### Grupos parroquiales (3.11)

- Módulo adicional *Grupos parroquiales* (ya figuraba en el sitio). Grupos de tipo configurable (coro, lectores,
  monitores, catequistas, ministros, acólitos, jóvenes, oración, pastoral social) con horario y los servicios
  litúrgicos que pueden hacer (cantos, lecturas, monitoreo, acólitos, comunión, acogida).
- Miembros elegidos de los feligreses, con rol (coordinador, subcoordinador, secretario, tesorero, miembro), aptitudes
  y un usuario opcional. El coordinador o subcoordinador con usuario es responsable: maneja los miembros y los
  servicios de su grupo. El párroco, el administrador y la secretaría crean grupos y manejan todos. El perfil
  *Responsable de grupo* registra y edita feligreses (como la secretaría) para sumar a su grupo a quien todavía no
  está en el registro; no los elimina.
- Servicios: a una misa programada de los próximos 90 días se le asigna qué grupo hace cada servicio; el grupo se
  organiza por su cuenta. Un responsable no reemplaza lo asignado a otro grupo; quien maneja todos sí. Se ve en la
  misa y los miembros con usuario ven sus servicios de la semana en el Inicio.
- Un grupo puede estar a cargo de ambientes (módulo de inmuebles). Al inhabilitar un grupo se quitan sus servicios
  futuros y deja los ambientes.
- Catequesis: al elegir responsables de un grupo de curso aparecen primero, marcados, los miembros con usuario de un
  grupo de catequistas. Los grupos de curso siguen aparte.
- Las actividades de los grupos se publican en la página parroquial marcando la actividad del plan pastoral como pública.
- Para desarrollar junto a otros proyectos: `PORT` (backend), `VITE_PORT` y `VITE_API_PROXY` (frontend).

### Calendario y plan pastoral (3.9)

- *Calendario* es parte del plan base (menú Misas): reúne misas, sacramentos sin misa, sesiones de catequesis y
  actividades del plan pastoral, en vista de semana, mes o año, con filtros por tipo, por sacerdote y *Sólo lo mío*.
  Lo ven todos los perfiles de la parroquia salvo el transcriptor.
- *Ver en mi celular* da un enlace iCal personal (`/api/calendario/<token>.ics`) para suscribirse desde Google
  Calendar, Apple o Outlook. Cubre del mes pasado a seis meses adelante, no lleva nombres de feligreses y se puede
  renovar: el enlace anterior deja de funcionar. La sincronización directa con Google Calendar queda para después.
- *Plan pastoral* es módulo adicional (Bs 30). Objetivos por gestión (la actual o la siguiente) y actividades que
  siempre apuntan a un objetivo, con fecha dentro de la gestión del objetivo, hora, duración, lugar (templo, ambiente
  o texto libre), grupo y responsable opcionales. Se marcan realizadas o se cancelan con motivo; el objetivo muestra
  su avance.
- Choques: mismo templo o ambiente, mismo responsable o mismo sacerdote a la misma hora (misas, actividades, catequesis
  y servicios del grupo). El sistema avisa y deja guardar igual; el choque queda anotado en la actividad.
- Registran el párroco, el administrador y la secretaría; el responsable de un grupo registra las actividades de su
  grupo.

### Google Calendar (3.9)

- Plan base, junto al calendario. Cada usuario conecta su propia cuenta desde *Calendario › Ver en mi celular*; el
  sistema crea en esa cuenta el calendario "<parroquia> (Párroco Control)" y escribe ahí lo mismo que el usuario ve
  en el calendario (todo o sólo lo suyo), de un mes atrás a seis adelante.
- Sólo hacia Google: lo que se cambie o borre en Google no vuelve al sistema y se corrige en la siguiente pasada.
- Con nombres: los sacramentos llevan el nombre de la persona (el enlace iCal sigue sin nombres).
- Se pide sólo el permiso `calendar.app.created`: el sistema no ve ni toca los otros calendarios de la persona. El
  permiso de Google se guarda cifrado con la clave maestra.
- Cada cambio en misas, sacramentos, catequesis o actividades marca las conexiones de la parroquia y llegan a Google
  en un minuto; además se repasan completas cada `GOOGLE_CAL_MINUTOS` (15, en *Configuración*). Sólo se escribe lo
  que cambió.
- Si Google retira el permiso o se borra el calendario, la conexión queda en error y pide volver a conectar. Al
  desconectar se borra el calendario de la parroquia en Google y se devuelve el permiso.
- Configuración del cliente de Google Cloud en `docs/despliegue.md` (sección Google Calendar).
- La política de privacidad que pide Google está en `/privacidad` (ver abajo).

## Política de privacidad

- Página pública `/privacidad`, enlazada desde el pie del portal y desde la conexión con Google Calendar.
- El texto vive en la base con versiones, como el contrato: la empresa escribe un borrador en *Administración ›
  Política de privacidad*, lo publica y la versión anterior se retira. Variables: `{{empresa}}`,
  `{{empresa_domicilio}}`, `{{empresa_correo}}`, `{{fecha}}` y `{{version}}`; un dato sin completar sale como línea
  en blanco.
- La versión 1 queda publicada con la migración. Explica qué datos se guardan, que los de los feligreses pertenecen a
  la parroquia, cómo se cuidan, la sección de Google Calendar con la declaración de uso limitado que exige Google,
  proveedores, conservación y cookies.
- Nuevo parámetro `EMPRESA_CORREO` (tipo CORREO, se valida al guardarlo en *Configuración*).
- Completados en *Configuración* el domicilio y el correo de la empresa (2026-11-29); la razón social se dejó como
  "Párroco Control". Queda opcional una página de condiciones de uso.

## Página web parroquial (Fase 9, 3.10)

- Cada parroquia tiene su página en el portal: `/p/<nombre-corto>`. El sistema propone el nombre corto a partir del
  nombre de la parroquia (sin "Parroquia", sin tildes) y la parroquia lo cambia si está libre. El dominio propio queda
  para más adelante (cada uno exige configurar nginx y el certificado en el servidor).
- Ficha básica gratis para todas: nombre, arquidiócesis, dirección, teléfono, correo, templos y horarios de misa,
  tomados de lo que ya está en el sistema. Con el módulo adicional *Página web parroquial* (ya figuraba en el sitio,
  ahora disponible) se agregan:
  - Colores: la parroquia elige una paleta del clasificador `PALETA_WEB`, que trae los colores para el modo oscuro y
    el claro; la empresa puede agregar paletas.
  - Presentación, redes sociales (clasificador `RED_SOCIAL`; la dirección debe ser del sitio de esa red) y horario de
    oficina.
  - Avisos: quien los crea fija siempre la fecha de inicio y la de fin. El inicio no puede ser pasado y el fin no
    puede ser anterior al inicio; se muestran sólo entre esas fechas y se pueden retirar.
  - Donaciones: se eligen hasta 5 cuentas de banco de Contabilidad que tengan QR. Toda cuenta de banco de Contabilidad
    puede tener ahora su imagen de QR (*Contabilidad › Cuentas*).
  - Actividades del plan pastoral marcadas como públicas, de hoy a 60 días.
  - Solicitudes de bautismo, primera comunión, confirmación y matrimonio (atributo `solicitud_web` del tipo de
    sacramento). Cada parroquia configura el rango de la fecha deseada en días desde hoy (por defecto de 7 a 365; el
    mínimo puede ser de 0 a 365 y el máximo hasta 730). El nombre se guarda cifrado con la clave de la parroquia y
    entra en la rotación de claves; se pide celular válido y correo opcional válido. Llega un correo a la parroquia
    si tiene correo cargado. La secretaría las atiende (con nota) o las descarta (con motivo).
- Permisos: el párroco y el administrador editan la página (rol `WEB_GESTION`); la secretaría, junto con ellos,
  publica avisos y atiende solicitudes (rol `WEB_AVISOS`). Menú *Mi parroquia › Página web* y acceso directo con las
  solicitudes por atender.
- El enlace *Ingresar* de la página lleva al sistema.
- Pendiente: publicar una versión nueva de la política de privacidad que mencione las solicitudes de sacramento
  enviadas desde las páginas parroquiales.

## Actividades y campañas (Fase 9, 3.13)

- Módulo adicional *Actividades y campañas* (ya figuraba en el sitio, ahora disponible). Campañas de tipo configurable
  (rifa, kermesse, venta, restauración, obra, otra) con meta opcional. El inicio puede ser de hasta un año atrás o un
  año adelante; el fin es opcional (campañas permanentes).
- El dinero se lleva en Contabilidad: cada campaña crea su centro de costo de tipo Campaña. Lo recaudado y lo gastado
  son los movimientos de ese centro; la campaña muestra totales, ingresos y uso de fondos por categoría y sus
  movimientos. Las ventas de tickets entran solas (categoría global *Campañas (entradas y rifas)*, origen `TICKET`).
  Cerrar la campaña inhabilita su centro de costo.
- Página pública: si la campaña se publica, la página de la parroquia la lista y cada campaña tiene su página
  (`/p/<parroquia>/campana/<id>`) con meta, avance, uso de fondos, entradas y rifas a la venta y ganadores.
- Permisos: el párroco y el administrador crean y manejan todo (`CAMPANAS_GESTION`); la secretaría y el contador
  consultan (`CAMPANAS_CONSULTA`); cada campaña puede tener responsables (usuarios o un grupo con sus miembros con
  usuario) que venden en la parroquia, confirman o rechazan pagos y controlan tickets (`CAMPANAS_RESPONSABLE`).
- Tickets: entradas con precio y cupo, y rifas con números elegibles (hasta 10.000). Quien las crea fija la fecha del
  evento o sorteo y el período de venta, sin otro límite que: la venta termina, como tarde, el día del evento.
  - En línea: el comprador elige, deja nombre, celular y correo, reserva y paga por QR a una de las cuentas de banco
    con QR de la campaña. Tiene el plazo de la campaña (24 horas por defecto, de 1 a 168) para subir el comprobante;
    si no, los números se liberan (lo revisa la base al reservar y un proceso cada 5 minutos). La parroquia confirma
    o rechaza; al confirmar entra el ingreso y el comprador recibe sus tickets en PDF por correo y en el enlace de su
    compra. Las entradas gratis se confirman al pedirlas.
  - En la parroquia: un responsable vende en efectivo (a su caja) o por QR o transferencia (a una cuenta de banco), y
    la venta queda confirmada.
  - Cada ticket tiene un código QR que abre `/t/<código>`; un responsable lo marca como usado una sola vez.
  - Anular una venta confirmada revierte su ingreso (no si el mes ya se cerró o si ganó un premio); la devolución del
    dinero se hace aparte.
  - Rifas: de 1 a 20 premios. Desde el día del sorteo se registran los números ganadores (sólo vendidos); se avisa
    por correo a cada ganador y la página muestra el número y las iniciales.
- Bolsa de profesionales: fieles (elegidos de los feligreses) y empresas con sus oficios (clasificador `OFICIO`, la
  parroquia puede agregar los suyos). La parroquia los registra y cualquiera puede ofrecerse desde la página; queda por
  aprobar. Sólo la ve la parroquia.
- Los nombres de compradores y de quienes se ofrecen desde la página se guardan cifrados y entran en la rotación de
  claves.
- Nueva dependencia del backend: `qrcode`, para los QR de los tickets.
- Pendiente: la versión 2 de la política de privacidad debe mencionar también los datos de quienes compran tickets y
  se ofrecen en la bolsa.

## Peregrinaciones (Fase 9, 3.14) — respuestas del 2026-11-08

- Dueño: la organiza una parroquia (con parroquias que se suman) o un movimiento con suscripción propia por el tiempo del viaje.
- Datos de inscritos: quedan en quien organiza y también en el registro de feligreses de su parroquia.
- Pagos: total o en cuotas, adelanto opcional, política de reembolso configurable; siempre se permiten reembolsos excepcionales.
- Organizador externo (agencia): tiene usuario en el sistema.
- Preparación: el organizador define los documentos (con explicación o pasos para obtenerlos), ficha médica y contactos de emergencia; reuniones con asistencia opcional, o sólo aviso y acuerdos.
- Recaudación: organizadores o subgrupos de participantes crean actividades (ventas, comida, eventos, kermesses) con tickets, rifas y QR; quien organiza la actividad define el reparto al final.
- Ayuda por participante: código único; el donante pide el QR con su correo, sube comprobante y monto; avisos al beneficiario y al organizador; tope = monto por persona; el excedente se reparte al grupo o se devuelve al donante.
- Colecta de becas: el organizador decide cuánto a quién; en público sólo los totales.
- Logística: transporte, alojamiento, grupos de viaje con uno o más coordinadores.
- Fechas: todas las define el organizador y se pueden cambiar.
- Cobro a movimientos: mensual, por número de participantes (todos con cuenta); 20 % de descuento configurable para parroquias suscritas; descuento configurable desde N participantes (p. ej. 100).
- Descuentos: se aplica sólo el mayor (parroquia o cantidad).
- Ayuda por participante: se deposita en las cuentas del organizador (puede configurar varias); se suma al confirmar el organizador; los correos salen al subir el comprobante.
- Movimientos: contabilidad simplificada incluida (ingresos, gastos, cuentas con QR, reparto).
- Reparto de actividades: saldo a favor de los participantes organizadores (iguales, montos definidos o fondo común), que se descuenta de su deuda.
- Feligrés con usuario existente: usa el mismo usuario y no paga cuenta aparte.
- Precios de partida (todos configurables): cuota Bs 60/mes con 3 organizadores y 10 participantes; Bs 3 por participante extra; Bs 10 por organizador extra; 15 % desde 100 participantes; 20 % parroquias.
- Fechas de los viajes (salida, regreso, inscripciones) sin límites fijos: sólo el regreso no antes de la salida y destinos e itinerario dentro del viaje.

### Peregrinaciones: etapa 1 construida (2026-11-08)
- Movimiento = suscriptor tipo MOVIMIENTO (misma estructura que una parroquia, jurisdicción nacional, sólo módulo PEREGRINACIONES). Lo da de alta la empresa en Administración > Movimientos y peregrinaciones.
- Perfiles nuevos: Responsable del movimiento (titular), Organizador (asignable en movimientos), Equipo de viaje y Participante (se dan solos). No cuentan en los usuarios del plan de una parroquia.
- Viaje: datos, varios destinos (Bolivia por municipio, exterior por ciudad), itinerario, opciones de precio (moneda por viaje: Bs, $us o €), delegaciones, equipo (organizador, coordinador de delegación, agencia).
- Inscripción: pública (por aceptar) o por el equipo (del registro o con datos). Al aceptar: persona en el registro de quien organiza y de su parroquia (reutiliza si coincide el documento), cuenta con perfil Participante y aviso por correo.
- Cobro: servicio desde la primera apertura hasta los meses de cierre tras el regreso; cobro mensual registrado solo (tarea cada 6 h); la empresa lo marca pagado o lo anula. Precios en el portal con calculadora.
- Pendiente (etapas 2 a 5): pago del servicio desde el sistema (QR y comprobante), pagos de los participantes (cuotas, adelanto, reembolsos), contabilidad simplificada, documentos y ficha médica, reuniones, actividades de recaudación, ayuda por participante con su código, colecta de becas, logística y reportes.
- Pendiente: la política de privacidad v2 debe mencionar a los participantes de viajes y su registro en la parroquia.

### Peregrinaciones: etapa 2 construida (2026-11-08): pagos, cuentas, reembolsos y pago del servicio
- Precio y plan: cada participante debe el precio de su opción; puede pagar todo de una vez o abonar cuando quiera, cualquier monto. El organizador fija cuotas ideales (monto o porcentaje del precio, con fecha límite entre hoy y la salida) sólo para saber quién va al día.
- Monto de inscripción (antes llamado adelanto): monto fijo, hasta el precio más bajo. Si el comprobante que sube el participante lo cubre (en la moneda del viaje), la inscripción queda confirmada y se le dice "¡Perfecto! Tu inscripción está confirmada"; si es menor, se le muestra el mensaje acordado para que coordine. Si ese pago se rechaza o se anula, vuelve a quedar sin confirmar (salvo que la hayan confirmado a mano). El organizador o el coordinador puede confirmarla a mano, devolver el dinero o retirar a la persona; nada se libera solo.
- Cuentas por viaje: de banco (con QR, para que paguen los participantes) y de efectivo (a cargo de un organizador o coordinador; el coordinador crea la suya). Cada cuenta tiene su moneda. Traspasos entre cuentas (depositar efectivo, cambiar moneda) con el monto que entra según el cambio real. El coordinador confirma y registra pagos de su delegación y deposita su efectivo en una cuenta de banco.
- Moneda distinta: quien confirma anota cuánto se abona en la moneda del viaje; no hay tipo de cambio fijo. Al participante se le recomienda pagar en la moneda del viaje.
- Contabilidad simplificada: ingresos y gastos por categoría (clasificador CATEGORIA_VIAJE, configurable por parroquia o movimiento), traspasos y reembolsos, con comprobante; saldos por cuenta y por moneda, y gastos por categoría. Una caja o cuenta sin enlace a Contabilidad no queda en negativo.
- Parroquias con Contabilidad: las cuentas en bolivianos son las suyas (la de banco se elige de Contabilidad; el efectivo va a la caja de cada persona) y cada movimiento del viaje entra con el centro de costo del viaje (tipo Peregrinación). Un traspaso entre dos cuentas suyas es transferencia; hacia o desde una cuenta en otra moneda, gasto o ingreso del viaje. No se registra en un mes cerrado.
- Reembolsos: tramos configurables (hasta N días antes de la salida se devuelve X %), si el monto de inscripción se devuelve, y un aviso propio del organizador (por ejemplo, ya contrató transporte). Se pueden cambiar en cualquier momento. El sistema sugiere el monto; devolver más queda como excepcional, siempre con motivo. Si el viaje se cancela, se sugiere devolver todo.
- Fechas: un pago, un ingreso, un traspaso o un reembolso va desde que se creó el viaje hasta hoy; un gasto puede ser anterior a la creación del viaje (confirmado 2026-11-08), nunca posterior a hoy; se registran hasta los meses configurados después del regreso (2 por defecto, lo cambia la empresa en la tarifa).
- Avisos: cumplida la fecha de cada cuota, correo a quien no llegó y lista al organizador y a cada coordinador (sólo su delegación). Una sola vez por cuota. Comprobante nuevo: correo al organizador y al coordinador; confirmado o rechazado: correo al participante.
- Pago del servicio: quien maneja los viajes paga cada cobro con el QR de una cuenta de la empresa y sube el comprobante; la empresa confirma (con referencia) o rechaza con motivo; ambos avisan por correo.
- Suspensión por cobro impago, contada desde que se generó el cobro: a los 15 días el viaje queda sólo para consulta (no recibe inscripciones ni cambios); a los 30, el equipo y los participantes no entran y quien maneja todos los viajes sólo ve el cobro para pagarlo. Los días se configuran en la tarifa. La empresa puede dar de 1 a 180 días de prórroga a un viaje o acordar un pago único que reemplaza los cobros mensuales (la excepción; no se deshace).
- Confirmado (2026-11-08): la inscripción se confirma al subir el comprobante que cubre el monto (y se revierte si se rechaza); la prórroga se da en días; la suspensión es por viaje; nada fijo en el código, todo desde la base (clasificadores, tarifa y cuentas).
- Pendiente (etapas 3 a 5): documentos y ficha médica, reuniones y acuerdos, actividades de recaudación, ayuda por participante con su código, colecta de becas, logística y reportes.

### Peregrinaciones: etapa 3 construida (2026-11-08): documentos, ficha médica y reuniones
- Documentos: el organizador define la lista del viaje, cada uno con su explicación o pasos, a quién se le pide (a todos, a menores de edad a la salida, si hay un destino en el exterior, o a quienes elija), si lleva fecha de vencimiento y una fecha límite opcional. La mayoría de edad se configura (MAYORIA_EDAD = 18). A un menor sin fecha de nacimiento conocida se le pide el documento por las dudas.
- El participante (o el equipo por él) sube el archivo; el organizador o el coordinador de su delegación lo aprueba o lo rechaza con motivo. Subir otro reemplaza al anterior. Si vence antes del regreso, se avisa al subirlo y se marca en rojo.
- Fecha límite no bloqueante: cumplida, el organizador y cada coordinador (sólo su delegación) reciben por correo la lista de quienes no lo entregaron, con su celular y correo, una sola vez.
- Ficha médica: grupo sanguíneo (clasificador GRUPO_SANGUINEO), alergias, enfermedades, medicamentos, seguro y observaciones, con hasta 3 contactos de emergencia (parentesco del clasificador PARENTESCO, ampliable). Queda en la cuenta del participante y se reutiliza en otros viajes; quien no tiene cuenta la tiene por inscripción. Preguntas propias del viaje (texto, sí o no, o una opción de una lista; obligatorias o no). Todo cifrado; la ven el participante, el organizador y el coordinador de su delegación; nunca la agencia ni la secretaría.
- Reuniones: para todo el viaje o una delegación, presencial (lugar opcional) o virtual, con enlace opcional. Una reunión de hoy en adelante se avisa por correo a los participantes; una pasada se registra para anotar sus acuerdos. Asistencia opcional: la marcan el organizador, el coordinador o el participante desde su cuenta (sólo el día de la reunión). Los acuerdos se ven en Mi peregrinación, sin correo.
- Fechas: fecha límite de un documento de hoy a la salida; vencimiento desde hoy sin tope; reunión desde la creación del viaje hasta el regreso.
- Pendiente: las reuniones por grupo de viaje se habilitan con la etapa de logística (grupos y sus coordinadores).
- Pendiente (etapas 4 y 5): actividades de recaudación, ayuda por participante con su código, colecta de becas, logística y reportes.

### Peregrinaciones: etapa 4 construida (2026-11-08): ayuda por participante, becas, fondo común y actividades
- Abonos: lo que otros aportan (ayuda, beca, fondo común, actividad) se descuenta de lo que debe cada participante y cuenta para confirmar su inscripción; un reembolso sólo devuelve lo que pagó la persona.
- Ayuda con código: en la página del viaje se escribe el código del participante y un correo; llega un enlace (válido 7 días) con su nombre y las cuentas con QR. Se sube el comprobante y el monto; se puede quedar anónimo (el participante no ve el nombre, el equipo sí). Avisos al participante y al equipo. Se abona al confirmarse, hasta el tope: lo que le falta pagar o el tope que fije el organizador, el menor. Lo que pasa el tope queda como excedente y el organizador decide en cada caso: al fondo común, a becas o devolverlo al donante.
- Becas: donación desde la página del viaje (sólo se publica el total y cuántas becas se otorgaron). El organizador asigna becas del fondo; el participante ve "Beca" en su cuenta. El fondo común se alimenta de excedentes y actividades y se asigna igual. Nadie recibe más de lo que le falta pagar.
- Actividades: tipo (clasificador TIPO_ACTIVIDAD_VIAJE, ampliable), fecha (desde la creación del viaje hasta el regreso), participantes que organizan y responsables. Los responsables declaran ingresos y gastos con comprobante; el organizador los confirma en una cuenta del viaje en su moneda (o los registra directo). Al cerrar se reparte la ganancia neta: en partes iguales, en montos fijados, o al fondo común; lo que sobra va al fondo común. Por ahora se venden en persona.
- Ayuda y becas se reciben con el viaje en curso hasta la salida.
- Decisiones mías a confirmar (pedidas con "continúa"): se reparte la ganancia neta, no lo bruto; el fondo común lo asigna el organizador en cada caso; el participante ve el nombre de quien lo ayudó salvo que pida anonimato; las actividades todavía no se venden en línea (tickets, rifas numeradas y QR de las actividades quedan para la siguiente etapa).
- Corrección: los avisos automáticos de cuotas y de documentos (etapas 2 y 3) no podían descifrar los nombres al correr sin sesión, y la ficha guardada con la clave de otro organizador no se podía leer. Ahora el módulo descifra con una función interna (sólo la usan funciones que ya validan permisos) y el proceso diario corre con la clave maestra. Las pruebas ahora simulan la falta de sesión.

### Peregrinaciones: etapa 5 construida (2026-11-08): logística, grupos de viaje, reportes y uso sin internet
- Transporte: cada vehículo de cada tramo, con tipo (clasificador ampliable), empresa, punto de encuentro, fecha y de qué hora a qué hora espera. Se asigna quién va en cada vehículo; no hay asientos. Lo cargan el organizador y la agencia.
- Hospedaje: establecimiento o casa de acogida (voluntarios, quizá del mismo movimiento o carisma), con o sin costo. Quien acoge se elige del registro o se escribe (cifrado). Fecha de entrada con de qué hora a qué hora esperan, y fecha de salida. Habitaciones con capacidad y varios participantes por habitación; la opción de precio es sólo informativa. El costo del hospedaje es informativo: el gasto se registra en Cuentas.
- Grupos de viaje: los arma el organizador; cada participante en un solo grupo. Coordinan personas del equipo o participantes con cuenta. El coordinador de grupo ve sólo la lista, la ficha médica y los contactos de emergencia de su grupo; no ve pagos. Pasa lista cuando lo necesite, sólo durante las fechas del viaje. Confirma cada encargo (alimentación, materiales) o avisa con motivo que no se pudo entregar. Convoca reuniones de su grupo.
- Reuniones: ahora también por grupo de viaje.
- Reportes en PDF y Excel: participantes y estado de cuenta, documentos pendientes, lista de emergencia, habitaciones, pasajeros por vehículo, ingresos y gastos. La agencia sólo ve habitaciones y vehículos.
- Sin internet (PWA): cada persona guarda en su dispositivo lo que ya puede ver: su viaje, transporte, hospedaje, ficha y contactos; quien cuida a otros (organizador, coordinador de delegación o de grupo) también la lista de emergencia de su gente. Un participante nunca lleva datos médicos de otros. Se guarda sólo si la persona lo pide, se borra al cerrar sesión y deja de estar disponible una semana después del regreso. Queda sin cifrar en el dispositivo: por eso se avisa que sea un celular propio. Pasar lista y confirmar encargos sí necesitan conexión.
- Parroquias: la página de la parroquia tiene la sección de peregrinaciones y, en su portada, un aviso de que está organizando una o varias.
- Decisiones mías a confirmar: fecha de los encargos entre la salida y el regreso; desde cuándo se borra lo guardado (una semana).
- Pendiente de decidir: página pública de los movimientos como adicional pagado (monto, y si condiciona también la inscripción en línea, la ayuda por código y las becas, que hoy funcionan para todos) y la venta en línea de actividades con tickets, rifas y QR.
- Pendiente: la política de privacidad v2 debe mencionar a quienes acogen peregrinos, la ficha médica y lo que se guarda en el dispositivo.

### Peregrinaciones: página pública como adicional (2026-11-09)
- Publicar un viaje le da su página con inscripción en línea, ayuda por código y becas. Un movimiento paga Bs 89 al mes por ella. Una parroquia con el módulo de página web no paga nada adicional; sin el módulo, paga Bs 39 al mes. Los montos se configuran en la tarifa.
- Se cobra el mes completo en cada mes en que el viaje estuvo publicado con el viaje en curso: desde que se publica con las inscripciones abiertas hasta que el viaje se finaliza o se cancela, o se deja de publicar. Se suma al cobro mensual del viaje y no tiene descuentos. Los viajes que ya estaban publicados al desplegar empiezan a pagar desde ese día, no hacia atrás.
- Marcar "Publicar" es lo que contrata la página: el formulario del viaje muestra el costo. El portal la muestra en los precios y la calculadora.

### Peregrinaciones: venta en línea de actividades (2026-11-09)
- Una actividad vende entradas y rifas numeradas en la página del viaje: el comprador reserva, paga por QR a una cuenta de banco del viaje y sube el comprobante dentro de las horas de reserva (24 por defecto). También se registran ventas en efectivo o por transferencia.
- Funciona igual que las campañas, con tablas propias del viaje, porque el dinero va a las cuentas del viaje y no a Contabilidad directamente. Un movimiento vende sin tener el módulo de campañas.
- Al confirmar, entra como ingreso de la actividad y cuenta para su reparto. El comprador recibe sus tickets con QR (dirección /tv/código); los controlan el equipo y los responsables de la actividad.
- La rifa se sortea a mano (se registran los números) o al azar en el sistema (entre lo vendido y confirmado, una sola vez), a elección de quien la configura. Sólo desde el día del sorteo y sin compras por resolver.
- Fechas: la venta abre desde que se creó la actividad y termina, como tarde, el día del evento o sorteo, que no pasa del regreso del viaje.

## Ajustes del portal, solicitudes y servicios extra (2026-11-09)

### Archivos dentro del sistema
- Las fotos y los PDF se abren en un visor en la misma página, con descargar y cerrar. El PDF se dibuja con pdf.js porque Android no muestra un PDF incrustado. Dependencia nueva del frontend: pdfjs-dist; hay que correr npm install al desplegar.

### Solicitudes
- Hay dos tipos: de parroquia y de movimiento (módulo de peregrinaciones). Cada parroquia tiene su botón Habilitar, que abre el formulario lleno; la solicitud queda atendida sola cuando ninguna parroquia está pendiente, y rechazada si se rechazaron todas.
- Se rechaza toda la solicitud o una de sus parroquias, con motivo, y a quien la hizo le llega por correo.
- Las parroquias de una solicitud tienen un solo párroco titular: la segunda copia sus datos, avisa que no se puede poner a otra persona, y lo que se corrige vale para todas. Si el correo corregido es de otro usuario, se rechaza.
- "Marcar como atendida" queda sólo para solicitudes antiguas sin parroquias en la lista.

### Grupos de la Iglesia
- Son un clasificador que administra la empresa (Movimientos y peregrinaciones, pestaña Grupos de la Iglesia), con su tipo. Quien solicita elige uno o pide que se cree; al habilitar se crea y queda en la lista. La lista inicial es una propuesta que la empresa debe revisar.
- El departamento es opcional. La cantidad de participantes de la solicitud es sólo una estimación: se cobra cada mes por los que se activen.

### Portal
- La solicitud es un diálogo que cambia según sea de parroquia o de movimiento. En la calculadora de peregrinaciones, una parroquia ve el mensaje para que su párroco inicie la solicitud; sólo un movimiento tiene el botón Pedir el servicio.
- Colaboradores pasa a Trabaja con nosotros, con explicación y un botón que abre el formulario ("Ofrecer mis servicios como").

### Soporte
- Botón flotante en el portal. Por tema (clasificador TEMA_SOPORTE) muestra por WhatsApp a quienes estén en horario, para que la persona elija. Fuera de horario, los horarios y una consulta escrita, que llega por correo y a Soporte en la administración.
- La empresa elige de sus colaboradores aceptados quién atiende, con su celular, sus días y horarios, y sus temas (Administración, Soporte). La zona horaria es la configuración SOPORTE_ZONA_HORARIA.

### Cobro de servicios extra
- Regla para todo servicio extra; por ahora, la transcripción. Al concluir queda un cargo que se puede pagar desde ese momento hasta el cobro de la siguiente mensualidad; si no, se suma solo a esa mensualidad.
- En cuotas: las pide la parroquia (3 por defecto, hasta 12) y las aprueba la empresa, que puede cambiar la cantidad; cada cuota va con una mensualidad.
- A los 15 días del plazo impago se suspende el acceso a los libros transcritos: no se buscan, no se ven, no se exportan ni se certifican. Al pagar, vuelve. Los días y las cuotas se configuran.
- Avisos por correo (2026-11-09), por cada cuota impaga y una sola vez cada uno: 7 días antes del plazo (`SUSCRIPCION_DIAS_AVISO`), 3 días antes de la suspensión (`SERVICIO_EXTRA_DIAS_PREVIO_SUSPENSION`) y el día de la suspensión. Los reciben el titular y los administradores de la parroquia; el de suspensión también llega al correo de avisos de la empresa. Una cuota con su pago enviado y por confirmar no se recuerda. Se revisa cada 6 horas.
- Corrección: los recordatorios de la suscripción mostraban mal la fecha (pg entrega un Date y se cortaba como texto). Ahora salen como día/mes/año.

### Privacidad
- La versión 2 queda como borrador: agrega viajes, ficha médica, casas de acogida, uso sin internet, compradores, solicitudes de movimientos y soporte. La empresa la revisa y la publica; conviene que la vea un abogado porque la ficha médica son datos de salud.
- Los datos para usar sin internet quedan en el dispositivo sin cifrar, y la política lo dice. Se podría mejorar.

## Seguridad de las cuentas (2026-11-09)

### Recuperar la contraseña
- Enlace por correo de un solo uso, que vence a los 60 minutos (`RECUPERAR_PASSWORD_MINUTOS`). Sólo se guarda su hash. La respuesta es la misma exista o no la cuenta.
- Al usarlo se desbloquea la cuenta, se cierran todas las sesiones y se avisa por correo. No deja la sesión abierta: hay que ingresar, con el segundo paso si corresponde.

### Verificación en dos pasos
- Código de 6 dígitos por correo en cada ingreso; no se recuerda el dispositivo. Vigencia e intentos: `CODIGO_CONFIRMACION_MINUTOS` y `CODIGO_CONFIRMACION_INTENTOS`. No se manda otro correo a la misma cuenta antes de `CODIGO_REENVIO_SEGUNDOS`.
- Obligatoria para los perfiles con `requiere_mfa` (hoy Superadministrador y Soporte). Los demás la activan en Mi cuenta, con contraseña y código.
- Los códigos equivocados cuentan para el bloqueo de la cuenta, igual que las contraseñas.
- Limitación aceptada: como el código va al correo, quien controle el correo de la persona puede recuperar la contraseña y pasar este paso. Protege de una contraseña filtrada, no de un correo tomado.

### Ingreso con Google
- Sólo para cuentas ya creadas, con el mismo correo y confirmado por Google. No crea cuentas. Pide sólo correo e identificador.
- Quien tiene segundo paso lo usa también al entrar con Google.
- El primer ingreso liga la cuenta de Google; otra cuenta de Google con ese correo se rechaza. Si cambia el correo del usuario, la liga se borra.

### Mi cuenta
- Nueva página, desde el nombre en la barra superior: contraseña, verificación en dos pasos y estado del ingreso con Google. Se abre aunque la persona no tenga parroquia ni movimiento.
- Cambiar la contraseña cierra las demás sesiones.

## Usuarios de los movimientos (2026-11-09)

- Nadie necesita una parroquia. El movimiento es el lugar de trabajo de su gente: Responsable, Organizador, Equipo de viaje y Participante entran a él directamente. Elegir la parroquia de origen al inscribirse sigue siendo opcional.
- Una persona sin ningún lugar (por ejemplo, retirada de su último viaje o de un movimiento suspendido) ve un aviso claro y puede abrir Mi cuenta. Lo demás sigue pidiendo un lugar.
- Dentro de un movimiento el sistema habla de movimiento y de personas, no de parroquia ni de feligreses. El menú y los accesos toman el nombre de `nombre_movimiento`, `titulo_movimiento` y `descripcion_movimiento`; las tablas internas y las rutas no cambian.
- La verificación en dos pasos sigue siendo opcional para Responsable y Organizador (decisión del 2026-11-09).

### Avisos de acceso
- Quien ya tiene cuenta y recibe acceso a una parroquia o a un movimiento conserva su contraseña y recibe un aviso por correo. Vale al habilitar un movimiento o una parroquia y al agregar un usuario. Si el correo falla, la asignación queda hecha y se avisa a quien la hizo.

### Cambio de responsable
- Lo hace sólo la empresa, a pedido del movimiento, con motivo obligatorio (de 5 a 300 caracteres). Queda en el historial del movimiento (`peregrinaciones.cambios_responsable`).
- El nuevo responsable se elige de quienes ya trabajan en el movimiento (Organizador o Equipo de viaje). Si es otra persona, se escriben sus datos: si ese correo no tiene cuenta, se crea y recibe su contraseña temporal.
- Quien deja de ser responsable se queda sin acceso al movimiento, también si tenía una sesión abierta. Aparece en Usuarios como Organizador retirado: el nuevo responsable puede reactivarlo si debe seguir colaborando. Sus inscripciones como participante no cambian (decisión del 2026-11-09).
- El motivo queda sólo en el historial; no se envía por correo a ninguno de los dos (confirmado el 2026-11-09).
- Responsable y Organizador son perfiles distintos: los dos manejan todos los viajes y el registro de personas, pero sólo el Responsable administra Usuarios y Clasificadores, y la suscripción está a su nombre.

### Página del viaje
- Se muestra cuando ya llegaron los países, monedas y usuarios. Antes, si se abría Editar destinos muy rápido, el País aparecía vacío y faltaba el Municipio.

## Auditoría y usuarios globales (2026-11-09)

### Auditoría
- Administración > Auditoría (Superadministrador y Soporte) muestra todos los cambios y todos los ingresos, con IP y navegador. Mi parroquia > Auditoría (párroco o responsable del movimiento) muestra sólo los cambios de su lugar y los ingresos de su gente, sin IP ni navegador. Los demás perfiles no la ven.
- Cambios: quién, cuándo, en qué lugar, qué se cambió (con nombre legible y módulo) y el antes y después de cada campo. Los datos cifrados y las contraseñas nunca se guardan.
- Filtros: desde y hasta (de lo que se guarda a hoy; por defecto los últimos 7 días), persona, lugar (sólo la empresa), qué se cambió, tipo de cambio; en ingresos, el resultado y el correo escrito (sólo la empresa). Se ven de a 50.
- Se guarda 2 años (`AUDITORIA_RETENCION_DIAS`, mínimo 30, se cambia en Configuración); una tarea diaria borra lo anterior.

### Usuarios globales
- Administración > Usuarios: todas las cuentas, con búsqueda y filtros (bloqueadas, suspendidas, de la empresa, sin parroquia ni movimiento). El detalle muestra dónde trabaja, los últimos ingresos y lo que la empresa hizo con la cuenta.
- Soporte: desbloquear, cerrar sesiones y enviar el enlace de recuperación. Superadministrador, además: suspender o reactivar, corregir el correo y quitar los dos pasos, con motivo obligatorio. La empresa nunca ve ni escribe contraseñas.
- Suspender cierra las sesiones en el acto; la cuenta no entra a ningún lugar hasta que la reactiven. Corregir el correo cierra las sesiones, anula los códigos pendientes y avisa al correo anterior y al nuevo. Quitar los dos pasos avisa por correo; no se puede si el perfil la exige.
- Equipo de la empresa (sólo Superadministrador): agrega, quita o devuelve el acceso de Soporte y Superadministrador. Nadie se quita su propio acceso y el sistema nunca queda sin un Superadministrador.
- Confirmado el 2026-11-09: Soporte no atiende cuentas de Superadministrador; suspender no avisa por correo a la persona; Soporte, que antes no tenía ninguna pantalla, ve sólo Usuarios y Auditoría.
- Corrección: una cuenta suspendida pierde la sesión aunque la hubiera abierto en el mismo segundo.

## Respaldo y seguridad (2026-11-09)

### Respaldo descargable
- El respaldo nocturno ahora lleva la base y los archivos subidos en un solo archivo cifrado. Antes no incluía los archivos.
- Se descarga desde Administración > Respaldos (sólo Superadministrador, sin código adicional). Cada descarga queda registrada. Pasados 7 días sin descargar (`RESPALDO_DIAS_RECORDATORIO`), correo a los Superadministradores, que se repite cada 7 días, y el acceso directo de Inicio muestra los días.
- La descarga se envía por partes, sin cargar el archivo en memoria.

### Clave maestra
- `rotar-clave-maestra.mjs` vuelve a cifrar con la nueva las claves de cada parroquia (dentro de PostgreSQL) y los permisos de Google Calendar, en una sola transacción, y comprueba que todo se lee. Sin `--aplicar` sólo prueba. Con una clave actual equivocada no cambia nada.

### Uso sin internet
- Lo guardado en el celular va cifrado con un PIN de 6 dígitos que elige la persona (AES-GCM, clave derivada con PBKDF2 de 310.000 vueltas). Se pide al abrir sin internet; en la misma visita no se vuelve a pedir. Tras 5 PIN equivocados se borra. Si lo olvida, con internet elige uno nuevo y se vuelve a guardar.
- Lo guardado antes sin cifrar se borra solo: hay que volver a guardarlo con PIN.
- Limitación: un PIN de 6 dígitos frena a quien toma el celular, no a quien copie los datos y los pruebe con una computadora.

### Acuerdos de confidencialidad
- Tres acuerdos: equipo de la empresa (Superadministrador, Soporte, operadores y transcriptores), personal de parroquias y movimientos (todos los perfiles de la parroquia menos el titular y los participantes) y equipo de viaje (organizadores y equipo de viaje). El grupo de cada perfil está en `wf_perfiles.grupo_confidencialidad`.
- La empresa redacta, publica y retira versiones en Administración > Confidencialidad. Quien tenga uno publicado sin aceptar no usa el sistema (ni con la sesión abierta) hasta aceptarlo; queda quién, cuándo, la versión y la IP.
- Los tres textos iniciales son borradores sin publicar: no se pide nada hasta que la empresa los revise y publique. Conviene que los revise un abogado.

## Límites del plan (revisado el 2026-11-09)

- Ya se aplicaban: usuarios y templos del plan, la cantidad de parroquias (la ajusta la empresa al habilitar), el bloqueo de escritura con la suscripción vencida o suspendida, y los módulos adicionales en las escrituras (por el flujo) y en las consultas.
- Corregido: catequesis respondía sus consultas sin el módulo contratado. Ahora, como los demás, sin el módulo no se ve ni se escribe; al volver a contratarlo los datos siguen ahí.

## Registro directo (2026-11-09)

- Parroquias y movimientos se registran solos desde el portal, en el mismo diálogo de la solicitud, con la opción "Empezar ahora". Se ofrece sólo si hay un contrato publicado y `REGISTRO_DIRECTO` está en SI; si no, queda sólo la solicitud.
- El correo se confirma con un código. Si ya tiene cuenta, entra con su contraseña de siempre y lo nuevo queda en esa cuenta (y en su suscripción); si no, elige su contraseña, que nunca viaja por correo.
- Elige su plan como en la solicitud (templos, usuarios y módulos) y el municipio de cada parroquia o de la sede del movimiento. Una parroquia del directorio que ya está registrada no se puede volver a registrar.
- Acepta en línea el contrato publicado: queda quién, cuándo, la versión y la IP, y vale como contrato firmado para pagar. La empresa puede pedir igual el firmado.
- Se guarda como una solicitud con origen REGISTRO_DIRECTO y se habilita en el acto a nombre del usuario interno "Registro automático" (sin contraseña, no puede ingresar). Empieza con el uso gratis de la promoción vigente; sin promoción, como hoy, queda por pagar.
- La empresa recibe un aviso por correo, ve el alta en Solicitudes y en la auditoría, y suspende la parroquia o el movimiento si no es real.

## Avisos masivos (2026-11-09)

- Administración > Avisos: los redactan y envían el Superadministrador y Soporte.
- A quién: sólo titulares (párrocos y responsables de movimiento) o todo el personal de esos lugares, menos los participantes de viajes; filtrados por tipo de lugar, diócesis y estado de la suscripción. Antes de enviar se ve a cuántas personas les llegaría.
- Cuándo: ahora o programado, de ahora a 90 días (`AVISOS_DIAS_PROGRAMAR`), en la hora de Bolivia. Mientras no sale, se cancela. Los destinatarios se calculan cuando sale.
- Llega por correo y como aviso en Inicio hasta que la persona lo marca como leído. Los correos salen por tandas cada 5 minutos (`AVISOS_CORREOS_POR_TANDA`, 40) para no pasar el límite diario del proveedor; un correo que falla queda anotado y no se reintenta, pero el aviso igual se ve en Inicio.
- La lista muestra cuántos correos salieron, cuántos fallaron y cuántos lo leyeron.

## Clasificadores generales (2026-11-09)

- Administración > Clasificadores (sólo Superadministrador): las 55 listas comunes a todas las parroquias y movimientos.
- Valores que el sistema usa por su código (bolivianos, Bautismo, Caja, Efectivo, CI nacional...) sólo se ven (`par_clasificador.de_sistema`, 75 hoy). Se marcan los que usan las funciones de la base y los que usa el código de la aplicación; si se agrega lógica que use otro código, hay que marcarlo en su migración.
- Listas sólo para ver (`edicion = 'SOLO_VER'`, 19): las de cantidad fija (sexo, días, precisión de fecha, tipos de cuenta y de misa) y las que guardan datos extra complejos (tipos de sacramento, conceptos de arancel, categorías de viaje, entre otras). Grupos de la Iglesia sigue en su propia pantalla.
- Datos extra con formulario guiado y validación en la base (`par_clasificador_campos`): monedas (símbolo y decimales), medios de pago, países (código ISO y un solo país del sistema), redes sociales (dominio), billetes y monedas (tipo y valor) y tipos de documento (formato y mensaje).
- Un interruptor por lista decide si las parroquias agregan valores propios. Al apagarlo, lo que ya agregaron se conserva.

## Contabilidad de la empresa (2026-11-09)

- Usa el mismo módulo de contabilidad de las parroquias, en un lugar interno "Contabilidad de la empresa" (`parroquias.tipo = 'EMPRESA'`, `parroquia.f_lugar_empresa()`). No aparece en las listas de parroquias, no cuenta para límites ni recibe avisos, y tiene sus propias categorías (suscripciones, servicios extra, peregrinaciones, hosting, dominio, correo, capacitaciones, publicidad, eventos, comisiones, devoluciones, herramientas, impuestos, otros).
- Entra el Superadministrador y el perfil nuevo "Contabilidad de la empresa", que se da en Administración > Usuarios.
- Entran solos: los pagos de suscripción confirmados (separados en mensualidad y servicios extra), los cargos de peregrinación pagados y las devoluciones. Se cargaron también los pagos confirmados anteriores. Cada cuenta de cobro de la empresa tiene su cuenta contable.
- Comisiones automáticas: transcripción Bs 1,50 por partida transcrita, al quedar pagado el trabajo; comercial 20 % de cada pago confirmado durante 12 meses desde el primer pago, para el comercializador asignado a la parroquia o movimiento. Una tarifa general (`COMISION_TRANSCRIPCION_PARTIDA`, `COMISION_COMERCIAL_PORCENTAJE`, `COMISION_COMERCIAL_MESES`) y comisiones propias por colaborador. Se pagan agrupadas por persona y el pago entra como gasto; se anulan con motivo.
- Gastos programados (hosting, dominio, correo...): mensual, trimestral, semestral, anual o cada dos años; el próximo vencimiento va de hoy a dos años. Se avisa por correo `GASTO_PROGRAMADO_DIAS_AVISO` (7) días antes, una vez por vencimiento. Al registrar el pago entra como gasto y pasa al siguiente vencimiento.
- Sostenibilidad: ingresos y gastos de los últimos 12 meses, saldo, costo fijo mensual, ingreso mensual de las suscripciones al día y cuántos meses cubre el saldo. Para esto último se usa el mayor entre el gasto promedio de los meses cerrados y el costo fijo mensual.

## Ayuda y tickets de soporte (2026-11-10)

### Artículos de ayuda
- Los escriben el Superadministrador y Soporte en Administración > Artículos de ayuda: borrador, publicado o archivado. Formato del texto: "# " título, "- " lista, línea en blanco entre párrafos.
- Cada artículo elige si es público (portal, sin sesión) o sólo para usuarios con sesión, y en ese caso, opcionalmente, para qué perfiles.
- Se agrupan por módulo (clasificador `MODULO_AYUDA`, con las rutas de cada módulo tomadas de los menús). El botón de ayuda de cada pantalla ofrece los artículos de su módulo.
- Búsqueda sin importar acentos. Lo que se buscó sin encontrar nada se guarda 90 días para que soporte vea qué falta; se descarta cuando ya se atendió.
- Los lectores marcan si les sirvió (una vez por usuario o por conexión en el portal; se puede cambiar). Soporte ve lecturas y porcentaje de utilidad.
- Centro de ayuda público en `/centro-de-ayuda`, enlazado desde el pie del portal y desde el botón de soporte, que busca en la ayuda antes de ofrecer los temas.

### Tickets
- Los abre el personal de parroquias y movimientos, no los participantes de viajes, también con la suscripción vencida o suspendida. Los ven quien lo abrió y el titular del lugar.
- Llevan tema (`TEMA_SOPORTE`), asunto, conversación y hasta 3 archivos por mensaje (PDF, JPG o PNG de hasta 5 MB). Al escribir el asunto se sugieren artículos parecidos.
- Soporte responde, adjunta un artículo y asigna un responsable. Quien responde primero queda como responsable. Los avisos por correo van al responsable o, sin responsable, a todo soporte; y al solicitante en cada respuesta.
- Resuelto: el solicitante confirma y califica de 1 a 5, o responde y se reabre. Si no hace nada, se cierra solo a los `TICKET_DIAS_CIERRE` (7) días.
- Una consulta del portal se responde como ticket desde Tickets de soporte > Del portal (también desde Soporte > Consultas). La persona sigue por un enlace privado que llega por correo: vale `TICKET_ENLACE_DIAS` (30) días y cambia en cada respuesta de soporte. En la base sólo queda su huella.
- Los datos de contacto de una consulta del portal quedan como en las consultas: sin cifrar, porque soporte trabaja fuera de las parroquias y no usa sus claves.

## Celebrantes y directorio de parroquias (2026-11-10)

### Asignación automática de celebrantes
- Disponibilidad: sin cruce con otra misa o sacramento, y sin ausencia registrada. Equidad: el que menos misas tiene en el mes; al empatar, el que menos tiene en el año alrededor de la fecha.
- Sólo se asignan solos los sacerdotes y obispos propios y activos; los colaboradores externos se eligen a mano.
- Al generar las misas de un horario sin celebrante, o con el suyo ocupado, se asigna solo. Se apaga por parroquia con el parámetro `MISA_ASIGNACION_AUTOMATICA`.
- Misas > Asignar celebrantes completa las misas sin celebrante de un rango (de hoy a la fecha máxima de programación). Las ya asignadas no cambian.

### Ausencias del clero
- Se registran en la ficha del sacerdote o diácono: desde hoy a un año adelante, y hasta 90 días cada una, con motivo. No se pueden cruzar dos ausencias.
- Al registrarla, sus misas programadas de esos días quedan sin celebrante. Se avisa cuántas, y cuántos sacramentos programados hay que revisar. Mientras dure, no se le asigna nada, ni a mano ni solo. Se puede anular.

### Directorio de parroquias
- Página pública `/parroquias`, enlazada en el menú y el pie del portal. Busca por nombre, municipio o dirección, sin importar acentos ni el orden de las palabras, y filtra por diócesis. Muestra las misas de hoy y lleva a la página de cada parroquia (la ficha básica o la completa con el módulo).
- Aparecen todas las parroquias activas, salvo las que lo apaguen en Mi parroquia > Página web. Los movimientos y el lugar interno de la empresa no aparecen.

## Modo local (2026-11-10)

- La parroquia instala el sistema en su servidor con `docker/local` (`instalar.sh` o `instalar.ps1`): claves nuevas, el sistema levantado y el código de instalación (`XXXX-XXXX-XXXX`).
- La empresa emite la licencia en Administración > Instalaciones locales: se elige la suscripción, se escribe el código y la vigencia sale de lo pagado (o del uso gratis); no se escribe. La licencia es un texto o archivo `.licencia` firmado con Ed25519. La clave privada sólo está en el servidor central (`LICENCIA_CLAVE_PRIVADA`) y la pública va dentro del código (`backend/src/config/licencia.js`).
- Al cargarla la primera vez, el instalador crea las parroquias de la suscripción y la cuenta del titular, con una contraseña temporal que se muestra una sola vez y se cambia al ingresar. La suscripción local no vence por su cuenta: manda la licencia.
- La firma, el código de instalación y la fecha los verifica el programa, no la base. Cambiar la fecha en la base, cargar una licencia de otra instalación o atrasar el reloj del servidor no extiende nada.
- Vencida: se ingresa y se consulta, pero no se registra ni se cambia. Arriba aparece un aviso desde 30 días antes del vencimiento.
- Renovación: si hay internet, sola cuando faltan 15 días, o con «Renovar por internet» en la página Licencia. Si la suscripción tiene más tiempo pagado, el servidor central emite y entrega otra licencia. Sin internet, se carga la licencia nueva que envía la empresa. Una licencia revocada no se renueva.
- Sin internet los correos se escriben en el registro de la API. En la red de la parroquia la sesión funciona por HTTP (`COOKIE_SEGURA=false`).
- Pendiente para después: pasar los datos de una instalación local a la nube (cambio de plan) con la entrega de datos.

## Contabilidad del Párroco Control y donaciones al proyecto (2026-11-10)

- El lugar interno de la contabilidad de la empresa y su perfil se llaman "Contabilidad del Párroco Control". Allí no se muestran Arquidiócesis, Cajitas de diezmo, Cajas y arqueo, Permisos, Reiniciar contabilidad ni el acceso "Dinero por confirmar": la empresa da el servicio, cobra por transferencia y no remite nada.
- Donaciones ("Apoya este proyecto" en el portal): la empresa la activa en Cobros > Donaciones, escribe el mensaje y elige una cuenta de cobro activa con QR (se elige, no se repite).
- Quien apoya deposita y sube el comprobante y el monto. Nombre y correo son opcionales; sin nombre la donación es anónima y la constancia dice "Donante anónimo". Recibe un enlace privado para seguirla (sólo se guarda su huella); con correo, también se le escribe.
- La constancia (DON-año-número) se emite cuando el equipo confirma el depósito: se descarga con el enlace o llega adjunta al correo, y la donación entra sola como ingreso en la categoría "Donaciones al proyecto". Si el depósito no llegó, se rechaza con motivo. La constancia no es una factura.
- El portal no muestra montos ni nombres de quienes apoyan.

## Inicio por perfil y estadísticas (2026-11-11)

- El Inicio se arma con bloques según los roles. El perfil de mayor responsabilidad decide el orden (Párroco > Administrador > Contador > Secretaría > Vicario o Diácono > otros) y debajo van los bloques de los otros perfiles.
- Empresa: crecer en suscripciones (pendientes, indicadores, altas e ingresos por mes, situación, planes, módulos, las que vencen y las solicitudes nuevas). Soporte: tickets por atender, estados, temas y semanas.
- Párroco: aviso de la suscripción, agenda del día y la semana, estado de situación de la contabilidad, la parroquia en números (según los módulos contratados) y la atención.
- Contador: aviso de la suscripción, estado de situación con alertas (entregas por confirmar, meses sin cerrar, cajas sin arqueo, saldos negativos, gastos mayores que ingresos, ajustes por autorizar) y talonarios.
- Secretaría: registros rápidos en dialog sobre el Inicio (intención de misa, sacramento, catequesis, certificado, feligrés), su caja, talonarios y la agenda.
- Vicario y diácono: su agenda (sólo lo asignado) y sus misas y sacramentos.
- El aviso de la suscripción (párroco titular y contador) dice la fecha desde la que la parroquia sólo podrá consultar.
- Estadísticas (como en el SINNA, con Chart.js): la empresa genera suscripciones, solicitudes, ingresos, tickets y transcripciones; el párroco, los reportes de sus módulos (sacramentos, misas, intenciones, catequesis, cobros, contabilidad, feligreses). Cada gráfica cuenta o suma por una variable, con filtros; se descarga como imagen y todo junto en Excel. Rango de fechas: hasta hoy como máximo.

## Qué es Párroco Control, redes sociales y publicaciones (2026-11-11)

- "Qué es Párroco Control": resumen en el portal con «Conocer más», y página propia (/quienes-somos) con secciones, la tabla «Del canon al sistema» y las fuentes. El contenido inicial se redactó del trabajo de grado (cap. I y 3.1); la empresa lo edita en Sistema > Portal.
- Redes de la empresa (Sistema > Portal): logo de la red, nombre de la cuenta y enlace en otra pestaña. El pie del portal las muestra sólo si hay alguna configurada.
- Logos: simple-icons (dominio público). Redes: Facebook, Instagram, YouTube, TikTok, WhatsApp, X, Telegram, Threads, Spotify y «Otro sitio web». LinkedIn no está porque la marca pidió retirarla de la librería.
- Parroquias: sus redes llevan el nombre de la cuenta y se muestran en la portada con su logo. Publicaciones de redes (módulo de página web, perfil con avisos): tarjeta con el logo de la red, título, texto breve, foto opcional (JPG o PNG de hasta 2 MB) y enlace; no se incrusta código de las redes.
- Vigencia de una publicación: desde hoy o una fecha futura; la fecha de fin es opcional (sin fin, queda hasta que se retire) y, si se indica, igual o posterior al inicio. Hasta 30 vigentes por parroquia.

## Barra inferior, solicitud por pasos, videos y avisos con campana (2026-11-24)

- Portal y sistema: la navegación va en una barra inferior fija en todas las pantallas (también en la computadora); arriba sólo quedan el logo, la campana de avisos, el claro/oscuro y el ingreso. El contenido reserva el espacio de la barra para que nada quede debajo.
- Portal: Inicio, Módulos, Peregrinaciones, Solicitar y Menú. Los planes y los montos ya no se ven a primera vista: «Solicitar» abre un dialog por pasos (qué necesita, el plan y recién después los datos).
- Peregrinaciones es una tarjeta doble entre los módulos, sin montos: para qué sirve, a quiénes va dirigido (parroquias, movimientos, carismas y grupos por departamento o a nivel nacional) y sus funcionalidades en el detalle.
- Videos de presentación (Sistema > Portal > Videos): en «¿Qué es Párroco Control?» o en la tarjeta de un módulo (Peregrinaciones incluida). Cada video tiene versión horizontal (computadora) y vertical (celular); se muestra la que va con la pantalla y, si falta, la otra. Hasta 150 MB por archivo y 6 videos por lugar (configurable). Los respaldos no incluyen los videos.
- En el servidor, el nginx del host debe aceptar los videos: copiar el bloque `location ~ ^/api/empresa/portal/videos…` de docker/nginx-host y recargar nginx.
- Combos: las etiquetas usan guion simple (Achacachi - La Paz) y la búsqueda compara palabra por palabra, sin tildes ni guiones.
- Avisos de la empresa: días de publicación (7 por defecto) y popup opcional con sus días (3 por defecto), que obliga a pulsar «Ya he leído» y después no vuelve a abrirse. Se releen desde la campana mientras estén publicados; el número rojo cuenta los no leídos. Nuevos destinatarios: personal de la empresa, colaboradores aceptados con cuenta, transcriptores y la página pública (sin correo; lo leído se recuerda en el navegador).
- Módulos del portal: arriba los incluidos en el plan; debajo los adicionales en una sola fila deslizante, con borde dorado neón, que avanza sola (se pausa con el mouse o el foco y se detiene al moverla). Peregrinaciones la encabeza con el espacio de dos tarjetas.

## App de Android e instalación en equipos (2026-11-24)

- Se instala desde el botón «Instalar» del portal y de la página de cada parroquia: en Android descarga el APK (`/descargas/parroco-control.apk`); en Windows o Mac instala la app del navegador; en iPhone explica «Agregar a inicio». Por ahora sin Play Store. Detalle en docs/app-movil.md.
- La app abre en el portal público; con sesión entra directo al sistema.
- Quien trabaja en una parroquia: el equipo recuerda la página pública de su parroquia; al cerrar sesión vuelve a ella (no al portal de la empresa) y la app abre ahí. Se recuerda la última parroquia elegida. El personal de la empresa no cambia su página al dar soporte. Al vencer la sesión se sigue yendo al ingreso, para volver a entrar.
- Sin conexión: no se amplía. Una franja avisa «Sin conexión a internet»; sólo los viajes guardados de Peregrinaciones se usan sin internet, igual que antes.
- En la app: sin ingreso con Google (falta el cliente OAuth de Android); las descargas se guardan en Documentos/Parroco Control y se comparten; los respaldos de la empresa se descargan desde una computadora.
- Servidor: crear `/var/www/parroco-control/descargas`, levantar de nuevo `web` (monta esa carpeta) y aplicar la migración `1838700000000`.
- Pendiente: probar en un teléfono las subidas de fotos y comprobantes, el avance de la subida de videos, los enlaces a WhatsApp y redes, y las descargas.

## Fotos del portal y PDF de las versiones del contrato (2026-11-29)

- Fotos de parroquias (Sistema > Portal > Imágenes), por lugar: portada, tarjeta de Peregrinaciones, «Los datos de tus fieles, bien cuidados», galería «Cada comunidad tiene su historia» y fondo del inicio de sesión (en la computadora).
- Rotación: en cada visita el portal elige al azar entre las fotos visibles de cada lugar; una por lugar y cinco en la galería (la primera más grande). Una foto se puede ocultar (sale de la rotación sin perderla) o quitar.
- La portada, Peregrinaciones, la sección de seguridad y el inicio de sesión deben conservar al menos una foto visible; la galería puede quedar vacía y entonces no se muestra. Si el portal no responde, se usan las fotos que vienen con el sistema.
- Las fotos que ya traía el sistema quedan registradas como «Del sistema»: al quitarlas no se borra ningún archivo. Las nuevas se achican en el navegador a 1920 píxeles y se suben en WebP (JPG, PNG o WebP de hasta 5 MB; hasta 20 por lugar, configurable). Se guardan en el disco de la API (`portal-imagenes`), como los videos.
- Contratos: cada versión publicada (la vigente y las retiradas) se descarga en PDF desde Sistema > Contratos, como modelo. Los datos de la empresa se llenan; los de cada párroco, el plan, los montos y la fecha salen como «________».
- Servidor: aplicar las migraciones `1838900000000` y `1839000000000` (con `1838800000000`, ver más abajo).

## Correcciones de la contabilidad de la empresa (2026-11-29)

- La corrida completa de pruebas sobre una base limpia dio 375 de 377. Las dos fallas estaban en la contabilidad de la empresa, no en los módulos de la parroquia.
- Entrega de dinero entre cajas: el acceso directo «por confirmar» se ocultaba porque la función de accesos lo buscaba por su número (98), que cambia según el orden en que se crean los datos. La migración `1838800000000` lo identifica por su función (`contabilidad.f_contar_por_confirmar`).
- Gastos programados: la prueba calculaba en JavaScript el siguiente vencimiento y la zona horaria y los fines de mes lo corrían un día. Ahora la fecha esperada se calcula en PostgreSQL, igual que en el sistema.
- Resultado: 377 de 377 pruebas aprobadas.
- Servidor: aplicar la migración `1838800000000` junto con `1838900000000` y `1839000000000`.
