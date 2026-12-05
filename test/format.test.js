const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let f;
test.before(async () => { f = await import(pathToFileURL(path.join(__dirname, '../src/renderer/format.js'))); });

test('pct: one decimal, 0.0% for 0 / NaN / null / undefined', () => {
  assert.equal(f.pct(23.456), '23.5%');
  assert.equal(f.pct(0), '0.0%');
  for (const bad of [NaN, null, undefined, Infinity]) assert.equal(f.pct(bad), '0.0%');
  assert.equal(f.pct(100), '100.0%');
});

test('compact: plain under 1000, k and M above', () => {
  assert.equal(f.compact(999), '999');
  assert.equal(f.compact(1234), '1.2k');
  assert.equal(f.compact(120000), '120k');
  assert.equal(f.compact(2500000), '2.5M');
  assert.equal(f.compact(NaN), '0');
});

test('timeAgo: seconds, minutes, hours, days, and clock skew', () => {
  const now = 1_000_000_000;
  assert.equal(f.timeAgo(now - 2000, now), 'just now');
  assert.equal(f.timeAgo(now - 12_000, now), '12s ago');
  assert.equal(f.timeAgo(now - 5 * 60_000, now), '5m ago');
  assert.equal(f.timeAgo(now - 3 * 3600_000, now), '3h ago');
  assert.equal(f.timeAgo(now - 2 * 86400_000, now), '2d ago');
  assert.equal(f.timeAgo(now + 9000, now), 'just now');
});

test('clip: truncates with an ellipsis and never splits a character', () => {
  assert.equal(f.clip('abcdef', 4), 'abc…');
  assert.equal(f.clip('abc', 4), 'abc');
  assert.equal(f.clip('😀😀😀😀', 3), '😀😀…');
});
