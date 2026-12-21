FROM node:24.11.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --ignore-scripts
# npm silently skips optional packages that fail to download; stop here if the ngrok Linux binary is missing.
RUN node -e "require('@ngrok/ngrok')"

FROM node:24.11.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package*.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node scripts/runpod/edict-documents-qwen36.sh ./scripts/runpod/edict-documents-qwen36.sh
COPY --chown=node:node certs ./certs
# ffmpeg (images and video frames) and poppler (first PDF page) draw small document thumbnails;
# ffmpeg and heif-convert (iPhone HEIC photos) turn other image formats into PNG for the document treatment.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg poppler-utils libheif-examples && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /app/data/documents /run/edict && chown -R node:node /app/data /run/edict
USER node
EXPOSE 3100
CMD ["node","dist/api.js"]
