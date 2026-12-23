FROM node:20-alpine

WORKDIR /app

# Copy package manifests first to leverage Docker layer cache
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application source
COPY server.js seed.js ./

ENV NODE_ENV=production
EXPOSE 5000

# Run as non-root built-in node user
USER node

CMD ["node", "server.js"]
