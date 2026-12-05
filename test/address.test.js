const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAddress } = require('../src/main/address');

test('adds http:// to a bare host', () => {
  assert.equal(normalizeAddress('pi.hole'), 'http://pi.hole');
});
test('trims whitespace and trailing slash', () => {
  assert.equal(normalizeAddress(' http://192.168.1.2/ '), 'http://192.168.1.2');
});
test('drops the default port and trailing slash for https', () => {
  assert.equal(normalizeAddress('https://pi.hole:443/'), 'https://pi.hole');
});
test('keeps a non-default port', () => {
  assert.equal(normalizeAddress('192.168.1.2:8080'), 'http://192.168.1.2:8080');
});
test('rejects empty and scheme-only input with BAD_ADDRESS', () => {
  for (const bad of ['', '   ', 'http://', 'ftp://pi.hole', 'not a host']) {
    assert.throws(() => normalizeAddress(bad), (e) => e.code === 'BAD_ADDRESS', bad);
  }
});
