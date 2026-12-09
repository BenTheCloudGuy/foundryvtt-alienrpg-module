#!/usr/bin/env bash
# Purpose: Build the content tree for the Alien RPG Foundry image. Starts a
#          throwaway licensed Foundry (felddy) with the owner's account,
#          installs the Alien RPG system, wy-terminal and the purchased
#          (protected) Free League modules through Foundry's own package
#          installer, creates and configures the world, then copies the result
#          to .image-content/ for `docker build`.
# Tier:    L1 (local containers only; no remote writes)
# Env:     FOUNDRY_USERNAME, FOUNDRY_PASSWORD, FOUNDRY_LICENSE_KEY (required);
#          FOUNDRY_VERSION (default 14), WORLD_ID (default alienrpg-cog),
#          FOUNDRY_HOSTNAME (default alienrpg-image-build, keep it stable so the
#          licence signature is reused), PREMIUM_MODULES (space separated ids)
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
WORLD_ID="${WORLD_ID:-alienrpg-cog}"
FOUNDRY_HOSTNAME="${FOUNDRY_HOSTNAME:-alienrpg-image-build}"
PREMIUM_MODULES="${PREMIUM_MODULES:-alienrpg-corerules alienrpg-starterset alienrpg-bbw alienrpg-hod alienrpg-destroyerofworlds alienrpg-cmom alien-evolved-ole}"
SYSTEM_MANIFEST="https://github.com/pwatson100/alienrpg/releases/latest/download/system.json"
BUCKET="https://foundrymodulesbucket.s3.eu-north-1.amazonaws.com"
NAME="alienrpg-provision"
URL="http://127.0.0.1:30000"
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
docker run -d --name "${NAME}" --hostname "${FOUNDRY_HOSTNAME}" \
  -p 127.0.0.1:30000:30000 \
  -e FOUNDRY_USERNAME -e FOUNDRY_PASSWORD -e FOUNDRY_LICENSE_KEY -e FOUNDRY_ADMIN_KEY \
  -e FOUNDRY_TELEMETRY=false \
  "felddy/foundryvtt:${FOUNDRY_VERSION}" >/dev/null

for i in $(seq 1 90); do
  if curl -fsS -o /dev/null "${URL}/api/status" 2>/dev/null; then break; fi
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
in_container mkdir -p /data/Data/modules/wy-terminal
tar -C "${MODULE_SRC}" -cf - . | docker exec -i "${NAME}" tar -xf - -C /data/Data/modules/wy-terminal

echo "Creating world ${WORLD_ID}"
world_json="$(jq -nc --arg id "${WORLD_ID}" '{action:"createWorld",id:$id,title:"ALIEN RPG - Chariot of the Gods",system:"alienrpg",background:"",nextSession:null,description:"Weyland-Yutani Ship Terminal with the owned Alien RPG content."}')"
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

docker stop "${NAME}" >/dev/null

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
echo "${MODULE_VERSION}-${GITHUB_RUN_ID:-local}" > "${OUT}/.version"
{
  echo "foundry-core ${CORE_VERSION}"
  echo "system alienrpg ${SYSTEM_VERSION}"
  echo "module wy-terminal ${MODULE_VERSION}"
  for id in ${PREMIUM_MODULES}; do
    echo "module ${id} $(jq -r .version "${OUT}/modules/${id}/module.json")"
  done
} | tee "${OUT}/MANIFEST.txt"

du -sh "${OUT}"
