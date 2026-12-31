FROM node:22-alpine AS client
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund
COPY engine/ ./engine/
COPY public/ ./public/
COPY tools/build-client.mjs tools/build-country.mjs ./tools/
RUN npm run build:client
RUN npm run build:country -- --optional

FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY *.mjs ./
COPY engine/ ./engine/
COPY public/ ./public/
COPY --from=client /app/.local/client/ ./public/
COPY --from=client /app/.local/geo/ ./.local/geo/
COPY admin-ui/ ./admin-ui/
COPY tools/pilot-report.mjs tools/preview-wellbeing.mjs tools/mind-sheets.mjs ./tools/
USER node
RUN npm test
ENV HOST=0.0.0.0 PORT=4173 NODE_ENV=production
EXPOSE 4173
CMD ["node", "server.mjs"]
