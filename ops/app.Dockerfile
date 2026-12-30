# The app. The version of Node is that of .nvmrc.
FROM node:26.15.1-slim
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The build must need no database: the address names no real server.
RUN DATABASE_URL=postgres://nowhere.invalid/treasury npm run build \
  && mkdir -p /data/files \
  && chown -R node:node .next /data/files
ENV NODE_ENV=production
USER node
CMD ["node_modules/.bin/next", "start", "--port", "3000"]
