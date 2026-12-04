# Despliegue en DigitalOcean

Servidor: Droplet compartido `159.223.111.153` (Ubuntu 24.04, 1 vCPU, 2 GB de RAM, 2 GB de swap).
Dominio: `parrocontrol.pymsystems.com`, ya apunta a esa IP.

Párroco Control convive con `sistema-srrd` y `pym-systems`: sólo publica `127.0.0.1:8082` y el nginx
del servidor le entrega el tráfico. La base de datos no se publica.

## Antes de empezar

Revise en el servidor los dominios existentes y el firewall:

```bash
sudo nginx -T 2>/dev/null | grep -E '^\s*(server_name|listen|proxy_pass)'
sudo ls -1 /etc/letsencrypt/live
sudo ufw status numbered
```

## Primera instalación

```bash
cd /var/www
git clone https://github.com/pedrozam/parroco-control parroco-control
cd parroco-control
git checkout rediseno
cp .env.example .env
nano .env        # complete todos los valores
chmod 600 .env
```

Genere cada secreto por separado con `openssl rand -hex 32`. Guarde `PC_CLAVE_MAESTRA` y
`RESPALDO_CLAVE` en un gestor de contraseñas fuera del servidor: **sin ellas, los respaldos y los datos
cifrados no se pueden recuperar**.

Compile y levante. La compilación del frontend consume cerca de 1 GB: hágala en horario de poco uso.

```bash
docker compose build
docker compose up -d
docker compose ps
curl -s http://127.0.0.1:8082/api/salud
```

Cree el superadministrador. La contraseña se escribe en el comando, así que limpie el historial después:

```bash
docker compose run --rm \
  -e SUPERADMIN_CORREO='su-correo' -e SUPERADMIN_PASSWORD='contraseña-larga' \
  -e PGHOST=db -e PGUSER="$(grep ^POSTGRES_USER .env | cut -d= -f2)" \
  -e PGPASSWORD="$(grep ^POSTGRES_PASSWORD .env | cut -d= -f2)" \
  -e PGDATABASE="$(grep ^POSTGRES_DB .env | cut -d= -f2)" \
  migrate node scripts/crear-superadmin.mjs
history -c
```

Active el sitio y el certificado:

```bash
sudo cp docker/nginx-host/parrocontrol.pymsystems.com.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/parrocontrol.pymsystems.com.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d parrocontrol.pymsystems.com
```

## Monitor de disponibilidad

UptimeRobot consulta `https://parrocontrol.pymsystems.com/api/salud` cada 5 minutos y avisa por correo cuando el
sistema deja de responder y cuando vuelve. La dirección responde 200 si la API y la base contestan, y 503 si la base no
responde en 3 segundos, así que el aviso cubre también una base caída. Durante una actualización la página de
actualización devuelve error, por lo que puede llegar un aviso de caída corto; no requiere acción.

## Actualizar

```bash
cd /var/www/parroco-control
./docker/actualizar.sh
```

El script trae los cambios (`git pull`) y compila con el sistema funcionando. Luego muestra la página de actualización,
reemplaza los contenedores (`docker compose up -d`) y la quita cuando `/api/salud` responde. Las migraciones se aplican
solas al levantar: `migrate` corre antes que la API. Si la versión trae app de Android nueva, suba antes el APK y su
`version.json` (ver `docs/app-movil.md`): la página muestra ese número. Para indicar otro: `./docker/actualizar.sh 2.2`.

## Página de actualización

Cuando los contenedores no responden, el nginx del servidor muestra una página propia (sólo HTML5 y CSS3, sin depender
del sistema): «El sistema se está actualizando a la versión X.X», con la versión de `descargas/version.json`. Se ve
durante `actualizar.sh` y también si alguien detiene Docker (`docker compose down`) o se cae la API. Las llamadas a
`/api` reciben `503` con `{ "mantenimiento": true, "version": "X.X" }`, y la aplicación ya abierta (web, instalada o
Android) muestra su propio aviso hasta que el sistema vuelve, y entonces se recarga.

- `docker/mantenimiento/index.html` y `api.json`: plantillas. `preparar.sh` las completa en `docker/mantenimiento/sitio/`
  (fuera del repositorio) con la versión y el logotipo; `actualizar.sh` lo corre en cada actualización.
- Mostrar la página a mano (por ejemplo, para una tarea en la base): `touch docker/mantenimiento/sitio/activo`; se quita
  con `rm docker/mantenimiento/sitio/activo`.

