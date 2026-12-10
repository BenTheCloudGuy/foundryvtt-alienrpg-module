/**
 * TabletVTT: full-screen touch interface for the GM with the scene canvas switched off
 * (core.noCanvas is set at init by wy-terminal for the `tablet` mode).
 *
 * Tabs: Journals, PCs, NPCs, Monsters. A search box filters the list; tapping an entry opens its card.
 * Journals are read inline; actors show a card with their portrait, type and folder, and a button to
 * open the full sheet. Everything is read through the Foundry API (game.journal, game.actors).
 */

const STYLE_ID = 'wy-tablet-style';
const TABS = [
  { id: 'journals', label: 'JOURNALS' },
  { id: 'pcs', label: 'PCs' },
  { id: 'npcs', label: 'NPCs' },
  { id: 'monsters', label: 'MONSTERS' },
];

const state = { tab: 'journals', query: '', selected: null };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Actor lists by tab. A PC is an actor that is some login's character. */
function listFor(tab) {
  const q = state.query.trim().toLowerCase();
  const match = (name) => !q || String(name).toLowerCase().includes(q);
  if (tab === 'journals') {
    return game.journal.contents.filter((j) => match(j.name)).sort((a, b) => a.name.localeCompare(b.name))
      .map((j) => ({ id: j.id, kind: 'journal', name: j.name, sub: `${j.pages.size} page(s)`, img: null }));
  }
  const pcIds = new Set(game.users.map((u) => u.character?.id).filter(Boolean));
  const pick = {
    pcs: (a) => pcIds.has(a.id),
    npcs: (a) => !pcIds.has(a.id) && ['character', 'synthetic'].includes(a.type),
    monsters: (a) => a.type === 'creature',
  }[tab];
  return game.actors.contents.filter((a) => pick(a) && match(a.name)).sort((a, b) => a.name.localeCompare(b.name))
    .map((a) => ({ id: a.id, kind: 'actor', name: a.name, sub: a.folder?.name || a.type, img: a.img }));
}

async function enrich(html) {
  const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  try { return await TE.enrichHTML(html || '', { secrets: true, async: true }); } catch (_) { return html || ''; }
}

async function cardHtml(entry) {
  if (!entry) return '<p class="wyt-empty">Select an entry.</p>';
  if (entry.kind === 'journal') {
    const j = game.journal.get(entry.id);
    if (!j) return '<p class="wyt-empty">Not found.</p>';
    const parts = [];
    for (const page of j.pages.contents.sort((a, b) => a.sort - b.sort)) {
      if (page.type === 'image' && page.src) parts.push(`<h3>${esc(page.name)}</h3><img src="${esc(page.src)}">`);
      else if (page.type === 'text') parts.push(`<h3>${esc(page.name)}</h3>${await enrich(page.text?.content)}`);
    }
    return `<h2>${esc(j.name)}</h2>${parts.join('') || '<p class="wyt-empty">No readable pages.</p>'}`;
  }
  const a = game.actors.get(entry.id);
  if (!a) return '<p class="wyt-empty">Not found.</p>';
  const owners = game.users.filter((u) => u.character?.id === a.id).map((u) => u.name);
  return `<div class="wyt-actor"><img src="${esc(a.img)}"><div>
      <h2>${esc(a.name)}</h2>
      <p>${esc(a.type)}${a.folder ? ' · ' + esc(a.folder.name) : ''}</p>
      ${owners.length ? `<p>Login: ${esc(owners.join(', '))}</p>` : ''}
      <button class="wyt-btn" data-action="sheet" data-id="${a.id}">OPEN SHEET</button>
    </div></div>
    <div class="wyt-notes">${await enrich(a.system?.notes?.value ?? a.system?.biography ?? '')}</div>`;
}

