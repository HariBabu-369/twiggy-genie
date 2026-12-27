FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN npm install --workspace=@twiggy/shared --workspace=@twiggy/api --ignore-scripts

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
COPY 1797832421911-twiggy_genie_v1 ./1797832421911-twiggy_genie_v1

RUN npm run build:shared && npm run build:api

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=4000

COPY --from=builder /app ./
RUN mkdir -p /app/data

EXPOSE 4000
CMD ["node", "apps/api/dist/index.js"]
