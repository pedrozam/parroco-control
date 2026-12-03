#!/usr/bin/env bash
# Respaldo cifrado de la base, de la base de auditoría y de los archivos subidos, en un solo archivo. Conserva los últimos 14 días en RESPALDO_DIR.
# Los videos del portal no entran: pesan mucho y se vuelven a subir desde Sistema > Portal.
# El Superadministrador lo descarga desde Administración > Respaldos para guardarlo fuera del servidor.
# Uso desde cron: 0 3 * * * /var/www/parroco-control/docker/respaldo.sh
set -euo pipefail

raiz="$(cd "$(dirname "$0")/.." && pwd)"
set -a
# shellcheck disable=SC1091
. "$raiz/.env"
set +a

destino="${RESPALDO_DIR:-/var/backups/parroco-control}"
mkdir -p "$destino"
fecha="$(date +%Y%m%d_%H%M%S)"
archivo="$destino/pc_${fecha}.tar.gz.enc"
temporal="$(mktemp -d)"
trap 'rm -rf "$temporal"' EXIT

docker exec pc_db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner > "$temporal/base.sql"
# La base de auditoría, con sus dueños y permisos: se restaura sobre la base vacía que crea preparar-auditoria.mjs.
docker exec pc_db pg_dump -U "$POSTGRES_USER" -d "$AUD_PGDATABASE" --clean --if-exists > "$temporal/auditoria.sql"
docker run --rm -v parroco-control_pc_archivos:/datos:ro -v "$temporal":/salida alpine tar -cf /salida/archivos.tar --exclude=./videos -C /datos .

tar -C "$temporal" -cf - base.sql auditoria.sql archivos.tar \
  | gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:RESPALDO_CLAVE -out "$archivo.parcial"
mv "$archivo.parcial" "$archivo"
# La API lee la carpeta con el usuario 1000.
chmod 644 "$archivo"

find "$destino" -name 'pc_*.enc' -mtime +14 -delete
echo "Respaldo creado: $archivo"
