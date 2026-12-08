# syntax=docker/dockerfile:1
# The gateway compose puts in front of the zones. Build it from the repository root:
#   docker build -f packages/routing/Dockerfile -t mfe-lite-k8s/gateway:local .
# It is the dependency-free script behind "pnpm gateway", reading the same routes.json. In Kubernetes the cluster's
# gateway takes over this job, configured from that same table.
ARG NODE_IMAGE=node:24.23.0-alpine3.25@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54

FROM ${NODE_IMAGE}
# npm, npx, corepack and yarn are not needed to run one script. Deleting them takes their CVEs out of the scan.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
WORKDIR /gateway
# package.json only for "type": "module"; Node strips the TypeScript types itself, so there is nothing to install.
COPY packages/routing/package.json packages/routing/routes.json ./
COPY packages/routing/src/match.ts ./src/
COPY packages/routing/scripts/dev-gateway.ts ./scripts/
ENV NODE_ENV=production \
    PORT=3024
LABEL org.opencontainers.image.title="mfe-lite-k8s gateway" \
      org.opencontainers.image.source="https://github.com/vinhnguyen221b/mfe-lite-k8s" \
      org.opencontainers.image.licenses="MIT"
USER node
EXPOSE 3024
CMD ["node", "scripts/dev-gateway.ts"]
