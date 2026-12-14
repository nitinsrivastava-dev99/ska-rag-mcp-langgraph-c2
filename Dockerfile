FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends libgomp1 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

WORKDIR /app
COPY backend ./backend
COPY sample ./sample

WORKDIR /app/backend
ENV PORT=8081
EXPOSE 8081

CMD ["sh", "-c", "if [ ! -s /app/data/knowledge.db ]; then npm run ingest; fi && exec npm run start"]
