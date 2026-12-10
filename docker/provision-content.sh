#!/usr/bin/env bash
# Purpose: Build the content tree for the Alien RPG Foundry image. Starts a
#          throwaway licensed Foundry (felddy) with the owner's account,
#          installs the Alien RPG system, wy-terminal and the purchased
#          (protected) Free League modules through Foundry's own package
#          installer, creates and configures the world, then copies the result
#          to .image-content/ for `docker build`.
# Tier:    L1 (local containers only; no remote writes)
# Env:     FOUNDRY_USERNAME, FOUNDRY_PASSWORD, FOUNDRY_LICENSE_KEY (required);
#          SCENARIO (scenarios/<name>.json, default foundry-alienrpg-cotg: world, modules, users),
#          FOUNDRY_VERSION (default 14), WORLD_ID (default: the scenario's world id),
#          FOUNDRY_HOSTNAME (default alienrpg-image-build, keep it stable so the
#          licence signature is reused), PREMIUM_MODULES (space separated ids),
#          PROVISION_PORT (host port for the throwaway server, default 30000),
#          FOUNDRY_CACHE_VOLUME (docker volume for the Foundry download cache, shared with the smoke test),
#          SKIP_BAKE (1 = do not run the headless GM first load), CHROMIUM_PATH (use this
#          Chromium for the bake step instead of downloading Playwright's)
# Usage:   docker/provision-content.sh   (run from anywhere; needs docker, curl, jq)
#
# Protected packages have no download URL in their manifest; only a licensed
# Foundry server can obtain one, which is why a real server does the install.
# The output holds licensed content: never upload it as an artifact.

set -euo pipefail

: "${FOUNDRY_USERNAME:?FOUNDRY_USERNAME is required}"
: "${FOUNDRY_PASSWORD:?FOUNDRY_PASSWORD is required}"
: "${FOUNDRY_LICENSE_KEY:?FOUNDRY_LICENSE_KEY is required}"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FOUNDRY_VERSION="${FOUNDRY_VERSION:-14}"
# SCENARIO names a file in scenarios/ (the container name); it sets the world, the content modules and the users.
SCENARIO="${SCENARIO:-foundry-alienrpg-cotg}"
SCENARIO_FILE="${ROOT}/scenarios/${SCENARIO}.json"
[ -f "${SCENARIO_FILE}" ] || { echo "No scenario file ${SCENARIO_FILE}" >&2; exit 1; }
WORLD_ID="${WORLD_ID:-$(jq -r .world.id "${SCENARIO_FILE}")}"
WORLD_TITLE="$(jq -r .world.title "${SCENARIO_FILE}")"
FOUNDRY_HOSTNAME="${FOUNDRY_HOSTNAME:-alienrpg-image-build}"
PREMIUM_MODULES="${PREMIUM_MODULES:-$(jq -r '.modules|join(" ")' "${SCENARIO_FILE}")}"
SYSTEM_MANIFEST="https://github.com/pwatson100/alienrpg/releases/latest/download/system.json"
BUCKET="https://foundrymodulesbucket.s3.eu-north-1.amazonaws.com"
NAME="alienrpg-provision"
PROVISION_PORT="${PROVISION_PORT:-30000}"
URL="http://127.0.0.1:${PROVISION_PORT}"
OUT="${ROOT}/.image-content"
WORK="$(mktemp -d)"
JAR="${WORK}/cookies"

FOUNDRY_ADMIN_KEY="$(openssl rand -hex 16)"
export FOUNDRY_ADMIN_KEY FOUNDRY_USERNAME FOUNDRY_PASSWORD FOUNDRY_LICENSE_KEY
if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::add-mask::${FOUNDRY_ADMIN_KEY}"; fi

cleanup() {
  docker rm -f "${NAME}" >/dev/null 2>&1 || true
  rm -rf "${WORK}"
}
trap cleanup EXIT

dump_logs() {
  echo "--- container log (progress lines removed) ---"
  docker logs "${NAME}" 2>&1 | grep -v 'Installing package - ' | tail -60 || true
}

# POST a JSON document read from stdin to a Foundry endpoint. Foundry 14 rejects
# a POST with no Sec-Fetch-Site header unless Origin matches the host.
post() {
  curl -fsS --max-time 900 -b "${JAR}" -c "${JAR}" -H "Origin: ${URL}" -X POST \
    -H 'Content-Type: application/json' --data @- "${URL}$1"
}

in_container() { docker exec "${NAME}" "$@"; }

# Version of a package manifest inside the container (the image has node, not necessarily jq).
manifest_version() {
  in_container node -p "JSON.parse(require('fs').readFileSync('$1')).version"
}

