FROM node:20-buster-slim

WORKDIR /app
COPY ./bakend-cdn-defensor/package*.json ./
RUN npm install
COPY ./bakend-cdn-defensor .

CMD ["node","src/index.js"]
