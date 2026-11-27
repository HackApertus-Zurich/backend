# Frontend as a Node server (TanStack Start SSR) for Docker / Azure Container Apps.
# Lovable hosting ignores this file; it is only for self-hosting.
#   docker build -t urteilsradar-web .
#   docker run -p 3000:3000 -e URTEILSRADAR_API_URL=http://<backend-host>:8000 urteilsradar-web
# URTEILSRADAR_API_URL is read at runtime: the server forwards /api/* to the backend (src/server.ts).
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV NITRO_PRESET=node-server
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
WORKDIR /app
COPY --from=build /app/.output ./.output
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
