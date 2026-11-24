# App de Android e instalación en equipos

Párroco Control se instala de tres maneras, todas desde el botón **Instalar** del portal y de la página de cada parroquia:

| Equipo | Qué hace el botón |
|---|---|
| Teléfono Android | Descarga `parroco-control.apk` (la app de Android) y explica cómo instalarla |
| Windows, Mac o Linux (Chrome o Edge) | Instala la app del navegador (PWA): queda en el menú Inicio o en Aplicaciones |
| iPhone o iPad | Explica «Compartir › Agregar a inicio» en Safari |

El botón no aparece dentro de la app ni cuando ya se abrió como app instalada. Por ahora no se publica en Play Store.

## Cómo se comporta la app

- **Abre en el portal público.** Si la persona ya tiene sesión, entra directo al sistema.
- **Página de la parroquia:** cuando alguien que trabaja en una parroquia (o movimiento) entra a ella, el equipo recuerda
  la página pública de esa parroquia (`localStorage`, clave `pc-pagina-inicio`). Desde entonces, al cerrar sesión vuelve a
  esa página y no al portal de la empresa, y la app (y la app instalada en la computadora) abre ahí. Si después entra a
  otra parroquia, se recuerda la última. El personal de la empresa no cambia su página al entrar a dar soporte.
  La sesión trae el `slug` de cada lugar con `web.f_mis_paginas` (migración `1838700000000`).
- **Sin conexión:** el sistema trabaja en línea (libros, caja y numeración son compartidos). Sin internet se muestra una
  franja «Sin conexión a internet» arriba. Lo único que se usa sin conexión son los viajes que la persona guardó en
  Peregrinaciones (en `localStorage`, cifrados con su PIN), que funcionan igual dentro de la app.
- **Descargas** (PDF, Excel, certificados): se guardan en `Documentos/Parroco Control` y se ofrece abrirlas o enviarlas.
  Los respaldos de la empresa no se bajan al teléfono: se descargan desde una computadora.
- **Ingreso con Google:** oculto en la app hasta configurar un cliente OAuth de Android; se entra con correo y contraseña.
- **Actualización:** la app revisa `/descargas/version.json` al abrir y al volver a ella; si hay versión nueva la descarga,
  comprueba su huella SHA-256 y abre el instalador de Android (la primera vez pide permitir instalar actualizaciones).

## Requisitos de la computadora que compila

Los mismos que Controlate (ya están en la computadora de desarrollo):

- Node 22.
- **Java 21** con `JAVA_HOME` apuntando a esa carpeta (y `org.gradle.java.home` en `%USERPROFILE%\.gradle\gradle.properties`).
- **Herramientas de línea de comandos de Android** con `ANDROID_HOME` en `%LOCALAPPDATA%\Android\Sdk`, y
  `sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0"`.

## Sacar una versión

La app lleva las pantallas adentro: los cambios del frontend sólo llegan a los teléfonos con un APK nuevo. Primero se
publica el servidor (la app usa la misma API) y después, en la computadora de desarrollo:

```bash
cd d:\parroco-control\frontend
cp .env.app.example .env.app        # sólo la primera vez: VITE_API_BASE=https://parrocontrol.pymsystems.com
npm run app:version -- 1.1          # versión visible 1.1 y código interno +1
npm run app:apk                     # compila en modo app, sincroniza, genera el APK y salida-apk/version.json
scp salida-apk/parroco-control.apk salida-apk/version.json root@IP_DEL_DROPLET:/var/www/parroco-control/descargas/
```

- Use cada vez un número mayor (`1.2`, `1.3`, `2.0`…): Android no instala un APK con un código igual o menor.
- El APK se firma con la llave de depuración de la computadora (`%USERPROFILE%\.android\debug.keystore`). Compile siempre
  en la misma computadora o copie esa llave: con otra, los teléfonos rechazan la actualización.
- La primera vez en el servidor: `mkdir -p /var/www/parroco-control/descargas` y `docker compose up -d web` (el
  contenedor monta esa carpeta en `/descargas/`).
- Para comprobar: `https://parrocontrol.pymsystems.com/descargas/version.json` muestra la versión nueva.

Después guarde el cambio de versión en el repositorio:

```powershell
# PowerShell 5.1 (la terminal por defecto de Windows y VS Code): no acepta &&
git commit -am "App Android 1.1"; if ($?) { git push }
```

```bash
# Git Bash o PowerShell 7
git commit -am "App Android 1.1" && git push
```

- En PowerShell 5.1, `&&` da un error de sintaxis y no se ejecuta nada de la línea. `if ($?)` hace lo mismo que `&&`:
  sube los cambios sólo si el commit salió bien. Con `git commit -am "..."; git push` se ejecutan los dos siempre.
- PowerShell 7 (`winget install Microsoft.PowerShell`) sí acepta `&&` y `||`.
- `-a` sólo incluye archivos que git ya seguía; si hay archivos nuevos, antes ejecute `git add .`.

### Otros comandos

- `npm run app:iconos`: regenera el ícono y la pantalla de inicio desde `public/icono-maskable-512.png`.
- `npm run app:abrir`: abre el proyecto en Android Studio, si está instalado.

## Archivos

- `frontend/capacitor.config.json`: identificador `com.pymsystems.parrococontrol`, CapacitorHttp y CapacitorCookies (las
  peticiones salen por la capa nativa con sus cookies: no hace falta CORS).
- `frontend/android/`: proyecto Android. `ActualizadorPlugin.java` descarga e instala las versiones nuevas.
- `frontend/src/services/base.js` (`urlApi`, `esApp`), `instalar.js`, `actualizador.js`, `archivosApp.js`.
- `frontend/src/components/pc/PcBotonInstalar.vue`, `PcActualizacionApp.vue`, `PcSinConexion.vue`.
- `docker/nginx.conf` (`location /descargas/`) y el volumen `./descargas` del servicio `web` en `docker-compose.yml`.

## Pendiente de probar en un teléfono

- Subir fotos y comprobantes (la subida pasa por la capa nativa) y el avance de la subida de videos del portal.
- Abrir enlaces de WhatsApp y redes sociales (deben abrirse en su app, fuera de Párroco Control).
- Descargar certificados y reportes y compartirlos.