install_package() {
  local type="$1" id="$2" manifest="$3" dir resp err
  dir="/data/Data/${type}s/${id}"
  echo "Installing ${type} ${id}"
  resp="$(jq -nc --arg t "${type}" --arg m "${manifest}" \
    '{action:"installPackage",type:$t,manifest:$m}' | post /setup || true)"
  # Print only the error text; a response can carry signed download URLs.
  err="$(printf '%s' "${resp}" | jq -r '.error // empty' 2>/dev/null | cut -c1-300 || true)"
  if [ -n "${err}" ]; then
    echo "::error::${type} ${id}: ${err}" >&2
    dump_logs
    return 1
  fi
  local i
  for i in $(seq 1 120); do
    if in_container test -f "${dir}/${type}.json"; then
      echo "  ok ${id} $(manifest_version "${dir}/${type}.json" 2>/dev/null || true)"
      return 0
    fi
    sleep 5
  done
  echo "::error::${type} ${id} was not installed (check the account owns it)" >&2
  dump_logs
  return 1
}

echo "Starting felddy/foundryvtt:${FOUNDRY_VERSION} (hostname ${FOUNDRY_HOSTNAME})"
docker rm -f "${NAME}" >/dev/null 2>&1 || true
# FOUNDRY_CACHE_VOLUME (a docker volume owned by uid 1000) lets later containers reuse the Foundry download.
CACHE_MOUNT=()
if [ -n "${FOUNDRY_CACHE_VOLUME:-}" ]; then CACHE_MOUNT=(-v "${FOUNDRY_CACHE_VOLUME}:/data/container_cache"); fi
docker run -d --name "${NAME}" --hostname "${FOUNDRY_HOSTNAME}" "${CACHE_MOUNT[@]}" \
  -p "127.0.0.1:${PROVISION_PORT}:30000" \
  -e FOUNDRY_USERNAME -e FOUNDRY_PASSWORD -e FOUNDRY_LICENSE_KEY -e FOUNDRY_ADMIN_KEY \
  -e FOUNDRY_TELEMETRY=false \
  "felddy/foundryvtt:${FOUNDRY_VERSION}" >/dev/null

for i in $(seq 1 90); do
  if curl -fsS -o /dev/null "${URL}/api/status" 2>/dev/null; then break; fi
  if [ "$(docker inspect -f '{{.State.Running}}' "${NAME}" 2>/dev/null)" != true ]; then
    echo "::error::the Foundry container exited during start-up (a 429 from foundryvtt.com means the download is rate limited; wait and retry)" >&2
    dump_logs
    exit 1
  fi
  if [ "$i" = 90 ]; then
    echo "::error::Foundry did not become ready in 450 s" >&2
    dump_logs
    exit 1
  fi
  sleep 5
done
echo "Foundry is up"

# felddy writes license.json but never signs it with foundryvtt.com; protected
# packages are refused until the server has done so (same calls as
# .devcontainer/setup-foundry.sh).
echo "Activating licence"
jq -nc '{action:"enterKey",licenseKey:env.FOUNDRY_LICENSE_KEY}' | post /license >/dev/null || echo "licence enterKey returned an error (may already be active)"
jq -nc '{action:"signAgreement",agreement:true}' | post /license >/dev/null || true

jq -nc '{action:"adminAuth",adminPassword:env.FOUNDRY_ADMIN_KEY}' | post /auth >/dev/null

install_package system alienrpg "${SYSTEM_MANIFEST}"
for id in ${PREMIUM_MODULES}; do
  install_package module "${id}" "${BUCKET}/${id}/${id}-latest.json"
done

# wy-terminal comes from this checkout, not from a published manifest.
echo "Installing module wy-terminal from the checkout"
MODULE_SRC="${WORK}/wy-terminal"
mkdir -p "${MODULE_SRC}"
(cd "${ROOT}" && tar --exclude='images/GM-Terminal-Demo.mp4' -cf - \
  module.json scripts styles templates lang muthur images status packs compendium-src media) |
  tar -xf - -C "${MODULE_SRC}"
# The scenario file the module and configure-world.mjs read from the module root.
cp "${SCENARIO_FILE}" "${MODULE_SRC}/scenario.json"
in_container mkdir -p /data/Data/modules/wy-terminal
tar -C "${MODULE_SRC}" -cf - . | docker exec -i "${NAME}" tar -xf - -C /data/Data/modules/wy-terminal

