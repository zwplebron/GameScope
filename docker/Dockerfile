FROM node:22-bookworm-slim AS app
WORKDIR /srv
COPY package*.json ./
RUN npm ci --omit=dev
COPY apps apps
COPY packages packages
CMD ["node","--import","tsx","apps/api/start.ts"]
FROM app AS build
RUN npm run build
FROM nginx:1.28-alpine AS web
COPY --from=build /srv/apps/web/dist /usr/share/nginx/html
COPY docker/default.conf /etc/nginx/conf.d/default.conf
# NAS ACL-backed source mounts can present mode 000 for copied public files.
RUN find /usr/share/nginx/html -type d -exec chmod 755 {} + \
 && find /usr/share/nginx/html -type f -exec chmod 644 {} + \
 && chmod 644 /etc/nginx/conf.d/default.conf
FROM app AS renderer
RUN apt-get -o Acquire::Retries=3 update \
 && apt-get -o Acquire::Retries=3 install -y --no-install-recommends chromium-headless-shell fonts-noto-cjk \
 && test -x /usr/bin/chromium-headless-shell \
 && rm -rf /var/lib/apt/lists/*
COPY docker/report/package*.json ./apps/report-worker/
RUN cd apps/report-worker && npm ci --omit=dev --no-audit --no-fund
CMD ["node","--import","tsx","apps/report-worker/start.ts"]
