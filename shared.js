/*
 * Shared by the content script, popup, dashboard, background worker and the Node tests.
 * Highlights are anchored by text (exact + prefix/suffix) plus their offset in the page text,
 * so they can be found again after a reload or after a SPA re-renders the page.
 */
(function (root) {
  const COLORS = [
    { id: 'yellow', label: 'Read', swatch: '#facc15' },
    { id: 'green', label: 'Understood', swatch: '#4ade80' },
    { id: 'blue', label: 'Review again', swatch: '#60a5fa' },
    { id: 'pink', label: 'Important', swatch: '#f472b6' },
  ];

  const DEFAULT_SETTINGS = {
    enabled: true,
    autoMark: false,
    defaultColor: 'yellow',
    labels: {},
  };

  const PAGE_PREFIX = 'p:';
  const CONTEXT = 40;
  // A quote shorter than MIN_CONTEXTLESS is only accepted where at least MIN_CONTEXT
  // characters around it still match; otherwise it is too likely a different passage.
  const MIN_CONTEXTLESS = 20;
  const MIN_CONTEXT = 8;

  /** Storage key for a page. The hash is dropped unless it is a hash route (#/ or #!). */
  function pageKey(href) {
    try {
      const u = new URL(href);
      if (!/^#[!/]/.test(u.hash)) u.hash = '';
      return PAGE_PREFIX + u.href;
    } catch {
      return PAGE_PREFIX + href;
    }
  }

  function labelOf(settings, colorId) {
    const custom = settings && settings.labels && settings.labels[colorId];
    if (custom) return custom;
    const c = COLORS.find((c) => c.id === colorId);
    return c ? c.label : colorId;
  }

  function swatchOf(colorId) {
    const c = COLORS.find((c) => c.id === colorId);
    return c ? c.swatch : COLORS[0].swatch;
  }

  /** Anchor for text[start, end). */
  function describe(text, start, end) {
    return {
      start,
      end,
      exact: text.slice(start, end),
      prefix: text.slice(Math.max(0, start - CONTEXT), start),
      suffix: text.slice(end, end + CONTEXT),
    };
  }

  function commonSuffix(a, b) {
    let n = 0;
    while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
    return n;
  }

  function commonPrefix(a, b) {
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n++;
    return n;
  }

  /**
   * Find an anchor in text. Every occurrence of the quote is scored by how much of the
   * saved prefix/suffix it matches; the saved offset breaks ties. Returns {start, end} or null.
   */
  function locate(text, anchor) {
    const { exact } = anchor;
    if (!exact) return null;
    const prefix = anchor.prefix || '';
    const suffix = anchor.suffix || '';
    let best = null;
    let bestScore = -Infinity;
    let bestContext = 0;
    let i = text.indexOf(exact);
    for (let guard = 0; i !== -1 && guard < 5000; guard++) {
      const end = i + exact.length;
      const context =
        commonSuffix(prefix, text.slice(Math.max(0, i - prefix.length), i)) +
        commonPrefix(suffix, text.slice(end, end + suffix.length));
      const distance = Math.abs(i - (anchor.start || 0)) / Math.max(1, text.length);
      const score = context - distance;
      if (score > bestScore) {
        bestScore = score;
        bestContext = context;
        best = { start: i, end };
      }
      i = text.indexOf(exact, i + 1);
    }
    if (!best) return null;
    const needed = Math.min(MIN_CONTEXT, prefix.length + suffix.length);
    if (bestContext < needed && exact.trim().length < MIN_CONTEXTLESS) return null;
    return best;
  }

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  async function loadSettings() {
    const { settings } = await chrome.storage.local.get('settings');
    return { ...DEFAULT_SETTINGS, ...(settings || {}), labels: { ...((settings && settings.labels) || {}) } };
  }

  async function saveSettings(patch) {
    const next = { ...(await loadSettings()), ...patch };
    await chrome.storage.local.set({ settings: next });
    return next;
  }

  /** Send a message to a tab's content script, injecting it first if the tab predates the install. */
  async function sendToTab(tabId, message) {
    try {
      return await chrome.tabs.sendMessage(tabId, message);
    } catch {
      try {
        await chrome.scripting.insertCSS({ target: { tabId }, files: ['content.css'] });
        await chrome.scripting.executeScript({ target: { tabId }, files: ['shared.js', 'content.js'] });
        return await chrome.tabs.sendMessage(tabId, message);
      } catch {
        return undefined;
      }
    }
  }

  const api = {
    COLORS,
    DEFAULT_SETTINGS,
    PAGE_PREFIX,
    pageKey,
    labelOf,
    swatchOf,
    describe,
    locate,
    newId,
    loadSettings,
    saveSettings,
    sendToTab,
  };
  root.InlineHighlight = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
