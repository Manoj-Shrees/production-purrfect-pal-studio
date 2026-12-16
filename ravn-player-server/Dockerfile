# Multi-Stage Production Dockerfile for Ravn Player Streaming Server with FFmpeg
FROM node:20-bookworm-slim AS builder

WORKDIR /app

# Install all dependencies (including TypeScript & @types/* devDependencies for build)
COPY package*.json ./
RUN npm ci || npm install

# Copy TypeScript config and source
COPY tsconfig.json ./
COPY src/ ./src/

# Build TypeScript to JavaScript and copy SQL schema into dist/db
RUN npm run build && mkdir -p dist/db && cp src/db/schema.sql dist/db/schema.sql

# ── Production Runtime Image ─────────────────────────────────────────────────
FROM node:20-bookworm-slim AS runner

# Install FFmpeg and essential media libraries
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install only production dependencies
COPY package*.json ./
RUN (npm ci --omit=dev || npm install --omit=dev) && npm cache clean --force

# Copy compiled dist artifacts from builder
COPY --from=builder /app/dist ./dist

# Ensure media and cache mount points exist and are writable
RUN mkdir -p /media/uploads /media/uploads/.chunks /media/subtitles /media/artwork /tmp/ravn_hls /tmp/ravn_thumbs

# Environment variables
ENV PORT=4000
ENV HOST=0.0.0.0
ENV NODE_ENV=production
ENV MEDIA_ROOT=/media
ENV UPLOAD_DIR=/media/uploads
ENV SUBTITLES_DIR=/media/subtitles
ENV ARTWORK_DIR=/media/artwork
ENV TRANSCODE_CACHE_DIR=/tmp/ravn_hls
ENV THUMBNAIL_DIR=/tmp/ravn_thumbs

EXPOSE 4000

CMD ["node", "dist/index.js"]
