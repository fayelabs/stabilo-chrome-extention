# Inline Highlight

A Chrome extension for highlighting what you have read and learned. Highlights are saved per page and come back when you revisit it, even on single-page apps that re-render or switch content without changing the URL (e.g. MDPad).

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.
3. For local `file://` pages: **Details → Allow access to file URLs**.

## Use

- **Select text** → a toolbar appears → pick a color:
  🟡 Read · 🟢 Understood · 🔵 Review again · 🩷 Important (rename them in the dashboard under *Color names*).
- The pencil button highlights and opens a **note** (⌘/Ctrl+Enter saves). Highlights with a note get a dotted underline.
- **Click a highlight** to change its color, edit the note, copy the text, or delete it.
- Shortcuts: `Alt+Shift+H` highlights the selection with the default color; right-click → **Inline Highlight** for a specific color.
- **Auto-highlight** (popup): any text you select is highlighted right away with the default color.
- **Popup**: highlights on the current page in reading order; click one to jump to it.
- **All highlights** (dashboard): every page in one place, with search, color filter, sorting, and JSON export/import (import merges by highlight id).

## How it works

- Highlights are drawn with the [CSS Custom Highlight API](https://developer.mozilla.org/docs/Web/API/CSS_Custom_Highlight_API), so the page DOM is never modified. That keeps React/Vue pages from breaking.
- Each highlight is stored as a text anchor: the exact quote, 40 characters of context on each side, and its offset in the page text (`shared.js` → `describe` / `locate`). When the page text changes (reload, re-render, SPA navigation) the anchors are located again. A quote shorter than 20 characters is only placed where at least 8 characters of its context still match, so short phrases don't jump to another passage.
- Storage: `chrome.storage.local`, one key per page (`p:<url>`, hash dropped unless it is a `#/` or `#!` route) plus `settings`. Nothing leaves the browser.

Not supported: `chrome://` pages, the Chrome Web Store, Chrome's PDF viewer, and text inside iframes.

## Develop

```bash
npm test          # anchoring unit tests (node --test)
npm run icons     # regenerate icons/*.png (pure Node)
npm run zip       # dist/inline-highlight-<version>.zip
```

After editing, click the reload icon on the extension card in `chrome://extensions`, then reload the page.
