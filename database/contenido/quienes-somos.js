// Contenido inicial de "Qué es Párroco Control", redactado a partir del trabajo de grado (TG2, ajustado 2026):
// capítulo I (introducción, problema, justificación, límites) y 3.1 (fundamento eclesial y canónico, matriz de
// trazabilidad). La empresa lo edita después desde Sistema > Portal.
export const QUIENES_SOMOS = {
  titulo: '¿Qué es Párroco Control?',
  resumen: 'Párroco Control es una plataforma web hecha en Bolivia para que las parroquias católicas lleven sus libros, sacramentos, Misas, economía y bienes en orden, como lo pide el derecho de la Iglesia. Libera tiempo de oficina para lo que importa: la atención pastoral de los fieles.',
  secciones: [
    {
      titulo: 'Una plataforma para la vida de la parroquia',
      texto: 'Párroco Control reúne en un solo lugar los procesos administrativos y de gestión de la parroquia: las solicitudes y los libros de sacramentos con sus certificados, la programación de Misas e intenciones, el clero y sus colaboradores, la catequesis, la contabilidad con sus cierres y reportes, los bienes, el personal, los grupos y campañas, y la página web de cada parroquia.\n\nFunciona en el celular y en la computadora, sin instalar programas en la oficina. Cada parroquia ve sólo su información, y un párroco que tiene varias parroquias a su cargo las administra desde la misma cuenta.',
    },
    {
      titulo: 'Por qué existe',
      texto: 'En muchas parroquias de La Paz los registros todavía se llevan en libros manuscritos, cuadernos y hojas de cálculo aisladas. Así es difícil asegurar la exactitud, la conservación y la disponibilidad de la información que el derecho de la Iglesia exige, y la atención se vuelve lenta: en la encuesta que dio origen al proyecto, el 60 % de los fieles tuvo que ir dos o más veces a la oficina para entregar requisitos, y el 69,2 % no sabía cuándo estaban disponibles los sacerdotes.\n\nPárroco Control nace para que los fieles conozcan requisitos y horarios, soliciten servicios sin desplazamientos innecesarios y consulten el estado de sus trámites, y para que la memoria sacramental de cada comunidad quede protegida.',
    },
    {
      titulo: 'Fundada en el derecho de la Iglesia',
      texto: 'El Código de Derecho Canónico define la parroquia como «una determinada comunidad de fieles constituida de modo estable en la Iglesia particular, cuya cura pastoral, bajo la autoridad del Obispo diocesano, se encomienda a un párroco, como su pastor propio» (can. 515 §1).\n\nEsa misión pastoral descansa sobre deberes administrativos concretos: llevar con exactitud los libros de bautizados, matrimonios y difuntos y guardarlos diligentemente (can. 535 §1), registrar las Misas encargadas y su cumplimiento (can. 958 §1), mantener un inventario de los bienes (can. 1283), llevar con orden los libros de entradas y salidas (can. 1284 §2, 7.º) y rendir cuentas al Ordinario y a los fieles (can. 1287). Todo con la diligencia de un buen padre de familia (can. 1284 §1).\n\nPárroco Control se diseñó a partir de esas normas, en una jerarquía explícita: primero el derecho y el magisterio de la Iglesia, después la legislación boliviana y, por último, la ingeniería de software. Una herramienta que facilita ese cumplimiento libera tiempo para la cura pastoral, que es la finalidad del oficio del párroco (can. 519).',
    },
    {
      titulo: 'La ofrenda no es un precio',
      texto: 'El ministro «ha de procurar siempre que los necesitados no queden privados de la ayuda de los sacramentos por razón de su pobreza» (can. 848), y en las Misas debe evitarse «hasta la más pequeña apariencia de negociación o comercio» (can. 947). La Congregación para el Clero (2020, n. 118) recuerda que la ofrenda es un acto libre y no un precio a pagar.\n\nPor eso el sistema habla de ofrenda y no de precio, permite registrar exenciones como una operación normal y valida que cada intención tenga su propia Misa (can. 948). Las ofrendas hechas para un fin determinado se siguen hasta su destino (can. 1267 §3).',
    },
    {
      titulo: 'Cuidamos a las personas',
      texto: 'Nadie puede lesionar ilegítimamente la buena fama ni violar el derecho de cada persona a proteger su intimidad (can. 220), y el sigilo sacramental es inviolable (can. 983 §1). Por eso los datos personales se guardan cifrados, cada perfil ve sólo lo que necesita, todo cambio queda en una auditoría y el sistema no registra nada por persona sobre el sacramento de la Reconciliación.\n\nLos certificados sobre el estado canónico se imprimen para la firma del párroco y el sello parroquial, como pide el can. 535 §3. La plataforma no sustituye a los libros físicos: su valor canónico y su conservación dependen de lo que disponga la autoridad eclesiástica.',
    },
    {
      titulo: 'Hecho en Bolivia',
      texto: 'Párroco Control nació como un proyecto de grado boliviano y responde a la realidad local: cobro en bolivianos con QR, facturación boliviana, aranceles configurables según cada jurisdicción, atención presencial en La Paz y la entrega ordenada de la parroquia cuando el párroco es trasladado, porque la información pertenece a la parroquia y no a quien la administra (can. 522; Congregación para el Clero, 2020, n. 107).',
    },
  ],
  canones: [
    { canon: '515 §1', exigencia: 'La parroquia, comunidad estable confiada a un párroco', respuesta: 'Cada parroquia es un lugar propio, con sus datos aislados de las demás' },
    { canon: '526 §1', exigencia: 'Un párroco puede tener varias parroquias a su cargo', respuesta: 'Selector de parroquia y una suscripción por párroco' },
    { canon: '535 §1', exigencia: 'Libros exactos y custodiados', respuesta: 'Libros con folios, numeración correlativa y auditoría' },
    { canon: '535 §2', exigencia: 'Anotaciones en la partida de bautismo', respuesta: 'Anotaciones marginales vinculadas a la partida' },
    { canon: '535 §3', exigencia: 'Firma y sello en los certificados', respuesta: 'Certificado impreso para la firma y el sello físicos' },
    { canon: '535 §4', exigencia: 'Archivo revisable por el obispo', respuesta: 'Exportación completa y reportes a la arquidiócesis' },
    { canon: '848', exigencia: 'Nadie privado de los sacramentos por pobreza', respuesta: 'Registro de exención de la ofrenda' },
    { canon: '861 §2, 878', exigencia: 'Bautismo de necesidad', respuesta: 'Certificado provisional y regularización posterior' },
    { canon: '947, 948', exigencia: 'Sin comercio; una Misa por intención', respuesta: 'Lenguaje de ofrenda y validación de intenciones' },
    { canon: '958', exigencia: 'Libro de Misas', respuesta: 'Intención, ofrenda y cumplimiento, con exportación' },
    { canon: '983', exigencia: 'Sigilo sacramental', respuesta: 'Ningún registro por persona de la Reconciliación' },
    { canon: '1003 §1', exigencia: 'La unción, sólo por un sacerdote', respuesta: 'Validación del ministro según el sacramento' },
    { canon: '1067', exigencia: 'Proclamas matrimoniales', respuesta: 'Publicación configurable de proclamas' },
    { canon: '1267 §3', exigencia: 'Fondos con un fin determinado', respuesta: 'Centros de costo por campaña' },
    { canon: '1283', exigencia: 'Inventario de bienes', respuesta: 'Registro de inmuebles y activos' },
    { canon: '1284 §2', exigencia: 'Libros de entradas y salidas', respuesta: 'Contabilidad con cierre por período' },
    { canon: '1286', exigencia: 'Leyes laborales y salario justo', respuesta: 'Registro del personal y de sus pagos' },
    { canon: '1287', exigencia: 'Rendición de cuentas', respuesta: 'Reportes al Ordinario y a los fieles' },
    { canon: '220', exigencia: 'Intimidad y buena fama', respuesta: 'Cifrado, perfiles, auditoría y aislamiento' },
  ],
  fuentes: 'Código de Derecho Canónico (1983), versión oficial en español de la Santa Sede. Catecismo de la Iglesia Católica (1997). Congregación para el Clero (2020), La conversión pastoral de la comunidad parroquial al servicio de la misión evangelizadora de la Iglesia.',
};
