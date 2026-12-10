# Dev container

Docker-in-Docker dev container for the scenario containers. Open the folder in VS Code and choose
**Reopen in Container**; then run, inside it:

```bash
SCENARIO=foundry-alienrpg-cotg dev/local/dev.sh up
SCENARIO=foundry-alienrpg-cotg dev/local/dev.sh init
```

See [dev/local/README.md](../dev/local/README.md) for the commands. Foundry runs inside this container's own
Docker daemon and is forwarded on port 30005. `configure-world.mjs` in this folder builds each world's users and
settings from `scenarios/<name>.json`; it is used by both `dev/local/dev.sh` and the image build.