async function render(root) {
  const list = listFor(state.tab);
  const selected = list.find((e) => e.id === state.selected) || null;
  root.querySelector('.wyt-tabs').innerHTML = TABS.map((t) =>
    `<button class="wyt-tab${t.id === state.tab ? ' active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('');
  root.querySelector('.wyt-list').innerHTML = list.map((e) =>
    `<button class="wyt-row${e.id === state.selected ? ' active' : ''}" data-id="${e.id}">
       ${e.img ? `<img src="${esc(e.img)}">` : ''}<span><b>${esc(e.name)}</b><small>${esc(e.sub)}</small></span></button>`).join('')
    || '<p class="wyt-empty">Nothing here.</p>';
  root.querySelector('.wyt-card').innerHTML = await cardHtml(selected);
}

const CSS = `
  body.wy-tablet-mode { background:#0a0a0a !important; overflow:hidden !important; }
  body.wy-tablet-mode #sidebar, body.wy-tablet-mode #hotbar, body.wy-tablet-mode #navigation,
  body.wy-tablet-mode #scene-navigation, body.wy-tablet-mode #scene-controls, body.wy-tablet-mode #controls,
  body.wy-tablet-mode #players, body.wy-tablet-mode #logo, body.wy-tablet-mode #pause,
  body.wy-tablet-mode #camera-views, body.wy-tablet-mode #ui-left, body.wy-tablet-mode #ui-top,
  body.wy-tablet-mode #ui-bottom, body.wy-tablet-mode #board { display:none !important; }
  #wy-tablet { position:fixed; inset:0; z-index:9999; display:grid; grid-template-rows:64px 1fr; background:#0a0a0a;
    color:#33ff66; font:16px/1.4 "Courier New",monospace; }
  #wy-tablet header { display:flex; gap:8px; align-items:center; padding:8px 12px; border-bottom:1px solid #1d6b34; }
  #wy-tablet .wyt-tabs { display:flex; gap:8px; }
  #wy-tablet .wyt-tab, #wy-tablet .wyt-btn, #wy-tablet .wyt-row { min-height:48px; min-width:48px; background:#06210f;
    color:#33ff66; border:1px solid #1d6b34; border-radius:4px; font:inherit; padding:8px 16px; cursor:pointer; }
  #wy-tablet .wyt-tab.active, #wy-tablet .wyt-row.active { background:#145c2a; color:#fff; }
  #wy-tablet input { flex:1; min-height:48px; background:#06210f; color:#33ff66; border:1px solid #1d6b34; padding:0 12px; font:inherit; }
  #wy-tablet main { display:grid; grid-template-columns:360px 1fr; min-height:0; }
  #wy-tablet .wyt-list { overflow:auto; border-right:1px solid #1d6b34; display:flex; flex-direction:column; gap:6px; padding:8px; }
  #wy-tablet .wyt-row { display:flex; gap:10px; align-items:center; text-align:left; }
  #wy-tablet .wyt-row img { width:44px; height:44px; object-fit:cover; border-radius:4px; }
  #wy-tablet .wyt-row small { display:block; opacity:.7; }
  #wy-tablet .wyt-card { overflow:auto; padding:16px 24px; }
  #wy-tablet .wyt-card img { max-width:100%; }
  #wy-tablet .wyt-actor { display:flex; gap:20px; align-items:flex-start; }
  #wy-tablet .wyt-actor img { width:220px; max-width:40%; border:1px solid #1d6b34; }
  #wy-tablet .wyt-empty { opacity:.6; }
  #wy-tablet a { color:#7dffa0; }
`;

export function openTabletMode() {
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  document.body.classList.add('wy-tablet-mode');

  const root = document.createElement('div');
  root.id = 'wy-tablet';
  root.innerHTML = `<header><div class="wyt-tabs"></div><input type="search" placeholder="Search" aria-label="Search"></header>
    <main><div class="wyt-list"></div><div class="wyt-card"></div></main>`;
  document.body.appendChild(root);

  const refresh = foundry.utils.debounce(() => render(root), 150);
  root.addEventListener('click', async (ev) => {
    const tab = ev.target.closest('[data-tab]');
    const row = ev.target.closest('.wyt-row');
    const sheet = ev.target.closest('[data-action="sheet"]');
    if (tab) { state.tab = tab.dataset.tab; state.selected = null; }
    else if (row) state.selected = row.dataset.id;
    else if (sheet) { game.actors.get(sheet.dataset.id)?.sheet?.render({ force: true }); return; }
    else return;
    render(root);
  });
  root.querySelector('input').addEventListener('input', (ev) => { state.query = ev.target.value; refresh(); });
  for (const hook of ['createActor', 'updateActor', 'deleteActor', 'createJournalEntry', 'updateJournalEntry',
    'deleteJournalEntry', 'updateUser']) Hooks.on(hook, refresh);
  render(root);
}
