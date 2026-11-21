# Imagen del front (la maqueta en React). Se construye con el contexto en la raíz del repo:
#   docker build -f apps/web/Dockerfile .
# Etapa 1: instala solo lo del front y compila a estáticos. Etapa 2: nginx sin root sirve dist/.
FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @gestor/web
COPY apps/web apps/web
RUN pnpm --filter @gestor/web build

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
