const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSession } = require('../src/main/session');
const { createSettings } = require('../src/main/settings');
const { startFakePihole } = require('./fake-pihole');

const flush = () => new Promise((r) => setTimeout(r, 30));
const crypto = { isAvailable: () => true, encrypt: (s) => Buffer.from(s).reverse(), decrypt: (b) => Buffer.from(b).reverse().toString() };

async function setup(t, fakeOpts) {
  const fake = await startFakePihole(fakeOpts);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pilog-session-'));
  const settings = createSettings({ dir, crypto });
  const sent = [];
  const session = createSession({ settings, send: (channel, payload) => sent.push({ channel, payload }), intervalMs: 60000, timeoutMs: 300 });
  t.after(async () => { session.disconnect(); await fake.close(); });
  return { fake, settings, sent, session };
}

test('a good connect saves the address, polls, and sends snapshots', async (t) => {
  const { fake, settings, sent, session } = await setup(t);
  const r = await session.connect({ address: fake.url, password: 'secret', remember: false });
  assert.deepEqual(r, { ok: true });
  await flush();
  assert.equal(settings.load().address, fake.url);
  assert.equal(settings.load().password, null);
  assert.ok(sent.some((m) => m.channel === 'pilog:snapshot' && m.payload.summary.total === 10));
  assert.ok(sent.some((m) => m.channel === 'pilog:status' && m.payload.state === 'live'));
});

test('remember stores the password for next launch', async (t) => {
  const { fake, settings, session } = await setup(t);
  await session.connect({ address: fake.url, password: 'secret', remember: true });
  assert.equal(settings.load().password, 'secret');
  assert.deepEqual(await session.loadSaved(), { address: fake.url, remember: true, hasPassword: true });
});

test('wrong password gives BAD_PASSWORD and saves nothing', async (t) => {
  const { fake, settings, session } = await setup(t);
  const r = await session.connect({ address: fake.url, password: 'nope', remember: true });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'BAD_PASSWORD');
  assert.equal(settings.load().password, null);
});

test('2FA required is reported so the UI can ask for a code', async (t) => {
  const { fake, session } = await setup(t, { totp: '123456' });
  assert.equal((await session.connect({ address: fake.url, password: 'secret' })).code, 'TOTP_REQUIRED');
  assert.equal((await session.connect({ address: fake.url, password: 'secret', totp: '123456' })).ok, true);
});

test('a bad address is rejected before any network call', async (t) => {
  const { session } = await setup(t);
  const r = await session.connect({ address: 'http://', password: 'x' });
  assert.deepEqual([r.ok, r.code], [false, 'BAD_ADDRESS']);
});

test('trustCert on an https address remembers the host', async (t) => {
  const { settings, session } = await setup(t);
  await session.connect({ address: 'https://192.0.2.1', password: 'x', trustCert: true });
  assert.ok(settings.load().trustedHosts.includes('192.0.2.1'));
  assert.equal(session.isTrusted('192.0.2.1'), true);
  assert.equal(session.isTrusted('example.com'), false);
});

test('disconnect stops further snapshots', async (t) => {
  const { fake, sent, session } = await setup(t);
  await session.connect({ address: fake.url, password: 'secret' });
  await flush();
  session.disconnect();
  const n = sent.length;
  await flush();
  assert.equal(sent.length, n);
});
