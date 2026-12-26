FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY prisma prisma
RUN npm ci
COPY . .
RUN npm run setup
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node","--import","tsx","server/main.ts"]
