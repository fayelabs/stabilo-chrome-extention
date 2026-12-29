const S = globalThis.InlineHighlight;
const $ = (id) => document.getElementById(id);

let settings;
let tab;
let page; // { key, url, title, items }
let live = false; // content script answered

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

async function loadPage() {
  const answer = tab && (await S.sendToTab(tab.id, { type: 'list' }));
  live = !!answer;
  if (answer) {
    page = answer;
    return;
  }
  // No content script (chrome:// pages, Web Store, PDF): show what is stored for this URL.
  const key = S.pageKey(tab ? tab.url || '' : '');
  const stored = (await chrome.storage.local.get(key))[key];
  page = { key, url: tab && tab.url, title: tab && tab.title, items: ((stored && stored.items) || []).map((i) => ({ ...i, found: false })) };
}

function renderSettings() {
  $('enabled').checked = settings.enabled;
  $('autoMark').checked = settings.autoMark;
  $('defaultLabel').textContent = S.labelOf(settings, settings.defaultColor);
  $('defaultColor').replaceChildren(
    ...S.COLORS.map((c) =>
      el('button', {
        class: 'swatch' + (c.id === settings.defaultColor ? ' on' : ''),
        style: `--c:${c.swatch}`,
        title: S.labelOf(settings, c.id),
        onclick: async () => {
          settings = await S.saveSettings({ defaultColor: c.id });
          renderSettings();
        },
      }),
    ),
  );
}

function renderPage() {
  $('pageTitle').textContent = page.title || page.url || '';
  $('pageTitle').title = page.url || '';

  const shown = page.items.filter((i) => i.found);
  const hidden = page.items.length - shown.length;

  $('chips').replaceChildren(
    ...S.COLORS.map((c) => {
      const n = shown.filter((i) => i.color === c.id).length;
      return n ? el('span', { class: 'chip' }, el('span', { class: 'dot', style: `background:${c.swatch}` }), S.labelOf(settings, c.id), el('b', {}, String(n))) : null;
    }).filter(Boolean),
  );

  $('list').replaceChildren(
    ...shown.map((it) =>
      el(
        'li',
        { title: 'Jump to this passage', onclick: () => S.sendToTab(tab.id, { type: 'scrollTo', id: it.id }) },
        el('span', { class: 'bar', style: `--c:${S.swatchOf(it.color)}` }),
        el(
          'div',
          { class: 'body' },
          el('div', { class: 'quote' }, it.exact.replace(/\s+/g, ' ').trim()),
          it.note ? el('div', { class: 'note-text' }, it.note) : null,
        ),
        el('button', { class: 'x', title: 'Delete', onclick: (e) => (e.stopPropagation(), removeItems([it.id])) }, '×'),
      ),
    ),
  );

  $('empty').hidden = !live || shown.length > 0;
  $('unsupported').hidden = live;
  $('hidden').hidden = !hidden;
  $('hidden').textContent = `${hidden} more saved for this address, but their text isn't on screen right now.`;
  $('clear').hidden = !page.items.length;
}

async function removeItems(ids) {
  const stored = (await chrome.storage.local.get(page.key))[page.key];
  if (!stored) return;
  const items = stored.items.filter((i) => !ids.includes(i.id));
  if (items.length) await chrome.storage.local.set({ [page.key]: { ...stored, items, updatedAt: Date.now() } });
  else await chrome.storage.local.remove(page.key);
  page.items = page.items.filter((i) => !ids.includes(i.id));
  renderPage();
}

$('enabled').addEventListener('change', async (e) => {
  settings = await S.saveSettings({ enabled: e.target.checked });
});

$('autoMark').addEventListener('change', async (e) => {
  settings = await S.saveSettings({ autoMark: e.target.checked });
});

$('clear').addEventListener('click', () => {
  const n = page.items.length;
  if (confirm(`Delete ${n} highlight${n === 1 ? '' : 's'} on this page?`)) removeItems(page.items.map((i) => i.id));
});

$('dashboard').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
  window.close();
});

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  settings = await S.loadSettings();
  renderSettings();
  await loadPage();
  renderPage();
})();
