FROM node:22-bookworm-slim AS compilacion

WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci
COPY frontend .
# El servidor tiene poca memoria: se limita el heap y el resto se apoya en el swap.
RUN NODE_OPTIONS=--max-old-space-size=900 npm run build

FROM nginx:alpine
RUN rm -f /etc/nginx/conf.d/default.conf
COPY docker/nginx.conf /etc/nginx/conf.d/parroco-control.conf
COPY --from=compilacion /app/dist /usr/share/nginx/html
