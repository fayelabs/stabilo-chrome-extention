importScripts('shared.js');

const S = globalThis.Stabilo;

async function buildMenus() {
  const settings = await S.loadSettings();
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: 'stabilo', title: 'Stabilo', contexts: ['selection'] });
  for (const c of S.COLORS) {
    chrome.contextMenus.create({
      id: 'color:' + c.id,
      parentId: 'stabilo',
      title: S.labelOf(settings, c.id),
      contexts: ['selection'],
    });
  }
}

chrome.runtime.onInstalled.addListener(buildMenus);
chrome.runtime.onStartup.addListener(buildMenus);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) buildMenus();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || !String(info.menuItemId).startsWith('color:')) return;
  S.sendToTab(tab.id, { type: 'mark', color: String(info.menuItemId).slice(6) });
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'mark-selection') return;
  const target = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (target) S.sendToTab(target.id, { type: 'mark' });
});
