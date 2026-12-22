# ── Etapa 1: compilar ────────────────────────────────────────────────────────
FROM node:22-alpine AS build
WORKDIR /app
ENV CI=true

# El proyecto usa pnpm (hay pnpm-lock.yaml pero no package-lock.json, así que
# `npm ci` fallaría). Se instala la versión fijada en .mise.toml.
RUN npm install -g pnpm@10.34.3 --no-audit --no-fund

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# NO se pasa ningún VITE_* aquí a propósito. Vite inlinea esas variables dentro
# del JS en el momento del build, así que si se hornean esta imagen solo
# serviría a un municipio concreto y habría que recompilarla por cada cambio.
# La configuración se inyecta en runtime en /config.js (ver src/lib/config.ts),
# de modo que UNA misma imagen sirve a cualquier ayuntamiento.
RUN npm run build

# ── Etapa 2: servir ──────────────────────────────────────────────────────────
FROM nginx:1-alpine

# El entrypoint reescribe /config.js con las variables del contenedor.
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/app/entrada.sh /entrada.sh
RUN chmod +x /entrada.sh

COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
ENTRYPOINT ["/entrada.sh"]
