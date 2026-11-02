# Decisiones y pendientes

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

## Portal público

Primera versión adelantada de la Fase 8: presentación, módulos, planes, servicios y formulario de contacto.
Planes, servicios y módulos son datos (`empresa.planes`, `empresa.servicios_adicionales`,
`empresa.portal_modulos`): al terminar un módulo se cambia su estado a `DISPONIBLE` con una migración.

- El teléfono, el WhatsApp y el texto del proyecto de grado están en `par_configuracion` (claves `PORTAL_*`).
- Las redes `@parrocontrol` del sitio anterior no se publicaron: falta confirmar que existen.
- El registro directo de parroquias, con pago y contrato, sigue pendiente para la Fase 8.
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

- Recuperación de contraseña por correo.
- 2FA opcional y obligatorio para los perfiles con `requiere_mfa`.
- Inicio de sesión con Google.
- Script para cambiar `PC_CLAVE_MAESTRA` reenvolviendo las claves de todas las parroquias.

## Regla para la Fase 3

Toda tabla con datos cifrados lleva `version_clave`, y usa `parroquia.f_cifrar`, `f_descifrar` y
`f_indice_ciego`. Debe registrarse en `parroquia.registro_cifrado` con sus funciones de pendientes y
recifrado, y esta última debe recalcular los índices ciegos con la clave nueva.
