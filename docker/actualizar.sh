#!/usr/bin/env bash
# Actualiza Párroco Control en el servidor mostrando la página de actualización mientras tanto:
#   ./docker/actualizar.sh [versión]     (sin versión, toma la de descargas/version.json)
# Suba antes el APK y su version.json si la versión trae app nueva: la página muestra ese número.
set -euo pipefail

# Todo va en una función: bash la lee completa antes de empezar, así el git pull puede cambiar este mismo archivo.
principal() {
  cd "$(dirname "$0")/.."
  activo=docker/mantenimiento/sitio/activo

  git pull --ff-only
  # Se compila con el sistema funcionando: sólo el reemplazo de los contenedores corta el servicio.
  docker compose build
  ./docker/mantenimiento/preparar.sh "${1:-}"

  # Pase lo que pase, al terminar se quita el aviso: si algo falló y la API quedó detenida, nginx igual muestra la
  # página (no puede conectarse); si siguen los contenedores anteriores, el sistema vuelve a atender.
  trap 'rm -f "$activo"' EXIT
  touch "$activo"
  docker compose up -d

  # Se consulta el contenedor directamente: por el dominio, con el aviso activo, respondería la página.
  for _ in $(seq 1 60); do
    if curl -fsS http://127.0.0.1:8082/api/salud > /dev/null 2>&1; then
      echo "Sistema actualizado y respondiendo"
      exit 0
    fi
    sleep 5
  done
  echo "La API no respondió en 5 minutos: revise con  docker compose ps  y  docker compose logs api" >&2
  exit 1
}

principal "$@"
