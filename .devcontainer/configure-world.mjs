#!/usr/bin/env node
/**
 * configure-world.mjs
 * Post-launch world configuration for the alienrpg-dev world.
 * Runs AFTER FoundryVTT is stopped so LevelDB is unlocked.
 *
 * Tasks:
 *  1. Enable the wy-terminal module
 *  2. Create users: GameMaster (GM), ship-terminal (shared PLAYER),
 *     JOHN.WILSON, KAYLA_RYE, LEAH_DAVIS, LYRON_CHAN, VANESSA_MILLER (PLAYERs)
 *  3. Import all actors from the wyt-cog-actors compendium pack
 *  4. Set recommended GM-Terminal default settings
 */

import { ClassicLevel } from 'classic-level';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';

// Defaults match the devcontainer; the container image build overrides them
// (FOUNDRY_DATA_DIR=/data, WORLD_ID=alienrpg-cog, CORE_VERSION and SYSTEM_VERSION from the install).
const DATA_DIR = process.env.FOUNDRY_DATA_DIR || path.join(process.env.HOME, 'foundrydata');
const WORLD_ID = process.env.WORLD_ID || 'alienrpg-dev';
const WORLD_DIR = path.join(DATA_DIR, 'Data', 'worlds', WORLD_ID);
const WORLD_DATA = path.join(WORLD_DIR, 'data');
const MODULE_DIR = path.join(DATA_DIR, 'Data', 'modules', 'wy-terminal');
const COMPENDIUM_SRC = path.join(MODULE_DIR, 'compendium-src', 'wyt-cog-actors');

// The scenario file (scenario.json at the module root, or SCENARIO_FILE) says which users, modes,
// content modules and settings this world gets. Without one the original Chariot of the Gods
// defaults below apply.
const SCENARIO_FILE = process.env.SCENARIO_FILE || path.join(MODULE_DIR, 'scenario.json');
const SCENARIO = fs.existsSync(SCENARIO_FILE) ? JSON.parse(fs.readFileSync(SCENARIO_FILE, 'utf-8')) : null;
if (SCENARIO) console.log(`  ✔  Scenario ${SCENARIO.containerName} ${SCENARIO.version}`);

function randomId(length = 16) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) id += chars[bytes[i] % chars.length];
  return id;
}

const NOW = Date.now();
const CORE_VERSION = process.env.CORE_VERSION || '13.351';
const SYSTEM_ID = 'alienrpg';
const SYSTEM_VERSION = process.env.SYSTEM_VERSION || '4.0.0';

function makeStats(extra = {}) {
  return {
    coreVersion: CORE_VERSION,
    systemId: SYSTEM_ID,
    systemVersion: SYSTEM_VERSION,
    createdTime: NOW,
    modifiedTime: NOW,
    lastModifiedBy: null,
    compendiumSource: null,
    duplicateSource: null,
    exportSource: null,
    ...extra,
  };
}

// ── 1. Enable wy-terminal (plus any ENABLE_MODULES ids, comma separated) ───
const MODULES_TO_ENABLE = [
  'wy-terminal',
  ...(process.env.ENABLE_MODULES || '').split(',').map(s => s.trim()).filter(Boolean),
  ...((SCENARIO && SCENARIO.modules) || []),
].filter((m, i, all) => all.indexOf(m) === i);

async function enableModule(settingsDb) {
  let configId = null;
  let existing = {};

  for await (const [key, value] of settingsDb.iterator()) {
    if (value.key === 'core.moduleConfiguration') {
      configId = value._id;
      try { existing = JSON.parse(value.value); } catch {}
      break;
    }
  }

  const pending = MODULES_TO_ENABLE.filter(m => !existing[m]);
  if (!pending.length) {
    console.log(`  ✔  Modules already enabled: ${MODULES_TO_ENABLE.join(', ')}`);
    return;
  }

  for (const m of pending) existing[m] = true;
  const id = configId || randomId();
  const doc = {
    key: 'core.moduleConfiguration',
    value: JSON.stringify(existing),
    _id: id,
    user: null,
    _stats: makeStats(),
  };
  await settingsDb.put(`!settings!${id}`, doc);
  console.log(`  ✔  Enabled modules: ${pending.join(', ')}`);
}

