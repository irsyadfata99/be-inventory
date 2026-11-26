# ---------- build ----------
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# prisma generate butuh DATABASE_URL (tidak dipakai untuk koneksi saat build)
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate \
 && npm run build

# ---------- run ----------
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

# node_modules dari build (termasuk prisma CLI untuk migrate deploy)
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts /app/package.json ./

USER node
EXPOSE 4100

# Jalankan migrasi dulu, lalu server
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/src/server.js"]