#!/usr/bin/env sh
# Instala Párroco Control en el servidor de la parroquia (Linux con Docker).
#   ./instalar.sh                    Primera vez: crea .env con claves nuevas, levanta todo y muestra el código.
#   ./instalar.sh licencia <archivo> Carga la licencia; la primera vez crea las parroquias y al titular.
#   ./instalar.sh actualizar         Aplica una versión nueva (las migraciones corren solas).
set -eu
cd "$(dirname "$0")"

clave() { head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c "$1"; }
dc() { docker compose "$@"; }
# Agrega a .env lo que pidan las versiones nuevas (la base de auditoría) sin tocar lo que ya tiene.
completar() {
  grep -q '^AUD_PGDATABASE=' .env || echo 'AUD_PGDATABASE=parroco_auditoria' >> .env
  for v in AUD_DB_OWNER_PASSWORD AUD_DB_WRITER_PASSWORD AUD_DB_READER_PASSWORD; do
    grep -q "^$v=" .env || echo "$v=$(clave 32)" >> .env
  done
}

case "${1:-instalar}" in
  instalar)
    if [ ! -f .env ]; then
      ip=$(hostname -I 2>/dev/null | awk '{print $1}')
      cat > .env <<EOF
POSTGRES_USER=parroco
POSTGRES_PASSWORD=$(clave 32)
POSTGRES_DB=parroco_control
DB_APP_PASSWORD=$(clave 32)
PC_CLAVE_MAESTRA=$(clave 48)
JWT_SECRET=$(clave 48)
CODIGO_SECRETO=$(clave 48)
FRONT_URL=http://${ip:-localhost}
PUERTO=80
EOF
      chmod 600 .env
      echo "Se creó .env con claves nuevas. Guarde una copia fuera del servidor: sin PC_CLAVE_MAESTRA los datos no se pueden leer."
    fi
    completar
    mkdir -p licencia respaldos
    dc up -d --build
    dc --profile herramientas run --rm herramientas codigo
    ;;
  licencia)
    [ -n "${2:-}" ] || { echo "Indique el archivo .licencia"; exit 1; }
    mkdir -p licencia
    cp "$2" licencia/actual.licencia
    dc --profile herramientas run --rm herramientas preparar /licencia/actual.licencia
    ;;
  actualizar)
    completar
    dc up -d --build
    ;;
  *)
    echo "Uso: ./instalar.sh [instalar | licencia <archivo> | actualizar]"
    exit 1
    ;;
esac