// ── 2. Create user accounts ─────────────────────────────────────────────────
const PALETTE = ['#33ccff', '#e6c200', '#ff4081', '#7c4dff', '#00e5ff', '#ff9800', '#8bc34a', '#e91e63'];

// mode is stored as the user flag wy-terminal.mode: sheet (own character sheet only), game (shared
// MU/TH/UR terminal and maps), tablet (GM touch interface) or gm (normal Foundry UI).
const USERS_TO_CREATE = SCENARIO
  ? [
    { name: 'GameMaster', role: 4, color: '#ff6400', mode: 'gm' },
    { name: 'GameVTT', role: 1, color: '#00ff41', mode: 'game' },
    { name: 'TabletVTT', role: 1, color: '#ffffff', mode: 'tablet' },
    ...(SCENARIO.pregens || []).map((p, i) => ({ name: p.user, role: 1, color: PALETTE[i % PALETTE.length], mode: 'sheet' })),
  ]
  : [
    { name: 'GameMaster',       role: 4, color: '#ff6400', mode: 'gm' },
    { name: 'ship-terminal',    role: 1, color: '#00ff41', mode: 'game' },
    { name: 'JOHN.WILSON',      role: 1, color: '#33ccff', mode: 'sheet' },
    { name: 'KAYLA_RYE',        role: 1, color: '#e6c200', mode: 'sheet' },
    { name: 'LEAH_DAVIS',       role: 1, color: '#ff4081', mode: 'sheet' },
    { name: 'LYRON_CHAN',       role: 1, color: '#7c4dff', mode: 'sheet' },
    { name: 'VANESSA_MILLER',   role: 1, color: '#00e5ff', mode: 'sheet' },
  ];

/**
 * Create an empty-password hash.
 * FoundryVTT v13 always runs testPassword() even for "no password" users.
 * We must store a hash of '' (empty string) so submitting a blank form succeeds.
 */
function createEmptyPassword() {
  const salt = crypto.randomBytes(32).toString('hex').slice(0, 64);
  const hash = crypto.pbkdf2Sync('', salt, 1000, 64, 'sha512').toString('hex');
  return { hash, salt };
}

async function createUsers(usersDb) {
  // Collect existing users: name → { _id, key }
  const existingUsers = new Map();
  for await (const [key, value] of usersDb.iterator()) {
    existingUsers.set(value.name, { _id: value._id, key });
  }

  // Remove users not in USERS_TO_CREATE (clean up old user accounts)
  const desiredNames = new Set(USERS_TO_CREATE.map(u => u.name));
  for (const [name, { _id, key }] of existingUsers) {
    if (!desiredNames.has(name)) {
      await usersDb.del(key);
      console.log(`  ✖  Removed old user: ${name} (${_id})`);
    }
  }

  // Map of userName → userId (includes both existing and newly created)
  const userIdMap = new Map();

  for (const { name, role, color, mode } of USERS_TO_CREATE) {
    if (existingUsers.has(name)) {
      console.log(`  ✔  ${name} user already exists`);
      userIdMap.set(name, existingUsers.get(name)._id);
      continue;
    }

    const id = randomId();
    const { hash, salt } = createEmptyPassword();
    const user = {
      name,
      role,
      _id: id,
      password: hash,
      passwordSalt: salt,
      avatar: null,
      character: null,
      color,
      pronouns: '',
      hotbar: {},
      permissions: {},
      flags: { 'wy-terminal': { mode } },
      _stats: makeStats(),
    };
    await usersDb.put(`!users!${id}`, user);
    userIdMap.set(name, id);
    const roleName = role === 4 ? 'GAMEMASTER' : 'PLAYER';
    console.log(`  ✔  Created ${name} user (${roleName}, mode ${mode}, no password)`);
  }

  return userIdMap;
}

