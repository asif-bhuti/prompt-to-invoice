# Stage 1: Build frontend static bundle
FROM node:24-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Production single-container Express 5 server (serves /api, /uploads, and built SPA)
FROM node:24-alpine AS runtime
WORKDIR /app

COPY backend/package.json backend/package-lock.json ./backend/
RUN cd backend && npm ci --omit=dev

COPY backend/ ./backend/
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

RUN mkdir -p /app/backend/uploads && chown -R node:node /app
USER node

WORKDIR /app/backend
ENV PORT=4310
ENV DEMO_MODE=true
ENV NODE_ENV=demo
EXPOSE 4310

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4310/api/health || exit 1

CMD ["node", "server.js"]
