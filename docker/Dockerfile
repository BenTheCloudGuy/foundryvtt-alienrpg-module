
# FoundryVTT + Alien RPG image — end-to-end, zero-interaction
#
# Builds on the community felddy/foundryvtt base image and automates the whole
# chain so the container comes up ready to play:
#
#   1. Download & install FoundryVTT      (felddy base, at container start)
#   2. Install the licence                (felddy base, at container start)
#   3. Install the Alien RPG game system  (baked in, staged on first boot)
#   4. Install the wy-terminal module     (baked in, staged on first boot)
#   5. Install the owned Alien RPG content modules (baked in, staged on first boot)
#   6. Create an Alien RPG game world     (baked in, copied on first boot)
#   7. Launch that world automatically    (FOUNDRY_WORLD)
#
# Steps 1-2 are performed at start-up by the felddy base using YOUR own
# FoundryVTT account. FoundryVTT is proprietary and its licence forbids
# redistribution, so it is never baked into this image — you supply
# FOUNDRY_USERNAME / FOUNDRY_PASSWORD (and optionally FOUNDRY_LICENSE_KEY)
# once, via environment variables or Docker secrets, and everything else is
# fully automatic with no clicking required.
#
# Steps 3-6 use content prepared by .github/workflows/build-alienrpg-image.yml
# in .image-content/ (never committed). The workflow runs a licensed Foundry
# with the owner's account so the purchased (protected) Free League modules
# are installed through Foundry's own package installer, then copies the
# resulting systems/, modules/ and worlds/ here. The image therefore holds
# licensed content and MUST ONLY be pushed to a private registry.
#
# Staging into /data runs from a CONTAINER_PATCHES script (docker/patches)
# because the felddy base declares `VOLUME ["/data"]`; build-time writes to
# /data are discarded, so the content is baked into a non-volume path and
# copied into /data when the container starts.
###############################################################################

# Global ARG (declared before the FROM) so it can be used in the base image
# reference below. Foundry v14: the Evolved Edition modules are authored for it
# (a v13 server cannot migrate their compendium documents) and the cluster runs 14.
# Override with --build-arg FOUNDRY_VERSION for a different major line.
ARG FOUNDRY_VERSION=14

FROM felddy/foundryvtt:${FOUNDRY_VERSION}

# The scenario's world id (scenarios/<containerName>.json); the world the container launches.
ARG WORLD_ID=alienrpg-cog
ARG SCENARIO_TITLE="FoundryVTT + Alien RPG"

LABEL org.opencontainers.image.title="FoundryVTT + Alien RPG" \
      org.opencontainers.image.description="FoundryVTT with the Alien RPG system, Weyland-Yutani Ship Terminal module and the owner's purchased Alien RPG content pre-installed, auto-launching an Alien RPG world. Contains licensed content: private registry only." \
      org.opencontainers.image.source="https://github.com/BenTheCloudGuy/foundryvtt-alienrpg-module" \
      org.opencontainers.image.licenses="MIT"

# Bake the Alien RPG system, wy-terminal module, purchased content modules and
# the pre-built world into a NON-volume path. The felddy base declares
# VOLUME ["/data"], so anything copied into /data at build time would be
# discarded. A start-up patch copies this content into /data/Data instead.
COPY --chown=node:node .image-content/ /opt/alienrpg/content/

# Install the start-up patch that stages content, creates the Alien RPG world,
# and pre-enables the module. felddy sources every file in CONTAINER_PATCHES
# after Foundry is installed but before it is launched.
COPY --chown=node:node docker/patches/ /opt/alienrpg/patches/

# Auto-run the patch on every start, and auto-launch the world it creates.
#   CONTAINER_PATCHES    – directory of start-up scripts sourced by the entrypoint
#   FOUNDRY_WORLD        – world directory name to launch automatically
#   FOUNDRY_TELEMETRY    – answer the telemetry prompt so start-up needs no input
#   FOUNDRY_ACCEPT_EULA  – accept the Foundry EULA for the licence owner through the
#                          API at start-up (set to false to accept in the browser)
ENV CONTAINER_PATCHES=/opt/alienrpg/patches \
    FOUNDRY_WORLD=${WORLD_ID} \
    FOUNDRY_TELEMETRY=false \
    FOUNDRY_ACCEPT_EULA=true
