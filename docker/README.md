# Container image

`docker/Dockerfile` builds FoundryVTT (felddy base) with the Alien RPG system, the `wy-terminal` module, the
owner's purchased Free League modules and a ready world (`alienrpg-cog`).

The image contains licensed content. Push it only to a private registry. FoundryVTT itself is not in the image:
supply `FOUNDRY_USERNAME`, `FOUNDRY_PASSWORD` and `FOUNDRY_LICENSE_KEY` (and `FOUNDRY_ADMIN_KEY`) when you run it.

## Build

Run the **Build Alien RPG Foundry image** workflow (`.github/workflows/build-alienrpg-image.yml`). It is dispatch
only. Start with `dryRun` left on (build and smoke test, no push), then run with `dryRun` off to push
`registry.mitchell-family.com/foundry/alienrpg-foundry:<module.json version>`. An existing tag is refused unless
`force` is set, so bump `version` in `module.json` for a new image.

Steps inside the job:

1. `docker/provision-content.sh` starts a throwaway licensed Foundry and installs the system, `wy-terminal` and
   the modules in `PREMIUM_MODULES` through Foundry's own installer (the purchased modules are protected, so
   they have no public download URL), creates the world and runs `.devcontainer/configure-world.mjs`.
2. The result is copied to `.image-content/` (git-ignored, never upload it as an artifact).
3. `docker build` bakes it into `/opt/alienrpg/content`; `docker/patches/10-stage-alienrpg-content.sh` copies it
   into `/data` at start without touching an existing world.
4. A smoke test starts the image and checks `/api/status` reports the world active.

## Content modules

Only the Starter Set is baked in. Its Chariot of the Gods adventure is imported into the world automatically on
the first GM load, so all of its actors, items, scenes, journals and tables are available without a manual import.

| Module id | Product |
| --- | --- |
| `alienrpg-starterset` | ALIEN RPG Starter Set |

To add another, append its package id to `PREMIUM_MODULES` in `provision-content.sh`; its manifest is
`https://foundrymodulesbucket.s3.eu-north-1.amazonaws.com/<id>/<id>-latest.json`. The other purchased modules
(Core Rulebook, Building Better Worlds, Heart of Darkness, Destroyer of Worlds, Colonial Marines Operations
Manual, Operation Leading Edge) were removed from the image on purpose.

## Notes

- **Player logins show only their character sheet.** A player with an assigned character gets just that sheet,
  full screen, with the scene canvas switched off so no map or tokens are loaded. Each crew login is mapped to its
  character, with OWNER permission and a linked token. The `ship-terminal` login keeps the full-screen terminal.
- **The world is baked at build time.** `docker/bake-world.mjs` logs in once as the GM in headless Chromium so the
  Alien system import, the Starter Set adventure import and the NAV scene all happen during the build. A fresh
  container already holds everything, and no player triggers a first-run import. Skip with `SKIP_BAKE=1`.
- **NAV scene is created automatically.** On the first GM load the module creates a scene named `NAV` (when none
  exists), uses the Starter Set "Stars of the Middle Heavens" map as its background, builds the SYSTEM actors and
  plots the known systems. Turn it off with the world setting "Create NAV scene automatically".
- **Licence and world start by themselves.** `docker/patches/20-activate-licence-and-world.sh` signs the licence and
  accepts the Foundry EULA through the API (the request the AGREE button sends), then launches `alienrpg-cog`, so no
  browser step is needed. Run with `FOUNDRY_ADMIN_KEY` set (it logs in as admin to launch the world). Setting
  `FOUNDRY_ACCEPT_EULA=true`, the image default, accepts the Foundry End User License Agreement on behalf of the
  licence owner who supplied the credentials. Run with `-e FOUNDRY_ACCEPT_EULA=false` to accept it in the browser.
- The generated world creates user accounts with no password (`GameMaster`, `ship-terminal` and the crew), as the
  devcontainer does. Set passwords before exposing a container.
- Foundry is v14. The Evolved Edition modules are authored for it: on v13 the Colonial Marines Ops Manual lost
  274 of its 284 documents to "core version newer than the running version" migration errors. `wy-terminal`
  declares compatibility 13 to 14 (verified 13), so Foundry shows it as unverified on 14.
- The workflow runs a Foundry with the same licence key as other instances. A fixed hostname
  (`alienrpg-image-build`) keeps the licence signature stable between runs.
