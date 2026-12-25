FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY config.json ./
COPY src ./src
RUN mkdir data && chown node:node data
USER node
CMD ["node", "src/index.js"]
