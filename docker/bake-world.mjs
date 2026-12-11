// Bake the world: log in once as the GM in headless Chromium so the first-load work runs at
// build time instead of on a player's or GM's first visit:
//   1. the Alien system imports its own content (tables, items, macros),
//   2. wy-terminal imports the Starter Set adventure,
//   3. wy-terminal creates and plots the NAV scene.
// Waits until all three are finished, prints what the world now holds, and fails if it is empty.
//
// Env: BAKE_URL (default http://127.0.0.1:30000), BAKE_USER (default GameMaster),
//      CHROMIUM_PATH (optional: use this Chromium instead of Playwright's own download)
import { chromium } from "playwright-core";

const BASE = process.env.BAKE_URL || "http://127.0.0.1:30000";
const USER = process.env.BAKE_USER || "GameMaster";
const TIMEOUT = 900000;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-sandbox", "--headless=new"],
});
const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block" });
const page = await context.newPage();
page.setDefaultTimeout(120000);

const problems = new Set();
const consoleErrors = new Set();
page.on("pageerror", (e) => problems.add(e.message.slice(0, 160)));
page.on("console", (m) => { if (m.type() === "error") consoleErrors.add(m.text().slice(0, 200)); });

try {
  // launchWorld returns at once; wait until the world has really started (it may migrate packs first).
  const started = Date.now();
  for (;;) {
    const status = await fetch(`${BASE}/api/status`).then((r) => r.json()).catch(() => ({}));
    if (status.active === true) break;
    if (Date.now() - started > 300000) throw new Error("the world did not become active within 5 minutes");
    await new Promise((r) => setTimeout(r, 3000));
  }
  await page.goto(`${BASE}/join`);
  await page.selectOption("select[name=userId]", { label: USER });
  await page.click("button[name=join]");
  await page.waitForFunction(() => globalThis.game?.ready, null, { timeout: 180000 });
  console.log(`bake: ${USER} is in; waiting for the first-load imports`);

  const scenario = await page.evaluate(async () => {
    const res = await fetch("modules/wy-terminal/scenario.json", { cache: "no-store" });
    return res.ok ? res.json() : null;
  });
  if (!scenario) throw new Error("modules/wy-terminal/scenario.json is missing from the world");
  console.log(`bake: scenario ${scenario.containerName} ${scenario.version}`);

  // Done when every scenario adventure is imported, every pregen has its login linked, the star data
  // is imported and the NAV scene is plotted.
  await page.waitForFunction((sc) => {
    const done = game.settings.get("wy-terminal", "importedAdventurePacks") || [];
    const allAdventures = (sc.adventures || []).every((id) => done.includes(id));
    const linked = (sc.pregens || []).every((p) => game.users.getName(p.user)?.character?.name === p.actor);
    const nav = game.scenes.find((s) => s.name === "NAV");
    const removed = !game.folders.some((f) => (sc.removeFolders || []).includes(f.name));
    return game.settings.get("alienrpg", "imported") === true && allAdventures && removed && linked
      && game.settings.get("wy-terminal", "starDataImported") && !!nav && nav.tokens.size > 0;
  }, scenario, { timeout: TIMEOUT, polling: 2000 });
  await page.waitForTimeout(8000);

  const held = await page.evaluate((sc) => ({
    scenes: game.scenes.size,
    actors: game.actors.size,
    items: game.items.size,
    journals: game.journal.size,
    tables: game.tables.size,
    macros: game.macros.size,
    navTokens: game.scenes.find((s) => s.name === "NAV")?.tokens.size ?? 0,
    adventures: game.settings.get("wy-terminal", "importedAdventurePacks"),
    pregens: (sc.pregens || []).length,
    users: game.users.map((u) => `${u.name}[${u.getFlag("wy-terminal", "mode")}]->${u.character?.name ?? "-"}`),
  }), scenario);
  console.log("bake: world now holds", JSON.stringify(held));

  const modes = new Set(held.users.map((u) => u.match(/\[(.*?)\]/)?.[1]));
  if (held.scenes < 5 || held.tables < 1 || held.actors < held.pregens || !["gm", "game", "tablet", "sheet"].every((m) => modes.has(m))) {
    throw new Error(`world looks incomplete after the first load: ${JSON.stringify(held)}`);
  }
} catch (e) {
  console.error("bake: FAILED:", e.message);
  try {
    console.error("  url:", page.url(), "| title:", await page.title());
    console.error("  body text:", ((await page.textContent("body", { timeout: 5000 })) || "").replace(/\s+/g, " ").slice(0, 300));
  } catch (_) { /* page not available */ }
  for (const p of problems) console.error("  page error:", p);
  for (const c of consoleErrors) console.error("  console error:", c);
  await browser.close();
  process.exit(1);
}
for (const p of problems) console.log("bake: page error (not fatal):", p);
await browser.close();
