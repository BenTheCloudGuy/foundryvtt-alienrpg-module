# Local dev environment

A Foundry v14 server in Docker for working on the `wy-terminal` module. The server data (`/data`) lives on local
disk in `dev/local/data/` (git-ignored) and the working tree is mounted straight into the server as the module, so
**a module edit needs only a browser refresh**: no image build, release or push. It uses the stock
`felddy/foundryvtt` image; nothing here is published.

## First time

Pick a scenario with `SCENARIO=foundry-alienrpg-cotg` (or `-dow`, `-hod`, `-hld`, `-ns`); each gets its own data folder `dev/local/data/<scenario>` and shares one Foundry download cache. Without `SCENARIO` the original Chariot of the Gods world in `dev/local/data` is used.

```bash
SCENARIO=foundry-alienrpg-dow dev/local/dev.sh up      # start the server; the first run downloads Foundry into dev/local/data/container_cache
SCENARIO=foundry-alienrpg-dow dev/local/dev.sh init    # one time: sign the licence, install the Alien system + Starter Set, create the world, launch it
```

Credentials come from `FOUNDRY_USERNAME`, `FOUNDRY_PASSWORD`, `FOUNDRY_LICENSE_KEY` and `FOUNDRY_ADMIN_KEY`; any
that are unset are read from Key Vault `cloudgeek-cus-keyvault` (`foundry-username`, `foundry-password`,
`foundry-license-key`, `AdminPassword`). Nothing is written to disk or put on a command line.

Open `http://<host>:30005/join`. Users: `GameMaster`, `JOHN.WILSON`, `KAYLA_RYE`, `LEAH_DAVIS`, `LYRON_CHAN`,
`VANESSA_MILLER`, `ship-terminal` (no passwords). The setup admin password is `FOUNDRY_ADMIN_KEY`.

## Day to day

| You changed | Do this |
| --- | --- |
| `scripts/`, `templates/`, `styles/` | Hard refresh the browser (Ctrl+Shift+R) |
| `module.json`, `lang/`, settings registration | `dev/local/dev.sh restart`, then refresh |
| `packs/` | `dev/local/dev.sh down`, `dev/local/dev.sh sync-packs`, `dev/local/dev.sh up` |
| `.devcontainer/configure-world.mjs` | `dev/local/dev.sh reset`, `up`, `init` (it only runs when the world is created) |

| Command | What it does |
| --- | --- |
| `up` | Start the server |
| `init` | One-time content install and world creation; safe to re-run |
| `restart` | Restart the server |
| `down` | Remove the container; the data on disk stays |
| `logs` | Follow the server log |
| `status` | Container state and `/api/status` |
| `shell` | A shell inside the container |
| `sync-packs` | Refresh the dev copy of `packs/` (server must be down) |
| `reset` | Delete the container and all dev data (asks first) |

## Settings

`DEV_PORT` (default `30005`), `DEV_BIND` (default `0.0.0.0`; use `127.0.0.1` to keep it local), `DEV_DATA`
(default `dev/local/data`), `DEV_NAME` (default `alienrpg-dev`), `FOUNDRY_VERSION` (default `14`).

## How it works

- `/data` is a bind mount of `dev/local/data/`, so the world, the downloaded Foundry release and installed content
  survive `down` and are easy to inspect or back up. Removing the container does not re-download Foundry.
- The repo root is mounted over `/data/Data/modules/wy-terminal`. Foundry writes to the module's compendium
  (`packs/`, a LevelDB), so that folder is a separate copy in `dev/local/data/wy-terminal-packs/` and your tracked
  `packs/` files are never touched.
- Foundry 14 rejects API POSTs without a matching `Origin` header, so the script sends one.
- This is separate from the container image (`docker/`), which bakes everything in for a release.
- The setup uses the same Foundry licence key as your other instances: stop other servers you are not using.
