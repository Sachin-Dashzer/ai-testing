# Single container: builds the React client and serves it from the Express server.
FROM node:20-alpine AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm install --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
# Vercel sends traffic to port 80 unless PORT is set in the project; Railway/Render/docker run set PORT themselves.
ENV PORT=80
COPY server/package*.json server/
RUN cd server && npm install --omit=dev --no-audit --no-fund
COPY server/ server/
COPY --from=client /app/client/dist client/dist
EXPOSE 80
CMD ["node", "server/src/index.js"]
