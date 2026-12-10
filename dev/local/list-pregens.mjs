// Lists the player characters (pregens) inside each Alien RPG adventure compendium.
// Reads the pack LevelDB files directly (a copy, so a running server is not disturbed).
// Run inside the Foundry container so classic-level resolves from Foundry's node_modules:
//   docker cp dev/local/list-pregens.mjs <container>:/home/node/resources/app/ && docker exec <container> node list-pregens.mjs
import { ClassicLevel } from "classic-level";
import fs from "node:fs";
import path from "node:path";

const MODULES = "/data/Data/modules";
const ids = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(MODULES).filter((d) => d.startsWith("alien"));
const out = {};

for (const id of ids) {
  const manifestFile = path.join(MODULES, id, "module.json");
  if (!fs.existsSync(manifestFile)) continue;
  const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf-8"));
  for (const pack of manifest.packs || []) {
    if (!["Adventure", "Actor"].includes(pack.type)) continue;
    const src = path.join(MODULES, id, pack.path || `packs/${pack.name}`);
    const copy = fs.mkdtempSync("/tmp/pk-");
    fs.cpSync(src, copy, { recursive: true });
    fs.rmSync(path.join(copy, "LOCK"), { force: true });
    const db = new ClassicLevel(copy, { valueEncoding: "json" });
    const folders = new Map();
    const actors = [];
    for await (const [key, value] of db.iterator()) {
      if (key.startsWith("!adventures!")) {
        for (const f of value.folders || []) folders.set(f._id, f.name);
        for (const a of value.actors || []) actors.push({ adventure: value.name, actor: a });
      } else if (key.startsWith("!actors!")) {
        actors.push({ adventure: pack.label || pack.name, actor: value });
      }
    }
    await db.close();
    fs.rmSync(copy, { recursive: true, force: true });
    const byType = {};
    for (const { actor } of actors) byType[actor.type] = (byType[actor.type] || 0) + 1;
    out[`${id}/${pack.name}`] = {
      actorsByType: byType,
      characters: actors
        .filter(({ actor }) => actor.type === "character")
        .map(({ adventure, actor }) => ({
          adventure,
          name: actor.name,
          folder: folders.get(actor.folder) || null,
          career: actor.system?.general?.career?.value ?? null,
        })),
    };
  }
}
console.log(JSON.stringify(out, null, 1));
