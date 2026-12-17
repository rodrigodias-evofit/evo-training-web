# Imagem de verificação de build. Não é a imagem de produção.
FROM node:24.24.0-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json yarn.lock .yarnrc.yml ./
RUN yarn install --immutable
COPY . .
RUN yarn build

FROM node:24.24.0-alpine AS run
WORKDIR /app
ENV NODE_ENV=production PORT=4311 HOSTNAME=0.0.0.0
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER node
EXPOSE 4311
CMD ["node", "server.js"]
