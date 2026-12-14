const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../shared.js');

const page =
  'Dibuat 2026-12-08. Sumber: GitHub API. Ini survey, bukan audit keamanan penuh. ' +
  'Total: 182 repo (176 private, 6 public, 2 archived). Ringkasan temuan. Total: 9 repo baru.';

function anchorFor(text, quote, nth = 0) {
  let i = -1;
  for (let k = 0; k <= nth; k++) i = text.indexOf(quote, i + 1);
  return S.describe(text, i, i + quote.length);
}

test('pageKey drops plain hashes but keeps hash routes', () => {
  assert.equal(S.pageKey('https://a.dev/x?q=1#intro'), 'p:https://a.dev/x?q=1');
  assert.equal(S.pageKey('https://a.dev/#/notes/1'), 'p:https://a.dev/#/notes/1');
  assert.equal(S.pageKey('https://a.dev/#!/notes'), 'p:https://a.dev/#!/notes');
  assert.equal(S.pageKey('file:///Users/me/notes.html'), 'p:file:///Users/me/notes.html');
});

test('describe captures quote and context', () => {
  const a = anchorFor(page, '182 repo');
  assert.equal(a.exact, '182 repo');
  assert.ok(page.slice(0, a.start).endsWith(a.prefix));
  assert.ok(page.slice(a.end).startsWith(a.suffix));
  assert.equal(a.prefix.length, 40);
});

test('locate finds the quote at its saved offset', () => {
  const a = anchorFor(page, 'bukan audit keamanan penuh');
  assert.deepEqual(S.locate(page, a), { start: a.start, end: a.end });
});

test('locate follows text that moved', () => {
  const a = anchorFor(page, 'bukan audit keamanan penuh');
  const moved = 'Catatan baru di atas.\n\n' + page;
  const hit = S.locate(moved, a);
  assert.equal(moved.slice(hit.start, hit.end), a.exact);
  assert.equal(hit.start, a.start + 23);
});

test('locate picks the right duplicate by context', () => {
  const second = anchorFor(page, 'Total:', 1);
  const moved = 'x'.repeat(50) + page;
  const hit = S.locate(moved, second);
  assert.equal(hit.start, second.start + 50);
  const first = anchorFor(page, 'Total:', 0);
  assert.equal(S.locate(moved, first).start, first.start + 50);
});

test('locate rejects a short quote whose context is gone', () => {
  const a = anchorFor(page, 'Total:');
  assert.equal(S.locate('Something else entirely. Total: 3 files.', a), null);
});

test('locate accepts a long quote even if its context changed', () => {
  const a = anchorFor(page, 'Ini survey, bukan audit keamanan penuh');
  const hit = S.locate('Lain. Ini survey, bukan audit keamanan penuh! Lain.', a);
  assert.deepEqual(hit, { start: 6, end: 6 + a.exact.length });
});

test('locate returns null when the quote is missing', () => {
  assert.equal(S.locate(page, { exact: 'tidak ada', prefix: '', suffix: '', start: 0 }), null);
});

test('labelOf prefers custom labels', () => {
  assert.equal(S.labelOf({ labels: {} }, 'green'), 'Understood');
  assert.equal(S.labelOf({ labels: { green: 'Paham' } }, 'green'), 'Paham');
});
