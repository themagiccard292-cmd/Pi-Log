const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSettings } = require('../src/main/settings');

const reverse = (b) => Buffer.from(b).reverse();
const fakeCrypto = (available = true) => ({
  isAvailable: () => available,
  encrypt: (s) => reverse(Buffer.from(s, 'utf8')),
  decrypt: (b) => reverse(b).toString('utf8'),
});
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pilog-settings-'));
const fileText = (dir) => fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');

test('defaults when nothing is saved', () => {
  const s = createSettings({ dir: tmp(), crypto: fakeCrypto() });
  assert.deepEqual(s.load(), { address: 'http://pi.hole', remember: false, password: null, trustedHosts: [] });
});

test('remember:false saves the address but never the password', () => {
  const dir = tmp();
  const s = createSettings({ dir, crypto: fakeCrypto() });
  s.save({ address: 'http://192.168.1.2', remember: false, password: 'hunter2' });
  assert.ok(!fileText(dir).includes('hunter2'));
  const loaded = s.load();
  assert.equal(loaded.address, 'http://192.168.1.2');
  assert.equal(loaded.password, null);
});

test('remember:true stores the password only encrypted and loads it back', () => {
  const dir = tmp();
  const s = createSettings({ dir, crypto: fakeCrypto() });
  s.save({ address: 'http://pi.hole', remember: true, password: 'hunter2' });
  const text = fileText(dir);
  assert.ok(!text.includes('hunter2'));
  assert.equal(s.load().password, 'hunter2');
  assert.equal(s.load().remember, true);
});

test('without OS encryption the password is not stored at all', () => {
  const dir = tmp();
  const s = createSettings({ dir, crypto: fakeCrypto(false) });
  s.save({ address: 'http://pi.hole', remember: true, password: 'hunter2' });
  assert.ok(!fileText(dir).includes('hunter2'));
  assert.equal(s.load().password, null);
});

test('clearPassword removes a remembered password', () => {
  const s = createSettings({ dir: tmp(), crypto: fakeCrypto() });
  s.save({ address: 'http://pi.hole', remember: true, password: 'hunter2' });
  s.clearPassword();
  assert.equal(s.load().password, null);
});

test('a corrupt settings file loads as defaults instead of throwing', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'settings.json'), '{not json');
  assert.equal(createSettings({ dir, crypto: fakeCrypto() }).load().address, 'http://pi.hole');
});

test('a password that cannot be decrypted loads as null', () => {
  const dir = tmp();
  const s = createSettings({ dir, crypto: fakeCrypto() });
  s.save({ address: 'http://pi.hole', remember: true, password: 'hunter2' });
  const broken = { ...fakeCrypto(), decrypt: () => { throw new Error('bad key'); } };
  assert.equal(createSettings({ dir, crypto: broken }).load().password, null);
});

test('trustedHosts round-trip without duplicates', () => {
  const s = createSettings({ dir: tmp(), crypto: fakeCrypto() });
  s.save({ trustedHosts: ['pi.hole', 'pi.hole', '192.168.1.2'] });
  assert.deepEqual(s.load().trustedHosts, ['pi.hole', '192.168.1.2']);
});
