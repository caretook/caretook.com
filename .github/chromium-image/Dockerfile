# CI's component jobs run in this image (`container:` in .github/workflows/ci.yml) in place
# of installing Chromium and its fonts on every runner. The runner's Ubuntu, Node from
# .nvmrc, and the pinned Playwright's Chromium with its system dependencies and fonts.
# Built and pushed by .github/workflows/chromium-image.yml; its tag comes from
# scripts/ci/chromium-image.mjs, which hashes this file, so any edit names a new image.
FROM ubuntu:24.04

ARG NODE_VERSION
ARG PLAYWRIGHT_VERSION

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# What the job's own steps need: git for the checkout, zstd for the Actions cache, tzdata
# for the second zone's TZ, procps for ps.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git procps tzdata xz-utils zstd \
 && rm -rf /var/lib/apt/lists/*

RUN curl -fsSLO "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
 && curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/SHASUMS256.txt" | grep " node-v${NODE_VERSION}-linux-x64.tar.xz\$" | sha256sum -c - \
 && tar -xJf "node-v${NODE_VERSION}-linux-x64.tar.xz" -C /usr/local --strip-components=1 --no-same-owner \
 && rm "node-v${NODE_VERSION}-linux-x64.tar.xz"

RUN npx -y "playwright@${PLAYWRIGHT_VERSION}" install --with-deps chromium \
 && rm -rf /var/lib/apt/lists/* /root/.npm \
 && chmod -R a+rX /ms-playwright
