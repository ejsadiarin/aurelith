# AURELITH production image: build the static bundle, serve it with nginx.
# The game renders on the player's GPU in the browser; the server only
# serves files, so the host needs no GPU (see docs/DEPLOY.md).

FROM node:22-alpine AS build
LABEL org.aurelith.app="1"
WORKDIR /app
COPY package.json package-lock.json ./
# sirius's IPv6 route to the registry is broken and its link is slow: IPv4
# first and 4 sockets (npm's default 16 starve and time out). The cache mount
# keeps downloads between rebuilds.
ENV NODE_OPTIONS=--dns-result-order=ipv4first
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund --maxsockets=4 --fetch-timeout=600000 --fetch-retries=5
COPY . .
RUN NODE_OPTIONS= npm run build
# A .gz beside every file that gains by it; nginx sends it as it is (gzip_static).
RUN find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.json' -o -name '*.svg' -o -name '*.wasm' -o -name '*.glb' -o -name '*.vrm' -o -name '*.bin' \) -size +1k -exec gzip -k -9 {} +

FROM nginx:1.29-alpine
LABEL org.aurelith.app="1"
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Which version this is, for whoever asks (/version.json, scripts/deploy-release.sh).
ARG AURELITH_COMMIT=
LABEL org.aurelith.commit="$AURELITH_COMMIT"
RUN printf '{"commit":"%s"}\n' "$AURELITH_COMMIT" > /usr/share/nginx/html/version.json
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
