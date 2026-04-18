FROM node:20-bookworm

RUN apt-get update && apt-get install -y --no-install-recommends \
  chromium \
  ffmpeg \
  fonts-noto-color-emoji \
  fonts-dejavu-core \
  ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/package.json ./backend/package.json
COPY remotion/package.json ./remotion/package.json
COPY remotion/tsconfig.json ./remotion/tsconfig.json
COPY remotion/remotion.config.ts ./remotion/remotion.config.ts

RUN npm install --prefix ./backend && npm install --prefix ./remotion

COPY backend ./backend
COPY remotion ./remotion
COPY generated ./generated

WORKDIR /app/backend

ENV NODE_ENV=production
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

EXPOSE 3001

CMD ["npm", "start"]

