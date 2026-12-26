# Build Stage
FROM node:24-alpine AS build

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build

FROM node:24-alpine AS session
WORKDIR /app
RUN mkdir /data && chown node:node /data && chmod 700 /data
COPY session/ ./session/
# A restrictive checkout umask can leave root-owned modules unreadable by node.
RUN chmod 755 /app /app/session && chmod 644 /app/session/*.mjs
USER node
RUN node --check session/server.mjs && node --check session/proxy.mjs
CMD ["node", "session/server.mjs"]

# Production Stage
FROM nginx:alpine

# Copy the build output to Nginx's html folder
COPY --from=build /app/dist /usr/share/nginx/html

# Copy custom Nginx configuration to handle React Router
ENV APP_ORIGIN=https://app.schollygo.com
ENV NGINX_ENVSUBST_FILTER=^APP_ORIGIN$
COPY nginx.conf /etc/nginx/templates/default.conf.template

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
