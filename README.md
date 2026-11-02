# Párroco Control

Plataforma multi-parroquia para la gestión sacramental, pastoral, administrativa y financiera.
Taller de Grado 2, realizado por Pedro Zambrana Rivera, R.U. 16674.

## Estructura

```
backend/            API Node.js y Express (no contiene reglas de negocio)
database/
  migrations/       Estructura, funciones, procedimientos y datos iniciales
  seeds/            Territorio y directorio de sedes
frontend/           Vue, Vite y Tailwind
  src/components/pc/  Componentes Pc*, disponibles en cualquier página sin importarlos
docker/             Imágenes, nginx y respaldos
docs/               Despliegue, decisiones y pendientes
```

El sistema anterior (`app-pc`, `pc-bakend`) se retiró; su contenido sigue en el historial de git, en la rama `desarrollo`.

## Desarrollo local

Requiere Node 22 y PostgreSQL 18 con la base `db_parroco_control`.

```bash
cd backend
cp .env.example .env          # complete los valores
npm install
npm run migrate -- up
node --env-file=.env scripts/preparar-rol-app.mjs
npm test
DEMO_PASSWORD='una-clave-larga' node --env-file=.env scripts/seed-demo.mjs
npm run dev

cd ../frontend
npm install
npm run dev                   # http://localhost:5173
```

`npm run migrate` lee la conexión de las variables `PG*`: use `node --env-file=.env node_modules/node-pg-migrate/bin/node-pg-migrate.js up -m ../database/migrations`.

## Reglas del proyecto

- La lógica de negocio vive en funciones y procedimientos, siempre mediante migraciones.
- Cada procedimiento valida permiso y transición con `workflow.f_obtener_siguiente_estado`.
- Menús, accesos directos, perfiles, roles, estados y clasificadores son datos, no código.
- Toda consulta corre con su contexto (`enContexto`): RLS aísla a cada parroquia.
- Los datos cifrados sólo pasan por `parroquia.f_cifrar` y `parroquia.f_descifrar`.

Ver [docs/despliegue.md](docs/despliegue.md) y [docs/decisiones-y-pendientes.md](docs/decisiones-y-pendientes.md).
