# Build the React app into plain files
FROM node:24-alpine AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Caddy serves those files from /srv. Its Caddyfile is mounted by deploy/compose.prod.yml.
FROM caddy:2-alpine
COPY --from=build /build/dist /srv
