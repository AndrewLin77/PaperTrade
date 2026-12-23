# PaperTrade API image. One image runs both the API (default) and the migrations:
#   docker run … papertrade                                   # the API on port 4000
#   docker run … papertrade node server/dist/applySchema.js   # apply new SQL migrations, then exit
# The built client is included at /app/client/dist; set CLIENT_DIST_DIR to serve it from the API.

# ---- build: compile the server bundle and the client ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
COPY scripts/package.json scripts/
COPY lambdas/package.json lambdas/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY shared shared
COPY server server
COPY client client
RUN npm run build:server && npm run build

# ---- deps: production packages for the server only ----
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
COPY scripts/package.json scripts/
COPY lambdas/package.json lambdas/
RUN npm ci --omit=dev --workspace=@papertrade/server --no-audit --no-fund

# ---- runtime ----
FROM node:24-alpine
ENV NODE_ENV=prod PORT=4000
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules node_modules
COPY --from=build --chown=node:node /app/server/dist server/dist
COPY --from=build --chown=node:node /app/client/dist client/dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health/live || exit 1
CMD ["node", "--enable-source-maps", "server/dist/index.js"]
