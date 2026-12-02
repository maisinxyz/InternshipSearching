# One container runs the site (next start) and the collector worker; SQLite lives on the /data volume.
FROM node:26-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN DATABASE_PATH=/tmp/build.sqlite npm run build && npm prune --omit=dev

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 DATABASE_PATH=/data/intern-external.sqlite
COPY --from=build /app /app
EXPOSE 8080
CMD ["sh", "scripts/start.sh"]