// ── 3. Import wyt-cog-actors from compendium-src JSON files ─────────────────
async function importCompendiumActors(actorsDb, foldersDb) {
  // The module's own Chariot of the Gods crew is only for scenarios that ask for it.
  if (SCENARIO && SCENARIO.importModuleCrew !== true) {
    console.log('  ✔  Module crew actors not requested by the scenario');
    return;
  }
  // Check if actors already exist
  let actorCount = 0;
  for await (const _ of actorsDb.iterator()) actorCount++;
  if (actorCount > 0) {
    console.log(`  ✔  Actors already imported (${actorCount} found)`);
    return;
  }

  // Map subfolder names to display names
  const FOLDER_CONFIG = {
    montero:   { name: 'Montero Crew',  color: '#28cc72' },
    cronus:    { name: 'Cronus Crew',    color: '#28cc72' },
    sotillo:   { name: 'Sotillo Crew',   color: '#28cc72' },
    creatures: { name: 'Creatures',      color: '#cc2828' },
  };

  if (!fs.existsSync(COMPENDIUM_SRC)) {
    console.error(`  ✖  Compendium source not found: ${COMPENDIUM_SRC}`);
    return;
  }

  // Discover subfolders and create matching world Actor folders
  const folderIdMap = {};  // subfolder name → world folder _id
  const subfolders = fs.readdirSync(COMPENDIUM_SRC, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name);

  for (const sub of subfolders) {
    const cfg = FOLDER_CONFIG[sub] || { name: sub, color: '#888888' };
    const folderId = randomId();
    folderIdMap[sub] = folderId;
    const folder = {
      name: cfg.name,
      type: 'Actor',
      _id: folderId,
      description: '',
      sorting: 'a',
      sort: 0,
      color: cfg.color,
      flags: {},
      folder: null,
      _stats: makeStats(),
    };
    await foldersDb.put(`!folders!${folderId}`, folder);
  }

  // Import each .json actor file, assigning to the correct folder
  let imported = 0;
  for (const sub of subfolders) {
    const dirPath = path.join(COMPENDIUM_SRC, sub);
    const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.json'));

    for (const file of files) {
      const raw = fs.readFileSync(path.join(dirPath, file), 'utf-8');
      const actor = JSON.parse(raw);

      const origId = actor._id;
      const newId = randomId();
      actor._id = newId;
      actor.folder = folderIdMap[sub] || null;
      actor._stats = makeStats({ compendiumSource: `Compendium.wy-terminal.wyt-cog-actors.Actor.${origId}` });
      actor.ownership = { default: 0 };

      await actorsDb.put(`!actors!${newId}`, actor);
      imported++;
    }
  }

  console.log(`  ✔  Imported ${imported} actors from compendium-src into ${subfolders.length} folders: ${subfolders.map(s => FOLDER_CONFIG[s]?.name || s).join(', ')}`);
  return folderIdMap;
}

// ── 3b. Map each crew login to its character: user.character, ownership, linked token ──
const USER_ACTORS = SCENARIO
  ? Object.fromEntries((SCENARIO.pregens || []).map(p => [p.user, p.actor]))
  : {
    'JOHN.WILSON':    'John J. Wilson',
    'KAYLA_RYE':      'Kayla Rye',
    'LEAH_DAVIS':     'Leah Davis',
    'LYRON_CHAN':     'Lyron Cham',
    'VANESSA_MILLER': 'Vanessa Miller',
  };

