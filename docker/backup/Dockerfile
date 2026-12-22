# Contenedor de copias de seguridad: vuelca la base de datos a un volumen en
# una horario configurable y poda los respaldos antiguos.
#
#   Arranque normal:        ya va incluido en `docker compose up`
#   Respaldar a mano:       docker compose run --rm --entrypoint /respaldar.sh backup
#   Restaurar:              ver README-DESPLIEGUE.md
FROM postgres:17-alpine

# pg_dump ya viene en la imagen. Se usa la misma versión mayor (17) que el
# servidor, que es lo que exige pg_dump para poder volcar.
COPY docker/backup/respaldar.sh /respaldar.sh
COPY docker/backup/entrada.sh /entrada.sh
RUN chmod +x /respaldar.sh /entrada.sh

ENTRYPOINT ["/entrada.sh"]