Configuración, una sola vez:

```bash
cd /var/www/parroco-control
git pull
chmod +x docker/actualizar.sh docker/mantenimiento/preparar.sh
./docker/mantenimiento/preparar.sh
sudo nano /etc/nginx/sites-available/parrocontrol.pymsystems.com.conf
```

En ese archivo, que Certbot ya modificó, **no lo reemplace**: copie desde `docker/nginx-host/parrocontrol.pymsystems.com.conf`
el bloque `map $uri $pc_mantenimiento { … }` al inicio del archivo, y las líneas desde `proxy_intercept_errors on;` hasta
el cierre de `location @mantenimiento { … }` dentro del `server` que tiene `listen 443 ssl` (debajo de
`client_max_body_size`). Luego:

```bash
sudo nginx -t && sudo systemctl reload nginx
touch docker/mantenimiento/sitio/activo     # pruebe: https://parrocontrol.pymsystems.com muestra la página
rm docker/mantenimiento/sitio/activo
```

Sólo se intercepta el error 502 (el servidor no responde): los 503 propios de la API, por ejemplo cuando falla el correo,
llegan tal cual.

Si ya había desplegado antes de los certificados, el volumen de archivos quedó a nombre de root. Corríjalo una vez:

```bash
docker run --rm -v parroco-control_pc_archivos:/d alpine chown -R 1000:1000 /d
```

Actualice también el nginx del servidor: `client_max_body_size 6m` para subir imágenes de plantillas y libros
en Excel, y `proxy_read_timeout 600s` porque importar un libro grande puede tardar varios minutos.

## Respaldos

```bash
chmod +x docker/respaldo.sh
sudo crontab -e
# 0 3 * * * /var/www/parroco-control/docker/respaldo.sh >> /var/log/pc-respaldo.log 2>&1
```

Cada noche se crea `pc_AAAAMMDD_HHMMSS.tar.gz.enc` con la base y los archivos subidos, cifrado con `RESPALDO_CLAVE`. El
servidor guarda 14 días. **Para que proteja contra la pérdida del servidor, un Superadministrador debe descargarlo** desde
Administración > Respaldos y guardarlo en otro lugar; si pasan 7 días sin descargar (`RESPALDO_DIAS_RECORDATORIO`), el
sistema avisa por correo. La API lee esa carpeta en sólo lectura: después de actualizar, `docker compose up -d` monta
`RESPALDO_DIR` en el contenedor.

Los respaldos anteriores a esta versión (`pc_*.sql.gz.enc`) sólo tienen la base, sin los archivos.

Restaurar (en el servidor, con la API detenida):

```bash
mkdir -p /tmp/restaurar
openssl enc -d -aes-256-cbc -pbkdf2 -pass pass:'<RESPALDO_CLAVE>' -in pc_AAAAMMDD_HHMMSS.tar.gz.enc | tar -xz -C /tmp/restaurar
docker exec -i pc_db psql -U <POSTGRES_USER> -d <POSTGRES_DB> < /tmp/restaurar/base.sql
# La base de auditoría (respaldos desde la migración 1842000000000). La base y sus roles ya existen: los crea el migrate.
docker exec -i pc_db psql -U <POSTGRES_USER> -d <AUD_PGDATABASE> < /tmp/restaurar/auditoria.sql
docker run --rm -v parroco-control_pc_archivos:/datos -v /tmp/restaurar:/r alpine sh -c 'tar -xf /r/archivos.tar -C /datos && chown -R 1000:1000 /datos'
rm -rf /tmp/restaurar
```

La base restaurada usa la misma `PC_CLAVE_MAESTRA` que tenía al respaldarse: guarde juntas, fuera del servidor, la
`RESPALDO_CLAVE` y cada `PC_CLAVE_MAESTRA` que haya usado.

## Cambiar la clave maestra

`PC_CLAVE_MAESTRA` protege las claves de cifrado de cada parroquia y los permisos de Google Calendar. Para cambiarla (por
ejemplo, si se filtró):

1. Descargue un respaldo desde Administración > Respaldos.
2. Genere la nueva con `openssl rand -hex 32` y guárdela en el gestor de contraseñas.
3. Pruebe (no guarda nada; confirma que la clave actual es la correcta):

