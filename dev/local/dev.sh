#!/usr/bin/env bash
# Purpose: Local Foundry v14 dev environment for the wy-terminal module. /data lives on local disk and the
#          working tree is mounted into the server, so a module edit needs only a browser refresh: no image
#          build, release or push. Uses the stock felddy/foundryvtt image; nothing here is published.
# Tier:    L1 (a local container and local files only)
# Env:     SCENARIO (a scenarios/<name>.json: sets the world, content modules and data folder dev/local/data/<name>; copied to scenario.json),
#          DEV_MODULES (content module ids init installs, default "alienrpg-starterset alienrpg-bbw"),
#          FOUNDRY_USERNAME, FOUNDRY_PASSWORD, FOUNDRY_LICENSE_KEY, FOUNDRY_ADMIN_KEY: needed by up and init;
#          each is read from Key Vault cloudgeek-cus-keyvault (foundry-username, foundry-password,
#          foundry-license-key, AdminPassword) when unset and az is logged in.
#          DEV_PORT (default 30005), DEV_BIND (default 0.0.0.0, use 127.0.0.1 to keep it local),
#          DEV_DATA (default dev/local/data), DEV_NAME (default alienrpg-dev), FOUNDRY_VERSION (default 14)
# Usage:   [SCENARIO=foundry-alienrpg-cotg|-dow|-hod|-hld|-ns] dev/local/dev.sh up | init | restart | down | logs | status | shell | sync-packs | reset-world | reset
#
#   up          start the server (first run downloads Foundry once into the data dir's cache)
#   init        one time: sign the licence, install the Alien system and Starter Set, create and
#               configure the world, launch it. Safe to re-run: each step skips what already exists.
#   restart     restart the server (needed after changing module.json, lang files or packs)
#   down        remove the container; the data on disk stays
#   logs        follow the server log
#   status      container state and /api/status
#   shell       a shell inside the container
#   sync-packs  copy packs/ from the working tree into the dev copy (server must be down)
#   reset-world delete only the world (to re-run init, e.g. after changing configure-world.mjs); keeps
#               Foundry, installed content and the download cache
#   reset       delete the container AND all dev data (asks first)

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
SCENARIO="${SCENARIO:-}"
CACHE="${DEV_CACHE:-${ROOT}/dev/local/cache}"
if [ -n "${SCENARIO}" ]; then
  SCENARIO_FILE="${ROOT}/scenarios/${SCENARIO}.json"
  [ -f "${SCENARIO_FILE}" ] || { echo "No scenario file ${SCENARIO_FILE}" >&2; exit 1; }
  DATA="${DEV_DATA:-${ROOT}/dev/local/data/${SCENARIO}}"
  WORLD="$(jq -r .world.id "${SCENARIO_FILE}")"
  WORLD_TITLE="$(jq -r .world.title "${SCENARIO_FILE}")"
  DEV_MODULES="${DEV_MODULES:-$(jq -r '.modules|join(" ")' "${SCENARIO_FILE}")}"
else
  DATA="${DEV_DATA:-${ROOT}/dev/local/data}"
  WORLD="alienrpg-cog"
  WORLD_TITLE="ALIEN RPG - Chariot of the Gods"
fi
NAME="${DEV_NAME:-alienrpg-dev}"
PORT="${DEV_PORT:-30005}"
BIND="${DEV_BIND:-0.0.0.0}"
VERSION="${FOUNDRY_VERSION:-14}"
URL="http://127.0.0.1:${PORT}"
PACKS="${DATA}/wy-terminal-packs"
SYSTEM_MANIFEST="https://github.com/pwatson100/alienrpg/releases/latest/download/system.json"
BUCKET="https://foundrymodulesbucket.s3.eu-north-1.amazonaws.com"
# Content modules installed by init (space separated package ids); the world enables all of them.
DEV_MODULES="${DEV_MODULES:-alienrpg-starterset alienrpg-bbw}"
SECRET_ENV="FOUNDRY_USERNAME,FOUNDRY_PASSWORD,FOUNDRY_LICENSE_KEY,FOUNDRY_ADMIN_KEY,FOUNDRY_TELEMETRY,FOUNDRY_WORLD"

