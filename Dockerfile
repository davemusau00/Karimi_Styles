ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json ./
COPY frontend/ frontend/
COPY worker/ worker/
COPY scripts/ scripts/
COPY drizzle/ drizzle/
COPY scaffold/ scaffold/
RUN npm run check

FROM ${NODE_IMAGE}
WORKDIR /app
ENV NODE_ENV=production KARIMI_BIND=0.0.0.0 KARIMI_PORT=3000 KARIMI_DATA_DIR=/var/lib/karimi
COPY package.json ./
COPY --from=build /app/dist/server/ dist/server/
COPY scripts/serve.mjs scripts/local-data.mjs scripts/vps-adapter.mjs scripts/owner-auth.mjs scripts/setup-owner.mjs scripts/
COPY drizzle/ drizzle/
USER node
EXPOSE 3000
CMD ["node","scripts/serve.mjs"]
