#!/usr/bin/env bash
# Runs the screenshot specs inside the Playwright image that matches the
# installed @playwright/test, against a throwaway MongoDB. The only supported
# way to run them, here and in CI: pixels depend on the system's fonts, so
# every reference has to come from the same image. Extra arguments go to
# `playwright test`.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start it and try again." >&2
  exit 1
fi

playwright_version=$(node -p "require('@playwright/test/package.json').version")
pnpm_version=$(node -p "require('./package.json').packageManager.split('@')[1].split('+')[0]")
image="mcr.microsoft.com/playwright:v${playwright_version}-noble"
# Same architecture as the CI runners, also on an Apple Silicon Mac: glyph
# rasterization is not guaranteed to match across architectures.
platform="linux/amd64"

if ! docker image inspect "$image" >/dev/null 2>&1 &&
  ! docker pull --platform "$platform" "$image"; then
  echo "The image for Playwright ${playwright_version} is not published yet (or the registry can't be reached): ${image}" >&2
  exit 1
fi

run_id="jovra-visual-$$"
user="$(id -u):$(id -g)"

cleanup() {
  docker rm --force "${run_id}-app" "${run_id}-mongo" >/dev/null 2>&1 || true
  docker network rm "$run_id" >/dev/null 2>&1 || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM

docker network create "$run_id" >/dev/null
docker run --detach --name "${run_id}-mongo" --network "$run_id" --network-alias mongo \
  mongo:8 >/dev/null

# Named volumes, so macOS binaries in node_modules and a local .next never
# mix with the Linux ones. The mount points are created here first because
# Docker would create missing ones as root.
mkdir -p node_modules .next
mounts=(
  --volume "$PWD:/work"
  --volume jovra-visual-node-modules:/work/node_modules
  --volume jovra-visual-next:/work/.next
  --volume jovra-visual-pnpm-store:/pnpm-store
)
# Next would load this by itself. Hidden, so real keys stay out of the
# container and the pages look the same as in CI, which has no such file.
if [ -f .env.local ]; then
  mounts+=(--volume /dev/null:/work/.env.local:ro)
fi

# Fresh volumes belong to root, and everything below runs as the caller so
# the PNGs and the report do too.
docker run --rm --platform "$platform" "${mounts[@]}" "$image" \
  chown "$user" /work/node_modules /work/.next /pnpm-store

# The image has no corepack, so pnpm comes from npm at the version pinned in
# package.json.
docker run --rm --init --ipc=host --platform "$platform" \
  --name "${run_id}-app" --network "$run_id" --user "$user" --workdir /work \
  "${mounts[@]}" \
  --env HOME=/tmp/home \
  --env CI=true \
  --env HUSKY=0 \
  --env NEXT_TELEMETRY_DISABLED=1 \
  --env PUPPETEER_SKIP_DOWNLOAD=1 \
  --env PLAYWRIGHT_VISUAL_DOCKER=1 \
  --env PNPM_VERSION="$pnpm_version" \
  --env MONGODB_URI=mongodb://mongo:27017/jovra_e2e \
  --env AUTH_SECRET=ci-placeholder-secret \
  --env AUTH_GITHUB_ID=ci-placeholder-id \
  --env AUTH_GITHUB_SECRET=ci-placeholder-secret \
  --env RESEND_API_KEY=ci-placeholder-key \
  --env EMAIL_FROM="Jovra <ci-placeholder@resend.dev>" \
  "$image" bash -euo pipefail -c '
    npm install --global --silent --prefix /tmp/npm "pnpm@$PNPM_VERSION"
    export PATH="/tmp/npm/bin:$PATH"
    pnpm install --frozen-lockfile --store-dir /pnpm-store
    pnpm exec playwright test --project=visual-desktop --project=visual-mobile "$@"
  ' visual "$@"
