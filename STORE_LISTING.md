# Chrome Web Store listing draft

## Name

Inline Highlight

## Short description

Highlight what you have read and learned on any page. Highlights come back when you revisit the page.

(Taken from `description` in `manifest.json`.)

## Detailed description

Highlight the parts of a page you want to keep, add a note, and find them again when you come back.

Select some text and a small toolbar appears. Pick a color and the passage is saved. The next time you open the page, your highlights are where you left them, including on sites that load content without a full page refresh.

Features:

- Four colors with a meaning: Read, Understood, Review again, and Important. Rename them to match how you study.
- Notes: write down what you learned from a passage. Highlights with a note get a dotted underline.
- Click a highlight to change its color, edit the note, copy the text, or delete it.
- Toolbar popup: see every highlight on the current page in reading order and jump to any of them.
- All highlights: every page in one place, with search, color filters, and sorting.
- Auto-highlight: selected text is highlighted right away with your default color.
- Highlight from the right-click menu or with Alt+Shift+H.
- Export your highlights to a JSON file and import them on another computer.

Your highlights stay on your device. There is no account, and the extension sends nothing to a server.

Highlighting does not work on Chrome's own pages, the Chrome Web Store, Chrome's PDF viewer, or text inside embedded frames. Requires Chrome 128 or later on a computer.

## Single purpose

Highlight text on web pages, with optional notes, and show those highlights again when the user returns to the page.

## Permission justification

- Host access (`<all_urls>`): users highlight text on whatever page they are reading, and saved highlights must reappear automatically when they return to it. The content script shows the toolbar on a text selection and restores highlights saved for that page.
- `storage`: saves highlights, notes, and settings on the device.
- `unlimitedStorage`: highlights and notes accumulate over time and are stored only locally, so they must not be lost to the default storage quota.
- `contextMenus`: adds a menu to highlight the selected text in a chosen color.
- `scripting`: injects the extension's own packaged content script and stylesheet into tabs that were already open when the extension was installed or updated.

## Remote code

No, I am not using remote code.

## Data usage disclosure

Data stays on the device, but the extension stores page addresses and highlighted text, so declare it:

- Tick **Web history** (address and title of pages with highlights) and **Website content** (highlighted text and its surrounding context).
- Leave the other data types unticked.
- Tick all three certifications: data is not sold, not used for unrelated purposes, and not used for creditworthiness or lending.

## Privacy policy URL

https://github.com/fayelabs/inline-highlight-chrome-extention/blob/main/PRIVACY.md

## Store assets

- Package: `dist/inline-highlight-<version>.zip` from `npm run zip`.
- Icon (128×128): `icons/icon128.png`.
- Screenshots (1280×800): `store/screenshot-1-highlight.png`, `store/screenshot-2-note.png`, `store/screenshot-3-popup.png`, `store/screenshot-4-all-highlights.png`.
- Small promo tile (440×280): `store/promo-small-440x280.png`.

## Dashboard fields

- Category: Tools.
- Language: English.
- Homepage URL: https://github.com/fayelabs/inline-highlight-chrome-extention
- Support URL: https://github.com/fayelabs/inline-highlight-chrome-extention/issues
