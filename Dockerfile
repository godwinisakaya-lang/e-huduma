# ---- build ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci || npm install
COPY . .
# Public build-time values only (no secrets): VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_SITE_URL / SITE_URL
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_SITE_URL
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY VITE_SITE_URL=$VITE_SITE_URL SITE_URL=$VITE_SITE_URL
RUN npm run build

# ---- serve ----
FROM nginxinc/nginx-unprivileged:1.27-alpine
ARG VITE_SUPABASE_URL
USER root
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
RUN sed -i "s#https://YOUR-PROJECT.supabase.co#${VITE_SUPABASE_URL}#g; s#wss://YOUR-PROJECT.supabase.co#$(echo ${VITE_SUPABASE_URL} | sed 's#^https#wss#')#g" /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
