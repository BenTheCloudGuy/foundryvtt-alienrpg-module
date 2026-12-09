# Sourced by the felddy entrypoint after Foundry is installed and before it
# launches (CONTAINER_PATCHES). Copies the content baked into the image
# (/opt/alienrpg/content) into the /data volume.
#
#   systems/ and modules/  replaced whenever the image content version changes
#   worlds/                copied only when the world does not exist yet, so
#                          player data in an existing world is never overwritten

_alien_src=/opt/alienrpg/content
_alien_dest=/data/Data
_alien_marker="${_alien_dest}/.alienrpg-image-version"

if [ ! -d "${_alien_src}" ]; then
  log_warn "No baked Alien RPG content at ${_alien_src}; skipping."
else
  _alien_version="$(cat "${_alien_src}/.version" 2>/dev/null || echo unknown)"

  mkdir -p "${_alien_dest}/systems" "${_alien_dest}/modules" "${_alien_dest}/worlds"

  if [ "$(cat "${_alien_marker}" 2>/dev/null)" = "${_alien_version}" ]; then
    log "Alien RPG content ${_alien_version} already staged."
  else
    log "Staging Alien RPG content ${_alien_version} into ${_alien_dest}"
    for _alien_kind in systems modules; do
      for _alien_pkg in "${_alien_src}/${_alien_kind}"/*/; do
        [ -d "${_alien_pkg}" ] || continue
        _alien_name="$(basename "${_alien_pkg}")"
        rm -rf "${_alien_dest:?}/${_alien_kind}/${_alien_name}"
        cp -a "${_alien_pkg%/}" "${_alien_dest}/${_alien_kind}/${_alien_name}"
        log_debug "Staged ${_alien_kind}/${_alien_name}"
      done
    done
    echo "${_alien_version}" > "${_alien_marker}"
  fi

  for _alien_world in "${_alien_src}/worlds"/*/; do
    [ -d "${_alien_world}" ] || continue
    _alien_name="$(basename "${_alien_world}")"
    if [ -e "${_alien_dest}/worlds/${_alien_name}" ]; then
      log "World ${_alien_name} already exists; leaving it untouched."
    else
      cp -a "${_alien_world%/}" "${_alien_dest}/worlds/${_alien_name}"
      log "Created world ${_alien_name}"
    fi
  done
fi

unset _alien_src _alien_dest _alien_marker _alien_version _alien_kind _alien_pkg _alien_name _alien_world
