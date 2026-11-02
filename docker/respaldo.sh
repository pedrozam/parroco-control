#!/usr/bin/env bash
# Respaldo cifrado de la base. Conserva los últimos 14 días en RESPALDO_DIR.
# Uso desde cron: 0 3 * * * /var/www/parroco-control/docker/respaldo.sh
set -euo pipefail

raiz="$(cd "$(dirname "$0")/.." && pwd)"
set -a
# shellcheck disable=SC1091
. "$raiz/.env"
set +a

destino="${RESPALDO_DIR:-/var/backups/parroco-control}"
mkdir -p "$destino"
archivo="$destino/pc_$(date +%Y%m%d_%H%M%S).sql.gz.enc"

docker exec pc_db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner \
  | gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:RESPALDO_CLAVE -out "$archivo"

find "$destino" -name 'pc_*.sql.gz.enc' -mtime +14 -delete
echo "Respaldo creado: $archivo"
