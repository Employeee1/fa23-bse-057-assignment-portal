FROM node:22-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/app/data \
    NPM_CONFIG_UPDATE_NOTIFIER=false

WORKDIR /app

# Install dependencies first so this layer is cached between code changes.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# The data directory is owned by the unprivileged node user, so a new named volume
# mounted on it starts with the same owner and stays writable.
RUN mkdir -p /app/data /app/reports && chown -R node:node /app/data /app/reports

USER node
EXPOSE 3000

CMD ["node", "server.js"]
