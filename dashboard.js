const S = globalThis.InlineHighlight;
const $ = (id) => document.getElementById(id);

let settings;
let pages = []; // [{ key, url, title, createdAt, updatedAt, items }]
const state = { q: '', color: null, sort: 'recent' };
let editing = null; // highlight id whose note is being edited

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const plural = (n, word) => (n === 1 ? word : word + 's');
const fmtDate = (t) => (t ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Link that makes Chrome scroll to and flash the quote (text fragment). */
function fragmentUrl(url, exact) {
  const text = clean(exact);
  if (!url || !text || !/^https?:/.test(url)) return url;
  const enc = (s) => encodeURIComponent(s).replace(/-/g, '%2D');
  const words = text.split(' ');
  const frag = words.length > 12 ? `${enc(words.slice(0, 5).join(' '))},${enc(words.slice(-5).join(' '))}` : enc(text);
  return url + (url.includes('#') ? ':~:text=' : '#:~:text=') + frag;
}

/** Text with the search term wrapped in <mark>. */
function withMatches(text, q) {
  if (!q) return [text];
  const out = [];
  const lower = text.toLowerCase();
  let i = 0;
  for (let j = lower.indexOf(q); j !== -1; j = lower.indexOf(q, i)) {
    out.push(text.slice(i, j), el('mark', {}, text.slice(j, j + q.length)));
    i = j + q.length;
  }
  out.push(text.slice(i));
  return out;
}

async function load() {
  const all = await chrome.storage.local.get(null);
  settings = await S.loadSettings();
  pages = Object.entries(all)
    .filter(([k, v]) => k.startsWith(S.PAGE_PREFIX) && v && Array.isArray(v.items))
    .map(([key, v]) => ({ key, ...v }));
}

function matches(page, it) {
  if (state.color && it.color !== state.color) return false;
  if (!state.q) return true;
  const hay = [it.exact, it.note, it.heading, page.title, page.url].join('\n').toLowerCase();
  return hay.includes(state.q);
}

/** Re-render after a storage change, but not while a note is being edited. */
function render() {
  if (!editing) draw();
}

function draw() {
  renderStats();
  renderFilters();
  renderLabels();

  const visible = pages
    .map((p) => ({ ...p, shown: p.items.filter((it) => matches(p, it)) }))
    .filter((p) => p.shown.length);
  const sorters = {
    recent: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
    oldest: (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
    count: (a, b) => b.shown.length - a.shown.length,
  };
  visible.sort(sorters[state.sort]);

  $('pages').replaceChildren(...visible.map(renderPage));
  const total = pages.reduce((n, p) => n + p.items.length, 0);
  $('empty').hidden = visible.length > 0;
  $('empty').textContent = total
    ? 'No highlights match this search.'
    : 'No highlights yet. Open any page, select some text, and pick a color.';
}

/** Change a view option; closes an open note editor without saving. */
function setView(patch) {
  Object.assign(state, patch);
  editing = null;
  draw();
}

function renderStats() {
  const all = pages.flatMap((p) => p.items);
  const notes = all.filter((i) => i.note).length;
  $('stats').replaceChildren(
    el('span', { class: 'chip' }, el('b', {}, String(all.length)), plural(all.length, 'highlight')),
    el('span', { class: 'chip' }, el('b', {}, String(pages.length)), plural(pages.length, 'page')),
    el('span', { class: 'chip' }, el('b', {}, String(notes)), plural(notes, 'note')),
    ...S.COLORS.map((c) =>
      el(
        'span',
        { class: 'chip' },
        el('span', { class: 'dot', style: `background:${c.swatch}` }),
        S.labelOf(settings, c.id),
        el('b', {}, String(all.filter((i) => i.color === c.id).length)),
      ),
    ),
  );
}

function renderFilters() {
  const btn = (id, label, swatch) =>
    el(
      'button',
      { class: state.color === id ? 'on' : '', onclick: () => setView({ color: id }) },
      swatch ? el('span', { class: 'dot', style: `background:${swatch}` }) : null,
      label,
    );
  $('filters').replaceChildren(btn(null, 'All'), ...S.COLORS.map((c) => btn(c.id, S.labelOf(settings, c.id), c.swatch)));
}

function renderPage(page) {
  return el(
    'section',
    { class: 'page' },
    el(
      'div',
      { class: 'page-head' },
      el(
        'div',
        {},
        el('a', { href: page.url, target: '_blank', rel: 'noopener' }, ...withMatches(page.title || page.url, state.q)),
        el('div', { class: 'url' }, page.url),
      ),
      el(
        'div',
        { class: 'meta' },
        `${page.items.length} ${plural(page.items.length, 'highlight')} · ${fmtDate(page.updatedAt)}`,
        el('button', { class: 'ghost danger', title: 'Delete all highlights on this page', onclick: () => removePage(page) }, 'Delete'),
      ),
    ),
    ...page.shown.map((it) => renderItem(page, it)),
  );
}

function renderItem(page, it) {
  const body = el(
    'div',
    { class: 'body' },
    el('div', { class: 'quote' }, ...withMatches(clean(it.exact), state.q)),
    it.note && editing !== it.id ? el('div', { class: 'note-text' }, ...withMatches(it.note, state.q)) : null,
    el(
      'div',
      { class: 'sub' },
      el('span', { class: 'dot', style: `background:${S.swatchOf(it.color)}` }),
      S.labelOf(settings, it.color),
      it.heading ? el('span', {}, '· ' + it.heading) : null,
      el('span', {}, '· ' + fmtDate(it.createdAt)),
      el('a', { href: fragmentUrl(page.url, it.exact), target: '_blank', rel: 'noopener' }, 'Open'),
    ),
  );

  if (editing === it.id) {
    const ta = el('textarea', { placeholder: 'What did you learn from this part?' });
    ta.value = it.note || '';
    const done = async (save) => {
      editing = null;
      if (save) await updateItem(page, it.id, { note: ta.value.trim() });
      draw();
    };
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done(false);
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) done(true);
    });
    body.append(
      ta,
      el('div', { class: 'sub' }, el('button', { onclick: () => done(false) }, 'Cancel'), el('button', { class: 'primary', onclick: () => done(true) }, 'Save')),
    );
    setTimeout(() => ta.focus());
  }

  const tools = el(
    'div',
    { class: 'tools' },
    el(
      'span',
      { class: 'colors' },
      ...S.COLORS.map((c) =>
        el('button', {
          class: 'swatch' + (c.id === it.color ? ' on' : ''),
          style: `--c:${c.swatch}`,
          title: S.labelOf(settings, c.id),
          onclick: () => updateItem(page, it.id, { color: c.id }),
        }),
      ),
    ),
    el('button', { class: 'ghost', onclick: () => ((editing = it.id), draw()) }, it.note ? 'Edit note' : 'Add note'),
    el('button', { class: 'ghost danger', onclick: () => removeItem(page, it.id) }, 'Delete'),
  );

  return el('article', { class: 'hl' }, el('span', { class: 'bar', style: `--c:${S.swatchOf(it.color)}` }), body, tools);
}

