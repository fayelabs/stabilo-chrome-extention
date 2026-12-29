/*
 * Draws highlights with the CSS Custom Highlight API, so the page DOM is never modified
 * (safe on React/Vue pages). Highlights are re-anchored whenever the page text changes.
 */
(() => {
  if (globalThis.__inlineHighlightLoaded) return;
  globalThis.__inlineHighlightLoaded = true;

  const S = globalThis.InlineHighlight;
  if (!globalThis.CSS || !CSS.highlights) return;

  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template', 'textarea', 'select', 'inline-highlight-ui']);
  const EDITABLE = 'input, textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';

  let settings = { ...S.DEFAULT_SETTINGS };
  let key = S.pageKey(location.href);
  let items = [];
  const located = new Map(); // id -> { range, start }

  // ---------- page text index ----------

  function buildIndex() {
    const nodes = [];
    const starts = [];
    const parts = [];
    let length = 0;
    if (document.body) {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          if (n.nodeType === Node.ELEMENT_NODE) {
            return SKIP_TAGS.has(n.localName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        nodes.push(n);
        starts.push(length);
        parts.push(n.data);
        length += n.data.length;
      }
    }
    return { nodes, starts, text: parts.join('') };
  }

  /** Node and local offset for a text offset. For an end offset, prefer the node it closes. */
  function findNode(index, offset, isEnd) {
    const { starts, nodes } = index;
    let lo = 0;
    let hi = starts.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (isEnd ? starts[mid] < offset : starts[mid] <= offset) {
        found = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (found < 0) return null;
    const node = nodes[found];
    const local = offset - starts[found];
    return local <= node.length ? { node, offset: local } : null;
  }

  function offsetsToRange(index, start, end) {
    const a = findNode(index, start, false);
    const b = findNode(index, end, true);
    if (!a || !b) return null;
    const range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    return range;
  }

  function rangeToOffsets(index, range) {
    let start = -1;
    let end = -1;
    for (let i = 0; i < index.nodes.length; i++) {
      const n = index.nodes[i];
      if (!range.intersectsNode(n)) {
        if (start >= 0) break;
        continue;
      }
      const s = n === range.startContainer ? range.startOffset : 0;
      const e = n === range.endContainer ? range.endOffset : n.length;
      if (s >= e) continue;
      if (start < 0) start = index.starts[i] + s;
      end = index.starts[i] + e;
    }
    return start < 0 ? null : { start, end };
  }

  /** Text of the nearest heading before the range, to show where a highlight came from. */
  function headingBefore(range) {
    let last = '';
    for (const h of document.body.querySelectorAll('h1, h2, h3')) {
      const pos = range.comparePoint(h, 0);
      if (pos > 0) break;
      last = h.textContent.trim();
    }
    return last.slice(0, 120);
  }

  // ---------- drawing ----------

  function relocate() {
    const index = buildIndex();
    located.clear();
    for (const it of items) {
      const hit = S.locate(index.text, it);
      if (!hit) continue;
      const range = offsetsToRange(index, hit.start, hit.end);
      if (range) located.set(it.id, { range, start: hit.start });
    }
    paint();
  }

  function paint() {
    const groups = Object.fromEntries(S.COLORS.map((c) => [c.id, []]));
    const noted = [];
    if (settings.enabled) {
      for (const it of items) {
        const loc = located.get(it.id);
        if (!loc || loc.range.collapsed) continue;
        (groups[it.color] || groups[S.COLORS[0].id]).push(loc.range);
        if (it.note) noted.push(loc.range);
      }
    }
    for (const c of S.COLORS) CSS.highlights.set('inline-highlight-' + c.id, new Highlight(...groups[c.id]));
    const note = new Highlight(...noted);
    note.priority = 1;
    CSS.highlights.set('inline-highlight-note', note);
  }

  function flash(range) {
    const h = new Highlight(range);
    h.priority = 2;
    CSS.highlights.set('inline-highlight-flash', h);
    setTimeout(() => CSS.highlights.delete('inline-highlight-flash'), 1400);
  }

  // ---------- storage ----------

  async function load() {
    const stored = (await chrome.storage.local.get(key))[key];
    items = (stored && stored.items) || [];
    relocate();
  }

  async function save() {
    if (!items.length) {
      await chrome.storage.local.remove(key);
      return;
    }
    const prev = (await chrome.storage.local.get(key))[key];
    await chrome.storage.local.set({
      [key]: {
        url: location.href,
        title: document.title || (prev && prev.title) || location.href,
        createdAt: (prev && prev.createdAt) || Date.now(),
        updatedAt: Date.now(),
        items,
      },
    });
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.settings) {
      settings = { ...S.DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
      if (!settings.enabled) hideBar();
      paint();
    }
    if (changes[key]) {
      const next = (changes[key].newValue && changes[key].newValue.items) || [];
      if (JSON.stringify(next) !== JSON.stringify(items)) {
        items = next;
        hideBar();
        relocate();
      }
    }
  });

  // ---------- actions ----------

  function selectedRange() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const anchor = range.commonAncestorContainer;
    const el = anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement;
    if (!el || !document.body.contains(el) || el.closest(EDITABLE) || el.isContentEditable) return null;
    return range;
  }

  function create(range, color) {
    const index = buildIndex();
    const off = rangeToOffsets(index, range);
    if (!off) return null;
    const anchor = S.describe(index.text, off.start, off.end);
    if (!anchor.exact.trim()) return null;
    const it = {
      id: S.newId(),
      color: color || settings.defaultColor,
      note: '',
      heading: headingBefore(range),
      createdAt: Date.now(),
      ...anchor,
    };
    items.push(it);
    located.set(it.id, { range: offsetsToRange(index, off.start, off.end), start: off.start });
    paint();
    save();
    return it;
  }

  function update(id, patch) {
    const it = items.find((i) => i.id === id);
    if (!it) return;
    Object.assign(it, patch, { updatedAt: Date.now() });
    paint();
    save();
  }

  function remove(id) {
    items = items.filter((i) => i.id !== id);
    located.delete(id);
    paint();
    save();
  }

  function markSelection(color) {
    const range = selectedRange();
    if (!range) return null;
    const it = create(range, color);
    getSelection().removeAllRanges();
    hideBar();
    return it;
  }

  function hitTest(x, y) {
    let hit = null;
    for (const [id, loc] of located) {
      for (const r of loc.range.getClientRects()) {
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) hit = id;
      }
    }
    return hit;
  }

  function scrollToHighlight(id) {
    const loc = located.get(id);
    if (!loc) return false;
    const el = loc.range.startContainer.parentElement;
    if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    flash(loc.range);
    return true;
  }

  function listForPopup() {
    const list = items
      .map((it) => ({ ...it, found: located.has(it.id), pos: located.has(it.id) ? located.get(it.id).start : Infinity }))
      .sort((a, b) => a.pos - b.pos || a.createdAt - b.createdAt);
    return { key, url: location.href, title: document.title, items: list };
  }

  // ---------- floating bar ----------

  const ICONS = {
    note: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  };

  const UI_CSS = `
    :host { all: initial; }
    .bar {
      position: fixed; top: 0; left: 0; display: flex; align-items: center; gap: 4px;
      padding: 5px; border-radius: 10px; background: #1f1f23; color: #f4f4f5;
      border: 1px solid rgb(255 255 255 / .1);
      box-shadow: 0 8px 24px rgb(0 0 0 / .35), 0 1px 3px rgb(0 0 0 / .3);
      font: 13px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
      animation: pop .12s ease-out;
    }
    .bar[hidden] { display: none; }
    @keyframes pop { from { opacity: 0; transform: translateY(4px) } }
    button {
      all: unset; box-sizing: border-box; cursor: pointer; display: grid; place-items: center;
      width: 28px; height: 28px; border-radius: 7px; color: #d4d4d8;
    }
    button:hover { background: rgb(255 255 255 / .08); color: #fff; }
    button:focus-visible { outline: 2px solid #60a5fa; }
    .c span { width: 16px; height: 16px; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px rgb(0 0 0 / .25); }
    .c.on span { box-shadow: 0 0 0 2px #1f1f23, 0 0 0 4px var(--c); }
    svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .sep { width: 1px; height: 18px; background: rgb(255 255 255 / .12); margin: 0 2px; }
    .del:hover { color: #f87171; }
    .note { display: flex; flex-direction: column; gap: 6px; padding: 2px; width: 280px; }
    .note .label { font-size: 12px; color: #a1a1aa; padding: 0 2px; }
    textarea {
      all: unset; box-sizing: border-box; width: 100%; min-height: 72px; max-height: 200px; padding: 8px;
      border-radius: 7px; background: #111113; color: #f4f4f5; border: 1px solid rgb(255 255 255 / .12);
      font: 13px/1.45 inherit; white-space: pre-wrap; overflow: auto;
    }
    textarea:focus { border-color: #60a5fa; }
    .row { display: flex; justify-content: flex-end; gap: 6px; }
    .row button { width: auto; height: 28px; padding: 0 12px; font-size: 12px; font-weight: 600; }
    .row .primary { background: #facc15; color: #1c1917; }
    .row .primary:hover { background: #fde047; color: #1c1917; }
    .toast { padding: 4px 8px; color: #a1a1aa; font-size: 12px; }
  `;

  let host = null;
  let bar = null;
  let barRange = null; // range the bar is attached to
  let barTarget = null; // highlight id when editing an existing highlight

  function ensureUi() {
    if (host && host.isConnected) return;
    host = document.createElement('inline-highlight-ui');
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>${UI_CSS}</style><div class="bar" hidden></div>`;
    document.documentElement.appendChild(host);
    bar = root.querySelector('.bar');
    bar.addEventListener('mousedown', (e) => {
      // keep the page selection alive while clicking the bar
      if (e.target.localName !== 'textarea') e.preventDefault();
    });
    bar.addEventListener('click', onBarClick);
    bar.addEventListener('keydown', onBarKey);
  }

  function colorButtons(active) {
    return S.COLORS.map(
      (c) =>
        `<button class="c${c.id === active ? ' on' : ''}" data-color="${c.id}" title="${escapeHtml(S.labelOf(settings, c.id))}" style="--c:${c.swatch}"><span></span></button>`,
    ).join('');
  }

  function showSelectionBar(range) {
    ensureUi();
    barRange = range.cloneRange();
    barTarget = null;
    bar.innerHTML = `${colorButtons(null)}<span class="sep"></span><button data-act="note" title="Highlight + note">${ICONS.note}</button>`;
    openBar();
  }

  function showHighlightBar(id) {
    const it = items.find((i) => i.id === id);
    const loc = located.get(id);
    if (!it || !loc) return;
    ensureUi();
    barRange = loc.range;
    barTarget = id;
    bar.innerHTML = `${colorButtons(it.color)}<span class="sep"></span>
      <button data-act="note" title="${it.note ? 'Edit note' : 'Add note'}">${ICONS.note}</button>
      <button data-act="copy" title="Copy text">${ICONS.copy}</button>
      <button data-act="delete" class="del" title="Delete highlight">${ICONS.trash}</button>`;
    openBar();
  }

  function showNoteEditor(id) {
    const it = items.find((i) => i.id === id);
    if (!it) return;
    ensureUi();
    barTarget = id;
    barRange = located.has(id) ? located.get(id).range : barRange;
    bar.innerHTML = `<div class="note">
        <div class="label">Note · ${escapeHtml(S.labelOf(settings, it.color))}</div>
        <textarea placeholder="What did you learn from this part?"></textarea>
        <div class="row"><button data-act="cancel">Cancel</button><button data-act="save" class="primary">Save</button></div>
      </div>`;
    const ta = bar.querySelector('textarea');
    ta.value = it.note || '';
    openBar();
    ta.focus();
  }

  function openBar() {
    bar.hidden = false;
    place();
  }

  function hideBar() {
    if (bar) bar.hidden = true;
    barRange = null;
    barTarget = null;
  }

  function place() {
    if (!bar || bar.hidden || !barRange) return;
    const rects = [...barRange.getClientRects()].filter((r) => r.width || r.height);
    if (!rects.length) return hideBar();
    const first = rects[0];
    const last = rects[rects.length - 1];
    const w = bar.offsetWidth;
    const h = bar.offsetHeight;
    let x = first.left + Math.min(first.width, 240) / 2 - w / 2;
    let y = first.top - h - 8;
    if (y < 8) {
      x = last.left + Math.min(last.width, 240) / 2 - w / 2;
      y = last.bottom + 8;
    }
    x = Math.max(8, Math.min(x, innerWidth - w - 8));
    y = Math.max(8, Math.min(y, innerHeight - h - 8));
    bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  function onBarClick(e) {
    const btn = e.target.closest('button');
    if (!btn) return;
    const color = btn.dataset.color;
    const act = btn.dataset.act;

    if (color) {
      if (barTarget) {
        update(barTarget, { color });
        showHighlightBar(barTarget);
      } else if (barRange) {
        create(barRange, color);
        getSelection().removeAllRanges();
        hideBar();
      }
      return;
    }

    switch (act) {
      case 'note': {
        let id = barTarget;
        if (!id && barRange) {
          const it = create(barRange, settings.defaultColor);
          getSelection().removeAllRanges();
          id = it && it.id;
        }
        if (id) showNoteEditor(id);
        break;
      }
      case 'save': {
        const ta = bar.querySelector('textarea');
        update(barTarget, { note: ta.value.trim() });
        hideBar();
        break;
      }
      case 'cancel':
        hideBar();
        break;
      case 'copy': {
        const it = items.find((i) => i.id === barTarget);
        if (it) navigator.clipboard.writeText(it.exact.replace(/\s+/g, ' ').trim()).catch(() => {});
        bar.innerHTML = '<div class="toast">Copied</div>';
        place();
        setTimeout(hideBar, 700);
        break;
      }
      case 'delete':
        remove(barTarget);
        hideBar();
        break;
    }
  }

  function onBarKey(e) {
    e.stopPropagation();
    if (e.key === 'Escape') hideBar();
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.localName === 'textarea') {
      bar.querySelector('[data-act="save"]').click();
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  // ---------- events ----------

  function fromUi(e) {
    return host && e.composedPath().includes(host);
  }

  document.addEventListener(
    'mouseup',
    (e) => {
      if (e.button !== 0 || fromUi(e) || !settings.enabled) return;
      setTimeout(() => {
        const range = selectedRange();
        if (range) {
          if (settings.autoMark) markSelection(settings.defaultColor);
          else showSelectionBar(range);
          return;
        }
        if (getSelection() && !getSelection().isCollapsed) return hideBar();
        const id = hitTest(e.clientX, e.clientY);
        if (id) showHighlightBar(id);
        else hideBar();
      }, 0);
    },
    true,
  );

  document.addEventListener(
    'keyup',
    (e) => {
      if (fromUi(e) || !settings.enabled || !e.shiftKey) return;
      const range = selectedRange();
      if (range && !settings.autoMark) showSelectionBar(range);
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && bar && !bar.hidden) hideBar();
    },
    true,
  );

  let placing = false;
  const replace = () => {
    if (placing || !bar || bar.hidden) return;
    placing = true;
    requestAnimationFrame(() => {
      placing = false;
      place();
    });
  };
  addEventListener('scroll', replace, { capture: true, passive: true });
  addEventListener('resize', replace, { passive: true });

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    switch (msg && msg.type) {
      case 'ping':
        reply(true);
        break;
      case 'list':
        reply(listForPopup());
        break;
      case 'mark':
        reply(!!markSelection(msg.color));
        break;
      case 'scrollTo':
        reply(scrollToHighlight(msg.id));
        break;
    }
  });

  // ---------- page changes (SPA navigation, re-renders) ----------

  let debounce = 0;
  let firstPending = 0;
  function scheduleRelocate() {
    const now = Date.now();
    if (!firstPending) firstPending = now;
    clearTimeout(debounce);
    // wait for the page to settle, but never longer than 2s while it keeps changing
    const wait = now - firstPending > 2000 ? 0 : 300;
    debounce = setTimeout(() => {
      firstPending = 0;
      relocate();
      if (barTarget && !located.has(barTarget)) hideBar();
    }, wait);
  }

  function checkUrl() {
    const next = S.pageKey(location.href);
    if (next === key) return false;
    key = next;
    hideBar();
    load();
    return true;
  }

  new MutationObserver(() => {
    if (checkUrl()) return;
    if (items.length) scheduleRelocate();
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  setInterval(checkUrl, 1000);

  S.loadSettings().then((s) => {
    settings = s;
    load();
  });
})();
