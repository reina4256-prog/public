FROM node:24-slim
WORKDIR /service
COPY package.json package-lock.json ./
RUN npm ci --omit=optional --ignore-scripts
COPY exchange.js server.js ./
ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "server.js"]
