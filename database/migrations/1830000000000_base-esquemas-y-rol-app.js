// Fase 1 (1/9): esquemas, extensiones y rol de la aplicación.
//
// La aplicación se conecta con pc_app, un rol sin privilegios especiales que NO es dueño de las
// tablas: así Row Level Security le aplica siempre. Las migraciones las ejecuta el rol dueño.
// La contraseña y el LOGIN de pc_app los fija backend/scripts/preparar-rol-app.mjs en cada entorno.
export const shorthands = undefined;

const ESQUEMAS = ['workflow', 'parametricas', 'empresa', 'parroquia'];

export const up = (pgm) => {
  pgm.sql(`CREATE SCHEMA IF NOT EXISTS extensiones;`);
  pgm.sql(`
    CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensiones;
    CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensiones;
    CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensiones;
    CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA extensiones;
  `);

  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pc_app') THEN
        CREATE ROLE pc_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
      END IF;
    END $$;
    GRANT USAGE ON SCHEMA extensiones TO pc_app;
  `);

  for (const e of ESQUEMAS) {
    pgm.sql(`
      CREATE SCHEMA ${e};
      GRANT USAGE ON SCHEMA ${e} TO pc_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA ${e} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO pc_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA ${e} GRANT USAGE, SELECT ON SEQUENCES TO pc_app;
      ALTER DEFAULT PRIVILEGES IN SCHEMA ${e} GRANT EXECUTE ON FUNCTIONS TO pc_app;
    `);
  }
};

export const down = (pgm) => {
  for (const e of [...ESQUEMAS].reverse()) pgm.sql(`DROP SCHEMA IF EXISTS ${e} CASCADE;`);
  pgm.sql(`
    REVOKE USAGE ON SCHEMA extensiones FROM pc_app;
    DROP SCHEMA IF EXISTS extensiones CASCADE;
  `);
};