if docker info >/dev/null 2>&1; then
  D=(docker)
else
  # Not in the docker group: use sudo and pass the credentials by name, never on a command line.
  D=(sudo ${SUDO_ASKPASS:+-A} "--preserve-env=${SECRET_ENV}" docker)
fi

load_secret() {
  local var="$1" kv="$2" value=""
  if [ -z "${!var:-}" ] && command -v az >/dev/null 2>&1; then
    value="$(az keyvault secret show --vault-name cloudgeek-cus-keyvault --name "${kv}" --query value -o tsv 2>/dev/null || true)"
    if [ -n "${value}" ]; then export "${var}=${value}"; fi
  fi
  if [ -z "${!var:-}" ]; then
    echo "${var} is not set and could not be read from Key Vault secret ${kv}" >&2
    exit 1
  fi
}

load_all_secrets() {
  load_secret FOUNDRY_USERNAME foundry-username
  load_secret FOUNDRY_PASSWORD foundry-password
  load_secret FOUNDRY_LICENSE_KEY foundry-license-key
  load_secret FOUNDRY_ADMIN_KEY AdminPassword
}

container_exists() { "${D[@]}" inspect "${NAME}" >/dev/null 2>&1; }

# An address another machine on the LAN can use: the host's own name is only in its own /etc/hosts.
reach_host() {
  if [ "${BIND}" != 0.0.0.0 ]; then echo "${BIND}"; return; fi
  hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^(192\.168|10\.|172\.(1[6-9]|2[0-9]|3[01]))\.' | head -1 || hostname
}
container_running() { [ "$("${D[@]}" inspect -f '{{.State.Running}}' "${NAME}" 2>/dev/null)" = true ]; }
in_container() { "${D[@]}" exec "${NAME}" "$@"; }

# Stop gracefully first: a hard kill leaves Foundry's lock file behind and the next start refuses to run.
remove_container() {
  if container_exists; then
    "${D[@]}" stop -t 60 "${NAME}" >/dev/null 2>&1 || true
    "${D[@]}" rm -f "${NAME}" >/dev/null
  fi
}

