# Contenedor de un solo uso: aplica las migraciones y crea el usuario
# administrador. Corre ANTES que la app (compose espera a que termine).
FROM postgres:17-alpine

# psql ya viene. curl hace falta para llamar a la API admin de GoTrue.
RUN apk add --no-cache curl

COPY docker/init/iniciar.sh /iniciar.sh
RUN chmod +x /iniciar.sh

ENTRYPOINT ["/iniciar.sh"]
