# Instalación local de Párroco Control

Para parroquias que usan el sistema en su propio servidor, dentro de su red y sin depender de internet.

## Qué se necesita

- Un equipo que quede encendido (servidor o computadora de escritorio) con Docker: Docker Engine en Linux o Docker Desktop en Windows.
- 2 GB de RAM y 20 GB de disco libres.
- El código fuente de esta versión de Párroco Control (la carpeta completa del proyecto).

## Pasos

1. **Instalar.** En esta carpeta (`docker/local`), ejecute `./instalar.sh` en Linux o `.\instalar.ps1` en Windows.
   - Se crea `.env` con claves nuevas.
   - Se levanta el sistema.
   - Se muestra el **código de instalación**, por ejemplo `K7Q2-MX9P-4TRA`.
2. **Pedir la licencia.** Envíe ese código a Párroco Control. La empresa emite la licencia en Administración > Instalaciones locales, por el tiempo pagado de su suscripción, y le envía un archivo `.licencia`.
3. **Cargar la licencia.** Ejecute `./instalar.sh licencia ruta/al/archivo.licencia` (o `.\instalar.ps1 licencia ruta\al\archivo.licencia`).
   - La primera vez se crean las parroquias y la cuenta del párroco o responsable.
   - Se muestra una contraseña temporal, una sola vez; el sistema pide cambiarla al ingresar.
4. **Ingresar.** Desde cualquier equipo de la red, abra `http://<ip-del-servidor>` (la dirección queda en `FRONT_URL`, en `.env`).

## Guarde una copia de `.env`

Guárdela fuera del servidor, en un lugar seguro. Sin `PC_CLAVE_MAESTRA` los datos cifrados (nombres de las personas, partidas) no se pueden recuperar.

## Vencimiento y renovación

- La licencia vale hasta la fecha pagada.
- Vencida, se puede ingresar y consultar, pero no registrar ni cambiar datos.
- Si el servidor tiene internet, la licencia se renueva sola cuando faltan 15 días y la suscripción tiene más tiempo pagado. También se puede renovar a mano con el botón «Renovar por internet» en la página **Licencia**, que se abre desde el aviso de la parte superior o en `http://<servidor>/licencia`.
- Sin internet, pida la licencia nueva y cárguela en esa página o con el paso 3.
- La licencia está firmada por Párroco Control: cambiar la fecha en la base de datos o atrasar el reloj del servidor no la extiende.

## Actualizar

Reemplace el código por el de la versión nueva y ejecute `./instalar.sh actualizar`. Las migraciones de la base se aplican solas.

## Correos

Sin internet, los correos (por ejemplo, los códigos de verificación) no salen: se escriben en el registro de la API. Para verlos, ejecute `docker compose logs api`. Si el servidor tiene internet, configure `EMAIL_MODO`, `EMAIL_HOST`, `EMAIL_USER` y `EMAIL_PASSWORD` en `.env`.

## Respaldo

El respaldo descargable del sistema funciona igual que en la nube. Además, conviene copiar con regularidad los volúmenes de Docker (`datos_db` y `archivos`) a otro disco.
