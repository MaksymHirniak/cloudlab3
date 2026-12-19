FROM node:22-alpine
WORKDIR /app
COPY package.json index.js ./
ENV TARGET_URL="http://localhost:3000/ingest" \
    API_KEY="dev-secret-key" \
    RUN_SECONDS="300" \
    TEMP_INTERVAL_MS="50" \
    HUM_INTERVAL_MS="70" \
    LIGHT_INTERVAL_MS="100"
CMD ["node", "index.js"]
