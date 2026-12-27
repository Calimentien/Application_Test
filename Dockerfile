FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VERSION_DATE
RUN npm run build:server

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data TRUST_PROXY=true
# Le serveur n'utilise que Node : aucune dépendance à installer.
COPY package.json ./
COPY server ./server
COPY src/store.js src/shell.css src/style.css ./src/
COPY --from=build /app/dist ./dist
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server/start.js"]