async function mapUsersToActors(actorsDb, usersDb, userIdMap) {
  const actorsByName = new Map();
  for await (const [key, actor] of actorsDb.iterator()) {
    if (actor.type === 'character') actorsByName.set(actor.name, { key, actor });
  }
  const usersById = new Map();
  for await (const [key, user] of usersDb.iterator()) usersById.set(user._id, { key, user });

  for (const [userName, actorName] of Object.entries(USER_ACTORS)) {
    const userId = userIdMap.get(userName);
    const found = actorsByName.get(actorName);
    const userEntry = usersById.get(userId);
    if (!userId || !found || !userEntry) {
      console.log(`  ·  ${userName} -> "${actorName}" is linked on the first GM load (actor not in the world yet)`);
      continue;
    }

    // OWNER (3) on their own character; a linked token so the sheet and token share one actor.
    const { key, actor } = found;
    actor.ownership = { default: 0, ...(actor.ownership || {}), [userId]: 3 };
    actor.prototypeToken = { ...(actor.prototypeToken || {}), name: actor.name, actorLink: true, disposition: 1 };
    await actorsDb.put(key, actor);

    userEntry.user.character = actor._id;
    await usersDb.put(userEntry.key, userEntry.user);
    console.log(`  ✔  ${userName} -> ${actor.name} (character, OWNER, linked token)`);
  }
}

// ── 4. Set recommended GM-Terminal default settings ─────────────────────────
function generateCode() {
  return Array.from({ length: 8 }, () => Math.floor(Math.random() * 10)).join('');
}

