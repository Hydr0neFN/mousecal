// Pure helpers for the per-browser record. Run: node --test test/store.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeStore, serializeStore, verdictPath, shortDate, installedAfter, isWindowsUA, fixViewFor } from '../store.js';

test('normalizeStore: garbage in, clean record out', () => {
  const empty = { lang: null, last: null, path: null, pendingApply: false, installed: false };
  for (const bad of [null, undefined, 5, 'x', [], {}, { last: 3 }, { last: { theta: 'a' } }, { last: { theta: NaN } }, { last: { theta: 120 } }]) {
    assert.deepEqual(normalizeStore(bad), empty, JSON.stringify(bad));
  }
  const ok = normalizeStore({ lang: 'en', last: { theta: 8.2, se: 0.5, n: 132, at: 1760000000000 }, path: 'physical', pendingApply: true, installed: true, extra: 1 });
  assert.deepEqual(ok, { lang: 'en', last: { theta: 8.2, se: 0.5, n: 132, at: 1760000000000 }, path: 'physical', pendingApply: true, installed: true });
  assert.equal(normalizeStore({ lang: 'fr' }).lang, null);
  assert.equal(normalizeStore({ path: 'hax' }).path, null);
  assert.equal(normalizeStore({ pendingApply: 'yes' }).pendingApply, false);
  assert.deepEqual(normalizeStore({ last: { theta: -1, se: 'x', n: -3 } }).last, { theta: -1, se: null, n: 0, at: null });
  assert.deepEqual(normalizeStore({ before: { theta: 3 } }), empty); // old format is ignored
});

test('serializeStore writes only the allowed fields and round-trips', () => {
  const st = { lang: 'zh', last: { theta: 1.5, se: 0.2, n: 20, at: 5 }, path: 'software', pendingApply: true, installed: false, secret: 'no' };
  const txt = serializeStore(st);
  assert.deepEqual(Object.keys(JSON.parse(txt)).sort(), ['installed', 'lang', 'last', 'path', 'pendingApply']);
  assert.deepEqual(normalizeStore(JSON.parse(txt)), { lang: 'zh', last: st.last, path: 'software', pendingApply: true, installed: false });
});

test('last.runs: valid 1..8 round-trips; junk values dropped; old record without runs still loads', () => {
  for (const r of [1, 3, 8]) {
    const rec = { lang: 'zh', last: { theta: 2.1, se: 0.4, n: 60, runs: r, at: 1760000000000 }, path: 'software', pendingApply: false, installed: false };
    assert.deepEqual(normalizeStore(JSON.parse(serializeStore(rec))), rec);
  }
  for (const bad of [0, 9, 2.5, '3', -1, null, NaN, Infinity]) {
    const out = normalizeStore({ last: { theta: 2.1, se: 0.4, n: 60, runs: bad, at: 5 } });
    assert.equal('runs' in out.last, false, `bad runs ${String(bad)} should be dropped`);
  }
  const old = normalizeStore({ lang: 'en', last: { theta: -3.5, se: 0.8, n: 45, at: 1750000000000 }, path: null, pendingApply: false, installed: false });
  assert.deepEqual(old.last, { theta: -3.5, se: 0.8, n: 45, at: 1750000000000 });
  assert.equal('runs' in old.last, false);
});

test('verdictPath: unknown path is held to the stricter software standard', () => {
  assert.equal(verdictPath(null), 'software');
  assert.equal(verdictPath(undefined), 'software');
  assert.equal(verdictPath('software'), 'software');
  assert.equal(verdictPath('physical'), 'physical');
});

test('shortDate gives month/day', () => {
  assert.equal(shortDate(new Date(2026, 9, 15, 12).getTime()), '10/15');
  assert.equal(shortDate(null), '');
  assert.equal(shortDate(NaN), '');
});

test('installedAfter: only a passing software re-measure sets it, and it never un-sets', () => {
  assert.equal(installedAfter(false, { remeasured: true, path: 'software', pass: true }), true);
  assert.equal(installedAfter(false, { remeasured: true, path: 'software', pass: false }), false);
  assert.equal(installedAfter(false, { remeasured: true, path: 'physical', pass: true }), false);
  assert.equal(installedAfter(false, { remeasured: false, path: 'software', pass: true }), false);
  assert.equal(installedAfter(true, { remeasured: true, path: 'software', pass: false }), true);
});

test('isWindowsUA detects Windows from userAgent or userAgentData.platform', () => {
  assert.equal(isWindowsUA('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), true);
  assert.equal(isWindowsUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'), false);
  assert.equal(isWindowsUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), false);
  assert.equal(isWindowsUA('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), false);
  assert.equal(isWindowsUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15'), false);
  assert.equal(isWindowsUA(''), false);
  assert.equal(isWindowsUA(undefined), false);
  assert.equal(isWindowsUA('', 'Windows'), true);
  assert.equal(isWindowsUA('', 'macOS'), false);
});

test('fixViewFor follows override, platform, and path rules', () => {
  for (const isWin of [true, false]) {
    for (const p of [null, 'software', 'physical']) {
      assert.equal(fixViewFor({ isWin, path: p, override: 'win' }), 'win');
      assert.equal(fixViewFor({ isWin, path: p, override: 'phys' }), 'phys');
    }
  }
  for (const p of [null, 'software', 'physical']) {
    assert.equal(fixViewFor({ isWin: false, path: p, override: null }), 'phys');
  }
  assert.equal(fixViewFor({ isWin: true, path: 'physical', override: null }), 'phys');
  assert.equal(fixViewFor({ isWin: true, path: 'software', override: null }), 'win');
  assert.equal(fixViewFor({ isWin: true, path: null, override: null }), 'win');
});
