const test = require('node:test');
const assert = require('node:assert/strict');
const { needsNoSandbox } = require('../src/main/platform');

test('an AppImage on Linux needs the Chromium sandbox switched off', () => {
  assert.equal(needsNoSandbox({ platform: 'linux', env: { APPIMAGE: '/home/me/Pi-Log.AppImage' } }), true);
});
test('a plain Linux run keeps the sandbox', () => {
  assert.equal(needsNoSandbox({ platform: 'linux', env: {} }), false);
});
test('Windows and macOS never switch it off, even with APPIMAGE set', () => {
  assert.equal(needsNoSandbox({ platform: 'win32', env: { APPIMAGE: 'x' } }), false);
  assert.equal(needsNoSandbox({ platform: 'darwin', env: { APPIMAGE: 'x' } }), false);
});
test('an empty APPIMAGE value does not count', () => {
  assert.equal(needsNoSandbox({ platform: 'linux', env: { APPIMAGE: '' } }), false);
});