```bash
docker compose run --rm -e PC_CLAVE_MAESTRA_NUEVA='<nueva>' \
  -e PGHOST=db -e PGUSER="$(grep ^POSTGRES_USER .env | cut -d= -f2)" \
  -e PGPASSWORD="$(grep ^POSTGRES_PASSWORD .env | cut -d= -f2)" \
  -e PGDATABASE="$(grep ^POSTGRES_DB .env | cut -d= -f2)" \
  -e PC_CLAVE_MAESTRA="$(grep ^PC_CLAVE_MAESTRA .env | cut -d= -f2)" \
  migrate node scripts/rotar-clave-maestra.mjs
```

4. Si dice "Prueba correcta", repita el mismo comando agregando `--aplicar` al final.
5. Ponga la nueva en `PC_CLAVE_MAESTRA` del `.env`, reinicie con `docker compose up -d api` y limpie el historial con `history -c`.

Entre el paso 4 y el 5 la API no puede leer los datos cifrados: hágalo seguido y en horario de poco uso. Los datos de las
personas no se vuelven a cifrar; sólo las claves que los protegen.

## Observaciones del servidor

Se detectaron con la inspección del 2 de noviembre de 2026; no se modificó nada:

- PostgreSQL del host (`5432`) y los contenedores `5554`, `5555`, `5000` y `3000` escuchan en `0.0.0.0`.
  Docker publica puertos saltándose `ufw`, así que las bases `5554` y `5555` podrían ser accesibles
  desde internet. Conviene ligarlas a `127.0.0.1` o filtrarlas con el firewall de DigitalOcean.
- El nginx del host atiende `oep.pymsystems.com` y `pymsystems.com`; el puerto `8082` y el nuevo dominio
  no chocan con ellos. El bloque de `pymsystems.com` aparece dos veces, lo que apunta a un sitio activado
  por duplicado: `sudo nginx -t` lo mostrará como aviso de `conflicting server name`.
- El sistema pide reinicio y tiene 62 actualizaciones pendientes.
- Quedan cerca de 1 GB de RAM libre y 22 GB de disco. Con usuarios reales de varias parroquias conviene
  subir el Droplet a 4 GB.

## Correo con Brevo

Los correos salen por la **API de Brevo**, por HTTPS (puerto 443). DigitalOcean bloquea los puertos de correo (25, 465
y 587): con SMTP la petición no llega al servidor de correo y no sale nada.

En Brevo:

1. En *Senders, Domains & Dedicated IPs > Senders*, verifique `pedrozam@pymsystems.com`.
2. En *Domains*, si `pymsystems.com` aún no está autenticado, cree en el DNS los registros que indique Brevo (DKIM,
   SPF y DMARC). Sin esto, los correos pueden llegar a spam.
3. En *SMTP & API > API Keys*, cree una clave **sólo para Párroco Control**. Si hay que revocarla, no afecta a otros
   sistemas.

En el `.env` del servidor:

```bash
BREVO_API_KEY=<la clave de API, empieza con xkeysib->
BREVO_SENDER_EMAIL=pedrozam@pymsystems.com
BREVO_SENDER_NAME="Párroco Control"
# Opcional: a dónde llegan las solicitudes del sitio. Vacío: a EMAIL_USER o, si no hay, al remitente.
EMAIL_AVISOS=
```

Si están `BREVO_API_KEY` y `BREVO_SENDER_EMAIL`, se usa Brevo y las variables `EMAIL_HOST`, `EMAIL_USER` y
`EMAIL_PASSWORD` se ignoran. Conviene borrar del servidor la contraseña de Gmail anterior.

Para aplicar el cambio y comprobarlo:

```bash
docker compose up -d --build api
docker logs pc_api 2>&1 | grep -i correo
# Debe decir: Correo: enviando por la API de Brevo.
```

Para probar, cree un usuario o pida un código. Si el correo no llega, `docker logs pc_api` dice qué contestó Brevo:

| Respuesta de Brevo | Qué significa |
|---|---|
| `401 ... Key not found` | La clave de API está mal copiada o fue revocada. |
| `400 ... sender ... not valid` | El remitente no está verificado en Brevo. |
| `401 ... unrecognised IP address` | Brevo tiene activa la lista de IP autorizadas: agregue la del servidor en https://app.brevo.com/security/authorised_ips. |

En *Transactional > Logs* de Brevo se ve cada correo enviado y si fue entregado.

## Google Calendar

