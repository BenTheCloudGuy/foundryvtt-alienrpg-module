/**
 * Module Settings Registration
 */

export function registerSettings() {
  // Import the Starter Set adventure into the world on the first GM load
  game.settings.register('wy-terminal', 'autoImportAdventures', {
    name: 'Import the Starter Set adventure automatically',
    hint: 'On the first GM load, import the Alien RPG Starter Set adventure (actors, items, scenes, journals, tables) into this world. Runs once per adventure.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
  });

  // Whether the planet-system items have been imported into the STAR SYSTEMS database (runs once)
  game.settings.register('wy-terminal', 'starDataImported', {
    scope: 'world',
    config: false,
    type: Boolean,
    default: false,
  });

  // Which adventure packs have already been imported (so they are never imported twice)
  game.settings.register('wy-terminal', 'importedAdventurePacks', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Create + configure the NAV scene on the first GM load when none exists
  game.settings.register('wy-terminal', 'navAutoSetup', {
    name: 'Create NAV scene automatically',
    hint: 'When no scene named NAV exists, create one on the next GM load, use the Starter Set "Stars of the Middle Heavens" map as its background and build the SYSTEM actors. Never changes an existing NAV scene.',
    scope: 'world',
    config: true,
    type: Boolean,
    default: true,
  });

  // Active ship profile — GM switches between ships
  game.settings.register('wy-terminal', 'activeShip', {
    name: 'Active Ship Profile',
    hint: 'Which ship the terminal is configured for. Changes ship identity, systems, and UI theme.',
    scope: 'world',
    config: false,  // Managed from in-terminal CONFIG
    type: String,
    default: 'montero',
  });

  game.settings.register('wy-terminal', 'shipName', {
    name: 'Ship Name',
    hint: 'The name of the vessel displayed in the terminal.',
    scope: 'world',
    config: true,
    type: String,
    default: 'USCSS MONTERO',
  });

  game.settings.register('wy-terminal', 'shipClass', {
    name: 'Ship Class',
    hint: 'Class designation of the vessel.',
    scope: 'world',
    config: true,
    type: String,
    default: 'M-CLASS STARFREIGHTER',
  });

  game.settings.register('wy-terminal', 'shipRegistry', {
    name: 'Ship Registry',
    hint: 'Registration number of the vessel.',
    scope: 'world',
    config: true,
    type: String,
    default: 'REG# 220-8170421',
  });

  game.settings.register('wy-terminal', 'missionName', {
    name: 'Mission Name',
    hint: 'Current mission designation.',
    scope: 'world',
    config: true,
    type: String,
    default: 'CHARIOTS OF THE GODS',
  });

  game.settings.register('wy-terminal', 'muthurUrl', {
    name: 'MU/TH/UR Server URL',
    hint: 'URL where the MuthurGPT web interface is accessible (leave blank for built-in chat).',
    scope: 'world',
    config: true,
    type: String,
    default: '',
  });

  game.settings.register('wy-terminal', 'statusPath', {
    name: 'Status File Path',
    hint: 'Path to the ship status JSON files within the Foundry data directory.',
    scope: 'world',
    config: true,
    type: String,
    default: 'modules/wy-terminal/status',
  });

  game.settings.register('wy-terminal', 'scanlines', {
    name: 'CRT Scanlines',
    hint: 'CRT scanline overlay intensity (OFF / LIGHT / MEDIUM / HEAVY).',
    scope: 'world',
    config: false,
    type: String,
    default: 'medium',
  });

  game.settings.register('wy-terminal', 'crtFlicker', {
    name: 'CRT Flicker',
    hint: 'CRT flicker animation intensity (OFF / LIGHT / MEDIUM / HEAVY).',
    scope: 'world',
    config: false,
    type: String,
    default: 'medium',
  });

  game.settings.register('wy-terminal', 'soundEnabled', {
    name: 'Terminal Sound Effects',
    hint: 'Enable terminal beep and keyboard sounds.',
    scope: 'client',
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register('wy-terminal', 'terminalWidth', {
    name: 'Terminal Width',
    hint: 'Width of the terminal window in pixels (Normal mode only — ignored in Terminal Display mode).',
    scope: 'client',
    config: true,
    type: Number,
    default: 1200,
  });

  game.settings.register('wy-terminal', 'terminalHeight', {
    name: 'Terminal Height',
    hint: 'Height of the terminal window in pixels (Normal mode only — ignored in Terminal Display mode).',
    scope: 'client',
    config: true,
    type: Number,
    default: 800,
  });

  // Internal: persisted ship status data
  game.settings.register('wy-terminal', 'shipStatusData', {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
  });

  // Internal: GM star systems overrides (added/edited/deleted entries)
  game.settings.register('wy-terminal', 'starSystemsData', {
    scope: 'world',
    config: false,
    type: Object,
    default: { added: [], modified: {}, deleted: [] },
  });

  // Internal: ship maps configuration
  game.settings.register('wy-terminal', 'maps', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: GM-defined external sensor / radar contacts
  // Each: { label, type, bearing(0-359), range(0-100), size(1-10), status, notes }
  game.settings.register('wy-terminal', 'radarContacts', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: GM crew label overrides for INTERNAL sensors — { actorId: label }
  game.settings.register('wy-terminal', 'sensorCrewLabels', {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
  });

  // Internal: GM-placed INTERNAL sensor overlay markers, keyed by scene id.
  // { [sceneId]: [ { id, type, status, x, y, label } ] }
  // type: DOOR | DAMAGE | FIRE | RADIATION | NO_O2 ; DOOR status: LOCKED | UNLOCKED
  game.settings.register('wy-terminal', 'sensorMarkers', {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
  });

  // Internal: log entries
  game.settings.register('wy-terminal', 'logEntries', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: crew roster
  game.settings.register('wy-terminal', 'crewRoster', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: ship systems
  game.settings.register('wy-terminal', 'shipSystems', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: cargo manifest
  game.settings.register('wy-terminal', 'cargoManifest', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: comm frequency (###.## format, no MHz suffix)
  game.settings.register('wy-terminal', 'commFrequency', {
    scope: 'world',
    config: false,
    type: String,
    default: '475.12',
  });

  // Internal: game clock epoch (ms since JS epoch for the in-game date/time)
  // Default: 2183-06-12 06:00 UTC
  game.settings.register('wy-terminal', 'gameClockEpoch', {
    scope: 'world',
    config: false,
    type: Number,
    default: Date.UTC(2183, 5, 12, 6, 0, 0),
  });

  // Internal: real-world anchor timestamp (Date.now() when epoch was last set)
  game.settings.register('wy-terminal', 'gameClockRealAnchor', {
    scope: 'world',
    config: false,
    type: Number,
    default: 0,
  });

  // Internal: whether the game clock is paused (GM toggle)
  // Defaults to true so the clock starts STOPPED — GM must hit START CLOCK.
  game.settings.register('wy-terminal', 'gameClockPaused', {
    scope: 'world',
    config: false,
    type: Boolean,
    default: true,
  });

  /* ════════════════════════════════════════════════════════════════
     MU/TH/UR ENGINE SETTINGS
     ════════════════════════════════════════════════════════════════ */

  game.settings.register('wy-terminal', 'openaiBaseUrl', {
    name: 'API Base URL',
    hint: 'OpenAI-compatible API base URL. OpenAI: https://api.openai.com/v1 — Local Ollama: http://localhost:11434/v1',
    scope: 'world',
    config: true,
    type: String,
    default: 'https://api.openai.com/v1',
  });

  game.settings.register('wy-terminal', 'openaiApiKey', {
    name: 'API Key',
    hint: 'API key for MU/TH/UR AI responses. Required for OpenAI. Leave blank for local Ollama (no auth needed).',
    scope: 'world',
    config: true,
    type: String,
    default: '',
  });

  game.settings.register('wy-terminal', 'openaiModel', {
    name: 'AI Model',
    hint: 'Model name to use (e.g. gpt-4o-mini, gpt-4.1-nano, llama3.1:8b, mistral:7b).',
    scope: 'world',
    config: true,
    type: String,
    default: 'gpt-4o-mini',
  });

  game.settings.register('wy-terminal', 'muthurPlugin', {
    name: 'MU/TH/UR Scenario Plugin',
    hint: 'Which scenario/ship plugin to load for MU/TH/UR prompts and configuration.',
    scope: 'world',
    config: true,
    type: String,
    default: 'cronus',
    choices: {
      montero: 'USCSS Montero',
      cronus: 'USCSS Cronus',
      cronus_life_support: 'USCSS Cronus (Life Support)',
      fort_nebraska: 'Fort Nebraska',
      dow: 'Destroyer of Worlds',
      hod: 'Heart of Darkness',
      hld: "Hope's Last Day",
      novgorod: 'Novgorod Station',
    },
  });

  // Internal: persisted MU/TH/UR engine conversation
  game.settings.register('wy-terminal', 'muthurConversation', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: navigation data (GM-managed)
  // { heading, speed, fuel, eta, position, destination, shipPos, routePoints }
  game.settings.register('wy-terminal', 'navData', {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
  });

  // Internal: active clearance level (legacy single-value, kept for migration)
  // Values: CREWMEMBER | NONE | MEDICAL | CAPTAIN | CORPORATE | MASTER_OVERRIDE
  game.settings.register('wy-terminal', 'activeClearanceLevel', {
    scope: 'world',
    config: false,
    type: String,
    default: 'CREWMEMBER',
  });

  // Internal: per-user clearance levels — { [userId]: 'CORPORATE', ... }
  // Each connected user has their own independent clearance level.
  game.settings.register('wy-terminal', 'userClearanceLevels', {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
  });

  // Internal: command codes for crew access (legacy array, kept for migration)
  // Each entry: { name: 'MILLER', role: 'CAPTAIN', code: '1234' }
  game.settings.register('wy-terminal', 'commandCodes', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: per-user command codes — { [userId]: { code: '12345678', role: 'CAPTAIN' }, ... }
  // Each user has a unique 8-digit command code with an associated clearance role.
  // Valid roles: CREWMEMBER, MEDICAL, CAPTAIN, CORPORATE, MASTER_OVERRIDE
  game.settings.register('wy-terminal', 'userCommandCodes', {
    scope: 'world',
    config: false,
    type: Object,
    default: {},
  });

  // Internal: which Actor folders to show in the CREW view.
  // Stored as an array of Folder IDs. Empty = show ALL character/synthetic actors.
  game.settings.register('wy-terminal', 'crewFolders', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: which ships are enabled for the Player-Terminal schematic selector
  // Stored as an array of profile ids, e.g. ['montero']. Empty = ALL ships visible.
  game.settings.register('wy-terminal', 'enabledShips', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

  // Internal: event timers tracked against game clock
  // Each entry: { id, label, category, gameTargetTime, createdAt, actions, status }
  game.settings.register('wy-terminal', 'eventTimers', {
    scope: 'world',
    config: false,
    type: Array,
    default: [],
  });

}
