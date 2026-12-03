# Lumio journey (static build served by nginx). Build from the repo root:
#   docker build -f apps/web/Dockerfile --build-arg VITE_LUMIO_API_URL=https://api.example.com.au -t lumio-web .
# VITE_* values are baked in at build time: build once per environment.
FROM node:22-alpine AS build
WORKDIR /repo/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY contracts /repo/contracts
COPY apps/web ./
ARG VITE_LUMIO_API_URL=""
ARG BUILD_MODE=customer
# Licensee details: the build fails without them (vite.config.ts licenseeGuard). See .env.example.
ARG VITE_LICENSEE_NAME=""
ARG VITE_LICENSEE_ABN=""
ARG VITE_ACL_NUMBER=""
ARG VITE_CREDIT_GUIDE_URL=""
ARG VITE_PRIVACY_URL=""
ENV VITE_LUMIO_API_URL=${VITE_LUMIO_API_URL} \
    VITE_LICENSEE_NAME=${VITE_LICENSEE_NAME} \
    VITE_LICENSEE_ABN=${VITE_LICENSEE_ABN} \
    VITE_ACL_NUMBER=${VITE_ACL_NUMBER} \
    VITE_CREDIT_GUIDE_URL=${VITE_CREDIT_GUIDE_URL} \
    VITE_PRIVACY_URL=${VITE_PRIVACY_URL}
# customer = journey only (no staff console) · production = staff build with the assessment console
RUN npx vite build --mode ${BUILD_MODE} --outDir /out

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /out /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