async function setDefaultSettings(settingsDb, foldersDb, userIdMap = new Map()) {
  // Collect existing setting keys
  const existingKeys = new Set();
  for await (const [key, value] of settingsDb.iterator()) {
    existingKeys.add(value.key);
  }

  // Build per-user clearance levels and command codes for non-GM users
  const userClearanceLevels = {};
  const userCommandCodes = {};
  for (const [userName, userId] of userIdMap) {
    // Skip GM users (role 4)
    const userDef = USERS_TO_CREATE.find(u => u.name === userName);
    if (userDef?.role === 4) continue;
    userClearanceLevels[userId] = 'CREWMEMBER';
    userCommandCodes[userId] = { code: generateCode(), role: 'CREWMEMBER' };
    console.log(`  ✔  Generated command code for ${userName}: ${userCommandCodes[userId].code} (role: CREWMEMBER)`);
  }

  // The Alien content modules open their own import dialog on a GM's first
  // load and wait for a click. The wy-terminal auto-import does the import instead, so mark each
  // module's own import as done (BBW also has an "evolved upgrade" flag that opens the dialog).
  const presetModuleSettings = {};
  // Extra first-run flags some modules use to open their own import (BBW: evolved upgrade; Core Rulebook: spaceships).
  const EXTRA_FLAGS = { 'alienrpg-bbw': ['bbwevolved'], 'alienrpg-corerules': ['spaceshipimported'] };
  for (const moduleId of MODULES_TO_ENABLE.filter(m => m.startsWith('alien'))) {
    try {
      const version = JSON.parse(fs.readFileSync(
        path.join(DATA_DIR, 'Data', 'modules', moduleId, 'module.json'), 'utf-8')).version;
      presetModuleSettings[`${moduleId}.imported`] = true;
      presetModuleSettings[`${moduleId}.migrationVersion`] = version;
      for (const flag of EXTRA_FLAGS[moduleId] || []) presetModuleSettings[`${moduleId}.${flag}`] = true;
    } catch (_) { /* module not installed */ }
  }

  // Default recommended settings for development
  const defaults = {
    ...presetModuleSettings,
    // Ship / scenario defaults
    'wy-terminal.activeShip':     'montero',
    'wy-terminal.shipName':       'USCSS MONTERO',
    'wy-terminal.shipClass':      'M-CLASS STARFREIGHTER',
    'wy-terminal.shipRegistry':   'REG# 220-8170421',
    'wy-terminal.missionName':    'CHARIOTS OF THE GODS',
    'wy-terminal.muthurPlugin':   'montero',
    'wy-terminal.statusPath':     'modules/wy-terminal/status',

    // CRT effects
    'wy-terminal.scanlines':      'medium',
    'wy-terminal.crtFlicker':     'medium',

    // Comm frequency
    'wy-terminal.commFrequency':  '475.12',

    // Game clock: 2183-06-12 06:00 UTC
    'wy-terminal.gameClockEpoch': String(Date.UTC(2183, 5, 12, 6, 0, 0)),
    'wy-terminal.gameClockPaused': true,

    // AI / OpenAI settings — auto-populate from OPENAI_API_KEY env var if set
    'wy-terminal.openaiBaseUrl':  'https://api.openai.com/v1',
    'wy-terminal.openaiModel':    'gpt-4o-mini',

    // Per-user clearance levels and command codes
    'wy-terminal.userClearanceLevels': userClearanceLevels,
    'wy-terminal.userCommandCodes': userCommandCodes,

    // ── Crew folder filter (only show selected folders in CREW view) ──
    // Look up the 'Montero Crew' folder ID from the folders DB
    // (will be populated below after folder lookup)

    // ── Optimized FoundryVTT core settings (mirrors "OPTIMIZE FOUNDRYVTT SETTINGS" button) ──
    'core.tokenAutoRotate':       false,
    'core.tokenDragPreview':      false,
    'core.scrollingStatusText':   false,

    // Restrict AV and cursor permissions (FoundryVTT v13 defaults with optimize overrides)
    // Role IDs: NONE=0, PLAYER=1, TRUSTED=2, ASSISTANT=3, GAMEMASTER=4
    'core.permissions': {
      ACTOR_CREATE:       [3, 4],       // ASSISTANT + GM
      BROADCAST_AUDIO:    [3, 4],       // ASSISTANT + GM  (default [2,3], optimized)
      BROADCAST_VIDEO:    [2, 3, 4],    // TRUSTED + ASSISTANT + GM  (default [2,3], optimized)
      CARDS_CREATE:       [3, 4],       // ASSISTANT + GM
      DRAWING_CREATE:     [2, 3, 4],    // TRUSTED + ASSISTANT + GM
      FILES_BROWSE:       [2, 3, 4],    // TRUSTED + ASSISTANT + GM
      FILES_UPLOAD:       [3, 4],       // ASSISTANT + GM
      ITEM_CREATE:        [3, 4],       // ASSISTANT + GM
      JOURNAL_CREATE:     [2, 3, 4],    // TRUSTED + ASSISTANT + GM
      MACRO_SCRIPT:       [1, 2, 3, 4], // PLAYER + TRUSTED + ASSISTANT + GM
      MESSAGE_WHISPER:    [1, 2, 3, 4], // PLAYER + TRUSTED + ASSISTANT + GM
      NOTE_CREATE:        [2, 3, 4],    // TRUSTED + ASSISTANT + GM
      PING_CANVAS:        [1, 2, 3],    // PLAYER + TRUSTED + ASSISTANT (disableGM)
      PLAYLIST_CREATE:    [3, 4],       // ASSISTANT + GM
      SETTINGS_MODIFY:    [3, 4],       // ASSISTANT + GM
      SHOW_CURSOR:        [],           // NOBODY  (default [1,2,3], optimized)
      SHOW_RULER:         [1, 2, 3],    // PLAYER + TRUSTED + ASSISTANT (disableGM)
      TEMPLATE_CREATE:    [1, 2, 3, 4], // PLAYER + TRUSTED + ASSISTANT + GM
      TOKEN_CREATE:       [3, 4],       // ASSISTANT + GM
      TOKEN_DELETE:       [3, 4],       // ASSISTANT + GM
      TOKEN_CONFIGURE:    [2, 3, 4],    // TRUSTED + ASSISTANT + GM
      WALL_DOORS:         [1, 2, 3, 4], // PLAYER + TRUSTED + ASSISTANT + GM
    },
  };

  // If OPENAI_API_KEY env var exists, inject it as a setting
  if (process.env.OPENAI_API_KEY) {
    defaults['wy-terminal.openaiApiKey'] = process.env.OPENAI_API_KEY;
    console.log('  ✔  OPENAI_API_KEY detected — auto-populating API key setting');
  }

  // Look up the 'Montero Crew' folder ID to set as default crew filter
  if (foldersDb) {
    for await (const [, value] of foldersDb.iterator()) {
      if (value.type === 'Actor' && value.name === 'Montero Crew') {
        defaults['wy-terminal.crewFolders'] = [value._id];
        console.log(`  ✔  Default crew folder set to Montero Crew (${value._id})`);
        break;
      }
    }
  }

  // Scenario settings (keys without the 'wy-terminal.' prefix) override the defaults above.
  for (const [k, v] of Object.entries((SCENARIO && SCENARIO.settings) || {})) defaults[`wy-terminal.${k}`] = v;

  // Per-user settings that should ALWAYS be updated (user IDs may change between runs)
  const FORCE_UPDATE_KEYS = new Set([
    'wy-terminal.userClearanceLevels',
    'wy-terminal.userCommandCodes',
  ]);

  let setCount = 0;
  for (const [settingKey, settingValue] of Object.entries(defaults)) {
    const forceUpdate = FORCE_UPDATE_KEYS.has(settingKey);

    // If key exists and is NOT force-update, skip
    if (existingKeys.has(settingKey) && !forceUpdate) continue;

    // For force-update keys that exist, find and replace in DB
    if (existingKeys.has(settingKey) && forceUpdate) {
      for await (const [dbKey, dbVal] of settingsDb.iterator()) {
        if (dbVal.key === settingKey) {
          dbVal.value = settingValue;
          await settingsDb.put(dbKey, dbVal);
          console.log(`  ✔  Force-updated ${settingKey}`);
          setCount++;
          break;
        }
      }
      continue;
    }

    const id = randomId();
    const doc = {
      key: settingKey,
      value: JSON.stringify(settingValue).replace(/^"|"$/g, '') === settingValue
        ? settingValue
        : JSON.stringify(settingValue),
      _id: id,
      user: null,
      _stats: makeStats(),
    };
    // Settings values in LevelDB are stored as strings in the "value" field
    doc.value = settingValue;
    await settingsDb.put(`!settings!${id}`, doc);
    setCount++;
  }

  console.log(`  ✔  Set ${setCount} default settings (${Object.keys(defaults).length - setCount} already configured)`);
}

