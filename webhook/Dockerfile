# Use Node.js base image
FROM node:22-slim


# Base install (Docker CLI + Compose v2 plugin for auto-deploys)
RUN apt-get update && apt-get install -y --no-install-recommends git docker.io curl openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && ARCH=$(uname -m) \
    && mkdir -p /usr/local/lib/docker/cli-plugins \
    && curl -fsSL --retry 3 "https://github.com/docker/compose/releases/download/v2.32.4/docker-compose-linux-${ARCH}" -o /usr/local/lib/docker/cli-plugins/docker-compose \
    && chmod +x /usr/local/lib/docker/cli-plugins/docker-compose \
    && docker compose version

# Set working directory
WORKDIR /app

# Copy the webhook script and package.json if any
COPY . .

# Expose webhook port
EXPOSE 3000

# Start the webhook server
CMD ["node", "deploy.js"]
