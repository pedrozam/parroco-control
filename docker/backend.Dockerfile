FROM node:22-bookworm-slim

WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/src ./src
COPY backend/scripts ./scripts
COPY database /app/database

# El volumen hereda este dueño la primera vez que se monta vacío.
RUN mkdir -p /datos/archivos && chown node:node /datos/archivos

USER node
CMD ["node", "src/index.js"]