function renderLabels() {
  if ($('labels').contains(document.activeElement)) return;
  $('labels').replaceChildren(
    ...S.COLORS.map((c) => {
      const input = el('input', { type: 'text', placeholder: c.label });
      input.value = (settings.labels && settings.labels[c.id]) || '';
      input.addEventListener('change', async () => {
        const labels = { ...settings.labels, [c.id]: input.value.trim() };
        if (!labels[c.id]) delete labels[c.id];
        settings = await S.saveSettings({ labels });
      });
      return el('div', { class: 'label-row' }, el('span', { class: 'swatch', style: `--c:${c.swatch}` }), input);
    }),
  );
}

async function writePage(key, record) {
  if (record.items.length) await chrome.storage.local.set({ [key]: { ...record, updatedAt: Date.now() } });
  else await chrome.storage.local.remove(key);
}

async function updateItem(page, id, patch) {
  const record = (await chrome.storage.local.get(page.key))[page.key];
  if (!record) return;
  record.items = record.items.map((i) => (i.id === id ? { ...i, ...patch, updatedAt: Date.now() } : i));
  await writePage(page.key, record);
}

async function removeItem(page, id) {
  const record = (await chrome.storage.local.get(page.key))[page.key];
  if (!record) return;
  record.items = record.items.filter((i) => i.id !== id);
  await writePage(page.key, record);
}

async function removePage(page) {
  if (!confirm(`Delete ${page.items.length} ${plural(page.items.length, 'highlight')} on "${page.title || page.url}"?`)) return;
  await chrome.storage.local.remove(page.key);
}

$('export').addEventListener('click', async () => {
  const all = await chrome.storage.local.get(null);
  const data = { app: 'inline-highlight', version: 1, exportedAt: new Date().toISOString(), settings: all.settings || null, pages: {} };
  for (const [k, v] of Object.entries(all)) if (k.startsWith(S.PAGE_PREFIX)) data.pages[k] = v;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `inline-highlight-${new Date().toISOString().slice(0, 10)}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('import').addEventListener('click', () => $('importFile').click());

$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
    if (!data || !['inline-highlight', 'stabilo'].includes(data.app) || typeof data.pages !== 'object') throw new Error();
  } catch {
    alert("This file isn't an Inline Highlight export.");
    return;
  }
  const current = await chrome.storage.local.get(Object.keys(data.pages));
  const next = {};
  let added = 0;
  for (const [key, incoming] of Object.entries(data.pages)) {
    if (!key.startsWith(S.PAGE_PREFIX) || !incoming || !Array.isArray(incoming.items)) continue;
    const existing = current[key];
    const byId = new Map(((existing && existing.items) || []).map((i) => [i.id, i]));
    for (const it of incoming.items) {
      const have = byId.get(it.id);
      if (!have) added++;
      if (!have || (it.updatedAt || it.createdAt || 0) > (have.updatedAt || have.createdAt || 0)) byId.set(it.id, it);
    }
    next[key] = { ...(existing || incoming), items: [...byId.values()], updatedAt: Date.now() };
  }
  await chrome.storage.local.set(next);
  alert(`Import done: ${added} new ${plural(added, 'highlight')} across ${Object.keys(next).length} ${plural(Object.keys(next).length, 'page')}.`);
});

$('q').addEventListener('input', (e) => setView({ q: e.target.value.trim().toLowerCase() }));
$('sort').addEventListener('change', (e) => setView({ sort: e.target.value }));

chrome.storage.onChanged.addListener(async (_changes, area) => {
  if (area !== 'local') return;
  await load();
  render();
});

load().then(draw);
