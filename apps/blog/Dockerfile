# syntax=docker/dockerfile:1
# The blog zone's image. Build it from the repository root, the context for every image in this repo:
#   docker build -f apps/blog/Dockerfile -t mfe-lite-k8s/blog:local .
# compose.yaml builds it the same way.

# One Node base for every stage, pinned by digest: a rebuild gets the same base until someone moves the pin.
ARG NODE_IMAGE=node:24.23.0-alpine3.25@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54

FROM ${NODE_IMAGE} AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1 \
    TURBO_TELEMETRY_DISABLED=1
# pnpm comes from corepack, at the version package.json pins in "packageManager".
RUN corepack enable

# 1. Prune: keep the blog and the workspace packages it depends on. out/json holds the manifests and the pruned
#    lockfile, out/full the sources.
FROM base AS prune
WORKDIR /repo
COPY . .
RUN pnpm dlx turbo@2.11.10 prune @mfe-lite/blog --docker

# 2. Build: install from the manifests alone, so this layer is reused until a dependency changes, then add the
#    sources and build. NEXT_OUTPUT=standalone makes next build emit a self-contained server in .next/standalone.
#    The blog's build script runs Rsbuild first, which writes the federated module into public/_remotes/blog.
FROM base AS build
WORKDIR /repo
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY --from=prune /repo/out/full/ .
ENV NEXT_OUTPUT=standalone
RUN pnpm turbo run build --filter=@mfe-lite/blog

# 3. Run: the standalone server, its static assets, the public files (fragment CSS and the federated module), and
#    nothing else. No package manager, no sources, no dev dependencies; a non-root user who can write only to
#    .next/cache.
FROM ${NODE_IMAGE} AS runtime
# npm, npx, corepack and yarn are build tools. Deleting them leaves no package manager to run and takes their CVEs out
# of the scan (the base layer still holds the bytes, so the image is no smaller).
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
# Docker sets HOSTNAME to the container id, and the standalone server listens on HOSTNAME: make it every interface.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3001
WORKDIR /app
COPY --from=build /repo/apps/blog/.next/standalone/ ./
COPY --from=build /repo/apps/blog/.next/static/ ./apps/blog/.next/static/
COPY --from=build /repo/apps/blog/public/ ./apps/blog/public/
RUN mkdir -p apps/blog/.next/cache && chown node:node apps/blog/.next/cache
# Last, so a new version only changes the final layers. /healthz reports it.
ARG APP_VERSION=local
ENV APP_VERSION=${APP_VERSION}
LABEL org.opencontainers.image.title="mfe-lite-k8s blog" \
      org.opencontainers.image.source="https://github.com/vinhnguyen221b/mfe-lite-k8s" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${APP_VERSION}"
USER node
EXPOSE 3001
CMD ["node", "apps/blog/server.js"]