echo "Creating world ${WORLD_ID}"
world_json="$(jq -nc --arg id "${WORLD_ID}" --arg t "${WORLD_TITLE}" '{action:"createWorld",id:$id,title:$t,system:"alienrpg",background:"",nextSession:null,description:"Weyland-Yutani Ship Terminal with the owned Alien RPG content."}')"
# Foundry 14 moved createWorld from /setup to /create.
printf '%s' "${world_json}" | post /create >/dev/null || printf '%s' "${world_json}" | post /setup >/dev/null
in_container test -d "/data/Data/worlds/${WORLD_ID}/data" || {
  echo "::error::world ${WORLD_ID} was not created" >&2
  dump_logs
  exit 1
}

CORE_VERSION="$(in_container node -p "const p=JSON.parse(require('fs').readFileSync('/home/node/resources/app/package.json'));p.release.generation+'.'+p.release.build")"
SYSTEM_VERSION="$(manifest_version /data/Data/systems/alienrpg/system.json)"
ENABLE_MODULES="$(echo "${PREMIUM_MODULES}" | tr ' ' ',')"

# classic-level resolves from Foundry's node_modules, so run the script inside the app tree.
docker cp "${ROOT}/.devcontainer/configure-world.mjs" "${NAME}:/home/node/resources/app/configure-world.mjs"
in_container env FOUNDRY_DATA_DIR=/data WORLD_ID="${WORLD_ID}" CORE_VERSION="${CORE_VERSION}" \
  SYSTEM_VERSION="${SYSTEM_VERSION}" ENABLE_MODULES="${ENABLE_MODULES}" \
  node /home/node/resources/app/configure-world.mjs | sed '/command code/d'

# Bake the world: a headless GM login runs the first-load imports (Alien system content, Starter
# Set adventure, NAV scene) now, so no player or GM triggers them later. SKIP_BAKE=1 skips it.
if [ "${SKIP_BAKE:-0}" != 1 ]; then
  if ! (cd "${ROOT}" && node -e "require.resolve('playwright-core')" >/dev/null 2>&1); then
    echo "Installing playwright-core for the bake step"
    (cd "${ROOT}" && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-save --no-package-lock --no-audit --no-fund playwright-core >/dev/null)
  fi
  if [ -z "${CHROMIUM_PATH:-}" ]; then
    echo "Installing Chromium for the bake step"
    # On a runner, refresh apt first (its package lists can be stale) and fall back to a plain install.
    if [ -n "${GITHUB_ACTIONS:-}" ]; then sudo apt-get update -qq || true; fi
    (cd "${ROOT}" && { npx --no-install playwright-core install ${GITHUB_ACTIONS:+--with-deps} chromium \
      || npx --no-install playwright-core install chromium; } >/dev/null)
  fi
  echo "Baking the world (first GM load)"
  jq -nc --arg w "${WORLD_ID}" '{action:"launchWorld",world:$w}' | post /setup >/dev/null
  # Chromium has no WebGL as root, and Foundry needs it: when this script runs under sudo,
  # run the bake as the invoking user.
  if [ "$(id -u)" = 0 ] && [ -n "${SUDO_USER:-}" ]; then
    (cd "${ROOT}" && sudo -u "${SUDO_USER}" -H env BAKE_URL="${URL}" CHROMIUM_PATH="${CHROMIUM_PATH:-}" node docker/bake-world.mjs) || { dump_logs; exit 1; }
  else
    (cd "${ROOT}" && BAKE_URL="${URL}" node docker/bake-world.mjs) || { dump_logs; exit 1; }
  fi
fi

docker stop -t 90 "${NAME}" >/dev/null

echo "Collecting content into ${OUT}"
rm -rf "${OUT}"
mkdir -p "${OUT}/systems" "${OUT}/modules" "${OUT}/worlds"
docker cp "${NAME}:/data/Data/systems/alienrpg" "${OUT}/systems/alienrpg"
docker cp "${NAME}:/data/Data/modules/wy-terminal" "${OUT}/modules/wy-terminal"
for id in ${PREMIUM_MODULES}; do
  docker cp "${NAME}:/data/Data/modules/${id}" "${OUT}/modules/${id}"
done
docker cp "${NAME}:/data/Data/worlds/${WORLD_ID}" "${OUT}/worlds/${WORLD_ID}"

MODULE_VERSION="$(jq -r .version "${ROOT}/module.json")"
echo "$(jq -r .version "${SCENARIO_FILE}")-${GITHUB_RUN_ID:-local}" > "${OUT}/.version"
{
  echo "foundry-core ${CORE_VERSION}"
  echo "system alienrpg ${SYSTEM_VERSION}"
  echo "module wy-terminal ${MODULE_VERSION}"
  for id in ${PREMIUM_MODULES}; do
    echo "module ${id} $(jq -r .version "${OUT}/modules/${id}/module.json")"
  done
} | tee "${OUT}/MANIFEST.txt"

du -sh "${OUT}"