// ── Main ────────────────────────────────────────────────────────────────────
async function main() {
  if (!fs.existsSync(WORLD_DATA)) {
    console.log('  ⚠  World data directory not found — skipping configuration');
    return;
  }

  console.log(`── Configuring ${WORLD_ID} world ──`);

  const settingsDb = new ClassicLevel(path.join(WORLD_DATA, 'settings'), { valueEncoding: 'json' });
  const usersDb = new ClassicLevel(path.join(WORLD_DATA, 'users'), { valueEncoding: 'json' });
  const actorsDb = new ClassicLevel(path.join(WORLD_DATA, 'actors'), { valueEncoding: 'json' });
  const foldersDb = new ClassicLevel(path.join(WORLD_DATA, 'folders'), { valueEncoding: 'json' });

  try {
    await enableModule(settingsDb);
    const userIdMap = await createUsers(usersDb);
    await importCompendiumActors(actorsDb, foldersDb);
    await mapUsersToActors(actorsDb, usersDb, userIdMap);
    await setDefaultSettings(settingsDb, foldersDb, userIdMap);
  } finally {
    await settingsDb.close();
    await usersDb.close();
    await actorsDb.close();
    await foldersDb.close();
  }

  console.log('── World configuration complete ──');
}

main().catch(e => {
  console.error('  ✖  Configuration failed:', e.message);
  process.exit(1);
});
