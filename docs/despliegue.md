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

## Actualizar

```bash
cd /var/www/parroco-control
git pull
docker compose build
docker compose up -d
```

Las migraciones se aplican solas al levantar: `migrate` corre antes que la API.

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

Los respaldos quedan en el mismo Droplet, de modo que todavía no protegen contra la pérdida del servidor.
Copie ese directorio a otro lugar con regularidad.

Restaurar:

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -pass pass:'<RESPALDO_CLAVE>' -in archivo.sql.gz.enc | gunzip \
  | docker exec -i pc_db psql -U <POSTGRES_USER> -d <POSTGRES_DB>
```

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
