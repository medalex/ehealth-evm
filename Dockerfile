FROM node:20-bookworm-slim

WORKDIR /app

# ganache/keccak pull prebuilt binaries; build tools are a safety net for native deps.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

EXPOSE 8546 3010
CMD ["node", "index.js"]
