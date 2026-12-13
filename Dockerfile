
FROM node:22-alpine

RUN apk add --no-cache ffmpeg

WORKDIR /app

ENV NPM_CONFIG_LEGACY_PEER_DEPS=true

COPY package.json package-lock.json* bun.lock* ./

RUN npm install --legacy-peer-deps

COPY . .

RUN npm run build \
    && npm prune --omit=dev --legacy-peer-deps \
    && mkdir -p /app/.data

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "dist/server.cjs"]
