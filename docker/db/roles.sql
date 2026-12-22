-- Fija las contraseñas de los roles que usan los servicios internos.
--
-- SIN ESTE FICHERO NADA CONECTA: la imagen supabase/postgres crea
-- `authenticator` y `supabase_auth_admin` SIN contraseña, y pg_hba.conf exige
-- scram-sha-256 para cualquier conexión que no venga de 127.0.0.1 (que es
-- `trust`). Por eso un `docker run` contra 127.0.0.1 "funciona" y contra la
-- red del compose falla con `password authentication failed`.
--
-- Se monta en /docker-entrypoint-initdb.d/init-scripts/, así que solo se
-- ejecuta en el PRIMER arranque (cuando el volumen de datos está vacío).
-- Cambiar POSTGRES_PASSWORD después exige volver a crear el volumen.
--
-- Basado en docker/volumes/db/roles.sql del proyecto oficial de Supabase:
--   https://github.com/supabase/supabase/blob/master/docker/volumes/db/roles.sql

\set pgpass `echo "$POSTGRES_PASSWORD"`

ALTER USER authenticator          WITH PASSWORD :'pgpass';
ALTER USER supabase_auth_admin    WITH PASSWORD :'pgpass';
ALTER USER supabase_storage_admin WITH PASSWORD :'pgpass';
ALTER USER pgbouncer              WITH PASSWORD :'pgpass';
