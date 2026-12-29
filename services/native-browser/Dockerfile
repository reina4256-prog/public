FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends xvfb xauth libnss3 libatk-bridge2.0-0 libgtk-3-0 libgbm1 libasound2 libxss1 libdrm2 libxshmfence1 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY . .
# Build context MUST be the generated allowlisted bundle, never the repository.
# A reviewed official Linux CLI artifact and its SHA512 must be provisioned at
# BROWSER_PRO_BINARY. The host never downloads an unpinned runtime at startup.
RUN chown root:root node_modules/electron/dist/chrome-sandbox && chmod 4755 node_modules/electron/dist/chrome-sandbox
USER node
EXPOSE 4189
CMD ["xvfb-run", "-a", "node", "services/native-browser/launch.js"]
