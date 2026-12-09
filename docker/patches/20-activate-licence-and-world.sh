# Sourced by the felddy entrypoint before Foundry launches (CONTAINER_PATCHES).
# Starts a background helper that waits for the server, then without a browser:
#   1. signs the licence and accepts the Foundry EULA, the same request the
#      AGREE button sends (only when FOUNDRY_ACCEPT_EULA=true, the default here),
#   2. launches FOUNDRY_WORLD as admin (needs FOUNDRY_ADMIN_KEY).
# Setting FOUNDRY_ACCEPT_EULA=true accepts the Foundry Virtual Tabletop End User
# License Agreement on behalf of the licence owner who supplied the credentials.
# Set it to false to accept in the browser instead.
#
# Foundry 14 rejects a POST unless an Origin header matches the host.

_alien_activate() {
  local url="http://127.0.0.1:${FOUNDRY_PORT:-30000}"
  local jar i
  jar="$(mktemp)"

  _alien_post() {
    curl -fsS --max-time 120 -b "${jar}" -c "${jar}" -H "Origin: ${url}" -X POST \
      -H 'Content-Type: application/json' --data @- "${url}$1" >/dev/null
  }

  for i in $(seq 1 150); do
    curl -fsS -o /dev/null "${url}/api/status" 2>/dev/null && break
    sleep 2
  done

  if curl -fsS "${url}/api/status" 2>/dev/null | jq -e '.active == true' >/dev/null 2>&1; then
    log "Alien RPG activation: world already active."
    return 0
  fi

  if [ "${FOUNDRY_ACCEPT_EULA:-false}" = "true" ] && [ -n "${FOUNDRY_LICENSE_KEY:-}" ]; then
    log "Alien RPG activation: signing the licence and accepting the EULA (FOUNDRY_ACCEPT_EULA=true)."
    jq -nc '{action:"enterKey",licenseKey:env.FOUNDRY_LICENSE_KEY}' | _alien_post /license || true
    jq -nc '{action:"signAgreement",agreement:true}' | _alien_post /license || true
  else
    log "Alien RPG activation: not accepting the EULA; do it in the browser."
  fi

  if [ -n "${FOUNDRY_ADMIN_KEY:-}" ] && [ -n "${FOUNDRY_WORLD:-}" ]; then
    jq -nc '{action:"adminAuth",adminPassword:env.FOUNDRY_ADMIN_KEY}' | _alien_post /auth || true
    if jq -nc --arg w "${FOUNDRY_WORLD}" '{action:"launchWorld",world:$w}' | _alien_post /setup; then
      log "Alien RPG activation: launched world ${FOUNDRY_WORLD}."
    else
      log_warn "Alien RPG activation: could not launch world ${FOUNDRY_WORLD}."
    fi
  else
    log_warn "Alien RPG activation: FOUNDRY_ADMIN_KEY or FOUNDRY_WORLD not set; not launching a world."
  fi
  rm -f "${jar}"
}

( _alien_activate ) &
disown 2>/dev/null || true