Cada usuario puede conectar su cuenta de Google desde *Calendario › Ver en mi celular*. Para que aparezca la opción,
la API necesita un cliente OAuth de Google Cloud:

1. En [console.cloud.google.com](https://console.cloud.google.com) cree un proyecto (por ejemplo, *Párroco Control*) y
   habilite la **Google Calendar API** (*APIs y servicios › Biblioteca*).
2. En *Google Auth Platform › Branding* (pantalla de consentimiento) ponga el nombre de la aplicación, el correo de
   soporte, el logo y los enlaces a la página de inicio (`https://parrocontrol.pymsystems.com`) y a la política de
   privacidad (`https://parrocontrol.pymsystems.com/privacidad`). Tipo de usuario: *Externo*. Antes, complete en
   *Configuración* la razón social, el domicilio y el correo de la empresa: la política los muestra y, sin ellos,
   aparecen líneas en blanco.
3. En *Data Access* agregue los permisos `openid`, `.../auth/userinfo.email` y
   `https://www.googleapis.com/auth/calendar.app.created` (crear calendarios propios y manejar sus eventos; no da
   acceso a los demás calendarios de la persona).
4. En *Clients* cree un **ID de cliente de OAuth** de tipo *Aplicación web* con:
   - Orígenes autorizados de JavaScript: `https://parrocontrol.pymsystems.com`
   - URI de redireccionamiento autorizado: `https://parrocontrol.pymsystems.com/calendario` (es `FRONT_URL` +
     `/calendario`; debe coincidir exactamente).
5. Copie el ID y el secreto al `.env` del servidor y reinicie la API:

```bash
GOOGLE_CLIENT_ID=<termina en .apps.googleusercontent.com>
GOOGLE_CLIENT_SECRET=<el secreto del cliente>
```

```bash
docker compose up -d api
```

Mientras la app esté en modo *Prueba* (*Audience › Testing*), sólo pueden conectar las cuentas agregadas como
usuarios de prueba (hasta 100) y Google retira el permiso a los 7 días: el sistema avisa "vuelva a conectar". Para el
uso real, publique la app (*Audience › Publish app*) y pida la verificación de Google: el permiso de calendario se
considera sensible y la revisión suele tardar unos días. Hasta que se verifique, Google muestra a los usuarios la
advertencia de app no verificada.

El secreto del cliente es una credencial: no lo suba al repositorio. Si se filtra, en *Clients* genere uno nuevo y
borre el anterior; los usuarios ya conectados siguen funcionando.

## Ingreso con Google

Usa el mismo cliente OAuth de Google Calendar y aparece en la página de ingreso cuando el cliente está configurado. En
*Clients* agregue otro **URI de redireccionamiento autorizado**: `https://parrocontrol.pymsystems.com/login` (es
`FRONT_URL` + `/login`). Sin él, Google rechaza el ingreso con `redirect_uri_mismatch`. Mientras la app esté en modo
*Prueba*, sólo pueden ingresar con Google las cuentas agregadas como usuarios de prueba.

## Verificación en dos pasos

Los perfiles Superadministrador y Soporte reciben un código por correo en cada ingreso. **Antes de actualizar, compruebe
que el correo funciona**: si no sale, esos usuarios no pueden entrar con ningún método.

Si el correo falla y hace falta entrar, quite la obligación por un momento desde la base de datos y vuelva a ponerla al
terminar. Quien la activó por su cuenta (`wf_usuario.mfa_activo`) la sigue teniendo:

```sql
UPDATE workflow.wf_perfiles SET requiere_mfa = false WHERE perfil IN ('SUPERADMIN', 'SOPORTE');
-- Al terminar:
UPDATE workflow.wf_perfiles SET requiere_mfa = true WHERE perfil IN ('SUPERADMIN', 'SOPORTE');
```

## Auditoría y usuarios

La migración `1836300000000` agrega Administración > Usuarios y Administración > Auditoría, y Mi parroquia > Auditoría para el
párroco o el responsable del movimiento. La auditoría se guarda 2 años (`AUDITORIA_RETENCION_DIAS` en Configuración); la API
borra lo anterior una vez al día, así que la primera vez puede tardar unos segundos. Los usuarios de Soporte y de
Superadministrador ahora se crean desde Administración > Usuarios > Equipo de la empresa; el comando
`crear-superadmin.mjs` sigue sirviendo para el primero.

## Acuerdos de confidencialidad

La migración `1836600000000` deja tres borradores en Administración > Confidencialidad (equipo de la empresa, personal de
parroquias y movimientos, equipo de viaje). No se pide nada a nadie hasta que se publique una versión. Al publicar la del
equipo de la empresa, el propio Superadministrador también tiene que aceptarla antes de seguir. Antes de publicar, complete
la razón social, el domicilio y el correo de la empresa en Configuración: el texto los muestra.

## Registro directo

La migración `1836800000000` permite que parroquias y movimientos se registren solos desde el portal. Sólo aparece si hay
un contrato **publicado** (Administración > Contratos) y `REGISTRO_DIRECTO` está en SI en Configuración; para apagarlo, ponga
NO. El uso gratis sale de la promoción vigente: sin promoción, la suscripción nueva queda por pagar. Las altas aparecen en
Solicitudes como "registro directo" y se suspenden como cualquier parroquia o movimiento.

## Avisos masivos

La migración `1836900000000` agrega Administración > Avisos. Los correos salen por tandas de 40 cada 5 minutos
(`AVISOS_CORREOS_POR_TANDA`): con el plan gratuito de Brevo (300 correos al día) conviene bajarlo, o enviar a grupos más chicos.

## Clasificadores generales

La migración `1837000000000` agrega Administración > Clasificadores y marca los valores que usa el sistema. Si una versión
futura usa por su código un valor nuevo de una lista, su migración debe marcarlo con `de_sistema = true`.

## Contabilidad de la empresa

Las migraciones `1837100000000` y `1837200000000` crean el lugar interno "Contabilidad del Párroco Control", cargan como
ingresos los pagos confirmados que ya existen y agregan comisiones y gastos programados. Después de aplicarlas:
entrar al lugar, revisar en Contabilidad > Cuentas la cuenta que se creó por cada cuenta de cobro (empieza con saldo 0)
y corregir su saldo inicial con el real del banco; luego registrar los gastos fijos en
Empresa > Gastos programados. El aviso de vencimientos sale con la tarea diaria, al perfil "Contabilidad del Párroco Control".

## Ayuda y tickets de soporte

La migración `1837300000000` agrega los artículos de ayuda, los tickets y el centro de ayuda público. Los adjuntos de
los tickets se guardan en `ARCHIVOS_DIR/soporte/adjuntos`, que entra en el respaldo con el resto de los archivos. La
tarea diaria cierra los tickets resueltos sin respuesta y borra los adjuntos que nunca se enviaron. Para que la ayuda
sirva desde el primer día, conviene escribir y publicar algunos artículos antes de anunciarla.

## Celebrantes y directorio

Las migraciones `1837400000000` (ausencias del clero y asignación automática de celebrantes) y `1837500000000`
(directorio de parroquias) no piden pasos manuales. La asignación automática queda encendida para todas las parroquias;
se apaga por parroquia con el parámetro `MISA_ASIGNACION_AUTOMATICA`. Todas las parroquias activas aparecen en el
directorio hasta que lo apaguen en su página web.

## Instalaciones locales

La migración `1837600000000` agrega las licencias. **Antes de emitir licencias**, agregue `LICENCIA_CLAVE_PRIVADA` al
`.env` del servidor; el `docker-compose.yml` ya la pasa a la API. El valor está en `documentacion/licencias/LICENCIA_CLAVE_PRIVADA.env`, en el equipo de desarrollo; esa carpeta no se sube
a git. La pública ya está en el código. Si se pierde la privada, genere un par nuevo con
`backend/scripts/generar-claves-licencia.mjs`, reemplace la pública en `backend/src/config/licencia.js` y publique una
versión nueva: las licencias anteriores dejan de valer.

Las parroquias se instalan con `docker/local` (ver `docker/local/LEAME.md`). Renuevan contra
`https://parrocontrol.pymsystems.com/api/publico/licencias/renovar`.

## Donaciones al proyecto

La migración `1837900000000` agrega las donaciones. Quedan apagadas: para mostrarlas en el portal, entre a
Cobros > Donaciones > Configurar, elija una cuenta de cobro con QR (se sube en Cobros > Pagos), escriba el mensaje y
marque «Mostrar en el portal». Los comprobantes se guardan en la carpeta `donaciones` del volumen de archivos. Antes,
complete en Configuración la razón social, el NIT, el domicilio y el correo de la empresa: la constancia los muestra.

## Fotos del portal, contratos en PDF y entrega de dinero de la empresa

La migración `1838800000000` corrige el acceso directo de la contabilidad de la empresa que muestra el dinero por
confirmar entre cajas: antes se buscaba por su número, que cambia de una base a otra, y ahora por su función. No pide
pasos manuales.

La migración `1838900000000` agrega las fotos del portal (Sistema > Portal > Imágenes) y registra como «Del sistema»
las que ya venían con la página. Las fotos nuevas se guardan en la carpeta `portal-imagenes` del volumen de archivos y,
a diferencia de los videos, sí entran en el respaldo. Al arrancar, la API borra los archivos que quedaron sin ficha. Las
fotos pesan hasta 5 MB y nginx ya acepta 6 MB por petición: no hace falta cambiarlo.

La migración `1839000000000` permite descargar en PDF cada versión publicada del contrato, desde Sistema > Contratos.
No pide pasos manuales.

Después de aplicarlas, abra el portal y compruebe que la portada, Peregrinaciones, la sección de seguridad y el inicio de
sesión muestran una foto.

## Auditoría en su propia base

La migración `1842000000000` lleva la auditoría (los cambios que registran los triggers y los ingresos al sistema) a
otra base del mismo PostgreSQL, `AUD_PGDATABASE`, con su dueño y sus usuarios:

| Rol | Contraseña en .env | Para qué |
|---|---|---|
| `pc_aud` | `AUD_DB_OWNER_PASSWORD` | Dueño de la base de auditoría; sólo aplica sus migraciones (`database/migrations-auditoria`) |
| `pc_aud_escritor` | `AUD_DB_WRITER_PASSWORD` | La API agrega, borra por un reinicio de contabilidad y depura, sólo por funciones |
| `pc_aud_lector` | `AUD_DB_READER_PASSWORD` | La API consulta, con seguridad por fila según lo que decide la base oficial |

`pc_app` no puede conectarse a la base de auditoría, y los roles de auditoría no pueden conectarse a la oficial.

**Antes de actualizar**, agregue al `.env` del servidor (cada contraseña con `openssl rand -hex 32`):

```bash
AUD_PGDATABASE=db_parroco_control_auditoria
AUD_DB_OWNER_PASSWORD=
AUD_DB_WRITER_PASSWORD=
AUD_DB_READER_PASSWORD=
```

El contenedor `migrate` crea los roles y la base (`backend/scripts/preparar-auditoria.mjs`) y le aplica sus
migraciones. Al arrancar, la API traslada lo que ya había en la base oficial: unos 20 segundos por cada 50 000
registros. Las instalaciones locales no necesitan nada: `instalar.sh actualizar` (o `instalar.ps1 actualizar`) agrega
las variables con claves nuevas.

Cómo funciona:

- Los triggers siguen escribiendo en `workflow.wf_auditoria` y `workflow.wf_accesos_log`, que quedan como bandeja de
  salida dentro de la misma transacción. La API recibe un aviso (`NOTIFY pc_auditoria`) y traslada cada tanda a la base
  de auditoría; confirmada allá, la borra de la bandeja. Además revisa cada 30 segundos.
- Si la base de auditoría no responde, el sistema sigue funcionando: lo pendiente espera en la bandeja y se traslada
  cuando vuelva. Si pasa una hora sin trasladarse, se avisa por correo a los Superadministradores (una vez al día). La
  pantalla de Auditoría muestra «La auditoría no está disponible en este momento».
- Cada registro lleva el hash del anterior (sha256). Cada día se guarda en la base oficial un sello con el último
  eslabón. Administración > Auditoría > **Verificar integridad** recorre las dos cadenas y las compara con los sellos:
  detecta un registro modificado, uno borrado o una cadena rehecha.
- El reinicio de contabilidad sigue borrando la auditoría de esas tablas: allá queda el eslabón sin contenido, con el
  motivo, para que la cadena siga verificable.
- La retención (`AUDITORIA_RETENCION_DIAS`, 730 días) se cambia en Administración > Configuración, entre 30 y 3650 días.
- El respaldo diario incluye `auditoria.sql`.

Comprobar después de actualizar:

```bash
docker compose logs migrate | tail -5     # «Base de auditoría preparada»
docker exec pc_db psql -U <POSTGRES_USER> -d <POSTGRES_DB> -c "SELECT count(*) FROM workflow.wf_auditoria"   # 0 al terminar el traslado
```
