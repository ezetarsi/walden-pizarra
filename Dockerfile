# syntax=docker/dockerfile:1
# Walden · Pizarra — imagen de producción (un solo proceso: API + WebSocket + web).
#
#   docker build -t walden-pizarra .
#   docker run -d --name pizarra -p 8787:8787 -v walden-data:/data walden-pizarra
#   docker logs pizarra            # contraseñas iniciales (también en /data/credenciales-iniciales.txt)
#   docker exec -it pizarra node dist-server/cli/users.js list
#
# Detrás de un proxy HTTPS en el mismo host (Caddy, nginx…), publicá el puerto SOLO en loopback
# (Docker se saltea ufw) y confiá en el proxy:
#   docker run -d --name pizarra -p 127.0.0.1:8787:8787 -e TRUST_PROXY=true -v walden-data:/data walden-pizarra

# ───────────── Build: dependencias completas + typecheck + vite build + esbuild ─────────────
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ───────────── Runtime: solo dependencias de producción + artefactos ─────────────
FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    DATA_DIR=/data \
    STATIC_DIR=/app/dist \
    HOST=0.0.0.0 \
    PORT=8787
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
CMD ["node","dist-server/index.js"]