prepare_data() {
  mkdir -p "${DATA}/Data/modules" "${DATA}/Data/systems" "${DATA}/Data/worlds" "${DATA}/Config" \
    "${CACHE}" "${PACKS}"
  # One shared download cache for every scenario; adopt a zip already cached by an older layout.
  cp -n "${DATA}"/container_cache/*.zip "${CACHE}/" 2>/dev/null || true
  # The module reads scenario.json from its root, which is the mounted working tree.
  if [ -n "${SCENARIO}" ]; then cp "${SCENARIO_FILE}" "${ROOT}/scenario.json"; fi
  # Foundry opens the packs as LevelDB and writes to it; keep that out of the git-tracked packs/ folder.
  if [ -z "$(ls -A "${PACKS}" 2>/dev/null)" ]; then
    cp -a "${ROOT}/packs/." "${PACKS}/"
  fi
  # The container runs as uid 1000; make the bind mount usable when the host user is someone else.
  if [ "$(id -u)" != 1000 ]; then chmod -R a+rwX "${DATA}" || true; fi
}

wait_up() {
  local _
  for _ in $(seq 1 120); do
    if curl -fsS -o /dev/null "${URL}/api/status" 2>/dev/null; then return 0; fi
    if ! container_running; then
      echo "The container exited during start-up. Last log lines:" >&2
      "${D[@]}" logs --tail 25 "${NAME}" >&2 || true
      echo "(HTTP 429 from foundryvtt.com means the download is rate limited: wait and run 'up' again.)" >&2
      exit 1
    fi
    sleep 5
  done
  echo "Timed out waiting for Foundry on ${URL}" >&2
  exit 1
}

cmd_up() {
  load_all_secrets
  prepare_data
  if container_running && [ "${DEV_NO_WORLD:-0}" != 1 ] \
    && [ "$("${D[@]}" inspect -f '{{index .Config.Labels "alienrpg.scenario"}}' "${NAME}" 2>/dev/null)" = "${SCENARIO}" ]; then
    echo "${NAME} is already running at ${URL}"
    return 0
  fi
  remove_container
  # No container is running here, so any lock file left by a killed server is stale.
  rm -rf "${DATA}/Config/options.json.lock"
  # Launch the world automatically once it exists. init starts without it: Foundry 14 refuses admin
  # login, which installing content needs, while a world is running.
  unset FOUNDRY_WORLD
  if [ -d "${DATA}/Data/worlds/${WORLD}" ] && [ "${DEV_NO_WORLD:-0}" != 1 ]; then export FOUNDRY_WORLD="${WORLD}"; fi
  export FOUNDRY_TELEMETRY=false
  "${D[@]}" run -d --name "${NAME}" --hostname alienrpg-image-build -l "alienrpg.scenario=${SCENARIO}" \
    -p "${BIND}:${PORT}:30000" \
    -v "${DATA}:/data" \
    -v "${CACHE}:/data/container_cache" \
    -v "${ROOT}:/data/Data/modules/wy-terminal" \
    -v "${PACKS}:/data/Data/modules/wy-terminal/packs" \
    -e FOUNDRY_USERNAME -e FOUNDRY_PASSWORD -e FOUNDRY_LICENSE_KEY -e FOUNDRY_ADMIN_KEY \
    -e FOUNDRY_TELEMETRY -e FOUNDRY_WORLD \
    "felddy/foundryvtt:${VERSION}" >/dev/null
  wait_up
  echo "Foundry is up at http://$(reach_host):${PORT}"
}

JAR=""
post() {
  curl -fsS --max-time 900 -b "${JAR}" -c "${JAR}" -H "Origin: ${URL}" -X POST \
    -H 'Content-Type: application/json' --data @- "${URL}$1"
}

install_package() {
  local type="$1" id="$2" manifest="$3" _
  if [ -f "${DATA}/Data/${type}s/${id}/${type}.json" ]; then
    echo "  ${type} ${id}: already installed"
    return 0
  fi
  echo "  installing ${type} ${id}"
  jq -nc --arg t "${type}" --arg m "${manifest}" '{action:"installPackage",type:$t,manifest:$m}' | post /setup >/dev/null || true
  for _ in $(seq 1 120); do
    if [ -f "${DATA}/Data/${type}s/${id}/${type}.json" ]; then return 0; fi
    sleep 3
  done
  echo "  ${type} ${id} was not installed (does the account own it?)" >&2
  exit 1
}

cmd_init() {
  load_all_secrets
  container_running || { echo "Run 'up' first." >&2; exit 1; }
  if curl -fsS "${URL}/api/status" 2>/dev/null | jq -e '.active == true' >/dev/null 2>&1; then
    echo "A world is running; restarting the server in setup mode to install content"
    DEV_NO_WORLD=1 cmd_up
  fi
  JAR="$(mktemp)"
  trap 'rm -f "${JAR}"' EXIT

  echo "Signing the licence"
  jq -nc '{action:"enterKey",licenseKey:env.FOUNDRY_LICENSE_KEY}' | post /license >/dev/null || true
  jq -nc '{action:"signAgreement",agreement:true}' | post /license >/dev/null || true
  jq -nc '{action:"adminAuth",adminPassword:env.FOUNDRY_ADMIN_KEY}' | post /auth >/dev/null

  echo "Installing content"
  install_package system alienrpg "${SYSTEM_MANIFEST}"
  for id in ${DEV_MODULES}; do
    install_package module "${id}" "${BUCKET}/${id}/${id}-latest.json"
  done

  if [ ! -d "${DATA}/Data/worlds/${WORLD}/data" ]; then
    echo "Creating world ${WORLD}"
    jq -nc --arg id "${WORLD}" --arg t "${WORLD_TITLE}" '{action:"createWorld",id:$id,title:$t,system:"alienrpg",background:"",nextSession:null,description:"Local dev world."}' | post /create >/dev/null
    local core system
    core="$(in_container node -p "const p=JSON.parse(require('fs').readFileSync('/home/node/resources/app/package.json'));p.release.generation+'.'+p.release.build")"
    system="$(in_container node -p "JSON.parse(require('fs').readFileSync('/data/Data/systems/alienrpg/system.json')).version")"
    # classic-level resolves from Foundry's node_modules, so run the script inside the app tree.
    "${D[@]}" cp "${ROOT}/.devcontainer/configure-world.mjs" "${NAME}:/home/node/resources/app/configure-world.mjs"
    in_container env FOUNDRY_DATA_DIR=/data WORLD_ID="${WORLD}" CORE_VERSION="${core}" SYSTEM_VERSION="${system}" \
      ENABLE_MODULES="${DEV_MODULES// /,}" node /home/node/resources/app/configure-world.mjs | sed '/command code/d'
  else
    echo "World ${WORLD} already exists"
  fi

  echo "Launching ${WORLD}"
  jq -nc --arg w "${WORLD}" '{action:"launchWorld",world:$w}' | post /setup >/dev/null || true
  local _
  for _ in $(seq 1 60); do
    if curl -fsS "${URL}/api/status" | jq -e '.active == true' >/dev/null 2>&1; then
      echo "Ready: http://$(reach_host):${PORT}/join  (GameMaster, GameVTT, TabletVTT and the pregen logins; no passwords)"
      echo "Also reachable at http://localhost:${PORT}/join through a forwarded port, and by the host's Tailscale name."
      return 0
    fi
    sleep 3
  done
  echo "The world did not become active; see '$0 logs'" >&2
  exit 1
}

cmd_status() {
  if container_running; then
    echo "${NAME}: running"
    curl -fsS "${URL}/api/status" 2>/dev/null | jq -c '{active,version,world,system,systemVersion}' || echo "(server not answering yet)"
  elif container_exists; then
    echo "${NAME}: stopped"
  else
    echo "${NAME}: not created"
  fi
  echo "data: ${DATA}"
}

cmd_sync_packs() {
  if container_running; then echo "Stop the server first ('down')." >&2; exit 1; fi
  rm -rf "${PACKS}"
  mkdir -p "${PACKS}"
  cp -a "${ROOT}/packs/." "${PACKS}/"
  echo "packs copied from the working tree"
}

cmd_reset_world() {
  remove_container
  rm -rf "${DATA:?}/Data/worlds/${WORLD}"
  echo "World ${WORLD} deleted. Foundry, installed content and the download cache are kept."
  echo "Run: dev/local/dev.sh up && dev/local/dev.sh init"
}

cmd_reset() {
  read -r -p "Delete ${NAME} and ALL data in ${DATA}? Type yes: " answer
  [ "${answer}" = yes ] || { echo "Cancelled."; exit 1; }
  remove_container
  # Files the container created may be owned by uid 1000 or root; remove them through the same image.
  if [ -d "${DATA}" ]; then
    "${D[@]}" run --rm --user 0 --entrypoint sh -v "${DATA}:/d" "felddy/foundryvtt:${VERSION}" -c 'rm -rf /d/* /d/.[!.]* 2>/dev/null || true'
    rmdir "${DATA}" 2>/dev/null || true
  fi
  echo "reset done"
}

case "${1:-}" in
  up) cmd_up ;;
  init) cmd_init ;;
  restart) container_exists || { echo "Not created: run 'up'." >&2; exit 1; }; "${D[@]}" restart "${NAME}" >/dev/null; wait_up; echo "restarted" ;;
  down) remove_container; echo "${NAME} removed; data kept in ${DATA}" ;;
  logs) "${D[@]}" logs -f --tail 100 "${NAME}" 2>&1 | grep --line-buffered -vE 'Created client session|Installing package' ;;
  status) cmd_status ;;
  shell) "${D[@]}" exec -it "${NAME}" bash ;;
  sync-packs) cmd_sync_packs ;;
  reset-world) cmd_reset_world ;;
  reset) cmd_reset ;;
  *) sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'; exit 1 ;;
esac
