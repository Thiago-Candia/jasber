# Build del frontend (Vite) y servido estático con Caddy en Railway.
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# Vite incrusta estas variables en el bundle al compilar: Railway las pasa como build args.
ARG VITE_URL_API
ARG VITE_URL_WS
ENV VITE_URL_API=$VITE_URL_API \
    VITE_URL_WS=$VITE_URL_WS

COPY . .
RUN npm run build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 8080
CMD ["caddy", "run", "--config", "/etc/caddy/Caddyfile", "--adapter", "caddyfile"]
