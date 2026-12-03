#!/usr/bin/env bash
# Arma la página de actualización en docker/mantenimiento/sitio con la versión de la app de Android
# (descargas/version.json) o la que se indique: ./docker/mantenimiento/preparar.sh [versión]
# El nginx del servidor la muestra cuando los contenedores no responden o existe sitio/activo.
set -euo pipefail
cd "$(dirname "$0")"
raiz="$(cd ../.. && pwd)"

version="${1:-}"
if [ -z "$version" ] && [ -f "$raiz/descargas/version.json" ]; then
  version="$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$raiz/descargas/version.json" | head -n 1)"
fi
# Sólo números y puntos: el texto va dentro del HTML y del JSON.
version="$(printf '%s' "$version" | tr -cd '0-9.')"

if [ -n "$version" ]; then
  html="a la versión <span class=\"version\">$version</span>"
  texto="a la versión $version"
  json="\"$version\""
else
  html="a una nueva versión"
  texto="a una nueva versión"
  json="null"
fi
isotipo="data:image/png;base64,$(base64 -w0 "$raiz/frontend/public/img/marca/isotipo.png")"

mkdir -p sitio
sed -e "s|{{VERSION}}|$html|g" -e "s|{{ISOTIPO}}|$isotipo|g" index.html > sitio/index.html.tmp
sed -e "s|{{VERSION_TEXTO}}|$texto|g" -e "s|{{VERSION_JSON}}|$json|g" api.json > sitio/api.json.tmp
mv sitio/index.html.tmp sitio/index.html
mv sitio/api.json.tmp sitio/api.json
chmod 644 sitio/index.html sitio/api.json
echo "Página de actualización lista: ${version:-sin versión}"
