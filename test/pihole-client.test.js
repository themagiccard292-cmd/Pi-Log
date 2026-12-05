const test = require('node:test');
const assert = require('node:assert/strict');
const { PiholeClient } = require('../src/main/pihole-client');
const { startFakePihole } = require('./fake-pihole');

const code = (c) => (e) => e.code === c;

test('login then get sends the session id and returns JSON', async (t) => {
  const fake = await startFakePihole();
  t.after(fake.close);
  const c = new PiholeClient({ baseUrl: fake.url, password: 'secret' });
  await c.login();
  const r = await c.get('/api/stats/summary');
  assert.equal(r.queries.blocked, 3);
});

test('get logs in by itself when not logged in yet', async (t) => {
  const fake = await startFakePihole();
  t.after(fake.close);
  const c = new PiholeClient({ baseUrl: fake.url, password: 'secret' });
  assert.equal((await c.get('/api/stats/summary')).queries.total, 10);
  assert.equal(fake.authCalls(), 1);
});

test('wrong password rejects BAD_PASSWORD', async (t) => {
  const fake = await startFakePihole();
  t.after(fake.close);
  const c = new PiholeClient({ baseUrl: fake.url, password: 'nope' });
  await assert.rejects(c.login(), code('BAD_PASSWORD'));
});

test('2FA: missing code rejects TOTP_REQUIRED, wrong code BAD_TOTP, right code works', async (t) => {
  const fake = await startFakePihole({ totp: '123456' });
  t.after(fake.close);
  await assert.rejects(new PiholeClient({ baseUrl: fake.url, password: 'secret' }).login(), code('TOTP_REQUIRED'));
  await assert.rejects(new PiholeClient({ baseUrl: fake.url, password: 'secret', totp: '000000' }).login(), code('BAD_TOTP'));
  await new PiholeClient({ baseUrl: fake.url, password: 'secret', totp: '123456' }).login();
});

test('expired session: one transparent re-login and the call succeeds', async (t) => {
  const fake = await startFakePihole();
  t.after(fake.close);
  const c = new PiholeClient({ baseUrl: fake.url, password: 'secret' });
  await c.login();
  fake.expireSessions();
  assert.equal((await c.get('/api/stats/summary')).queries.total, 10);
  assert.equal(fake.authCalls(), 2);
});

test('a 401 that persists after re-login rejects instead of looping', async (t) => {
  const fake = await startFakePihole();
  t.after(fake.close);
  const c = new PiholeClient({ baseUrl: fake.url, password: 'secret' });
  await c.login();
  fake.rejectAllData();
  await assert.rejects(c.get('/api/stats/summary'), code('HTTP'));
  assert.ok(fake.authCalls() <= 2, `auth calls: ${fake.authCalls()}`);
});

test('unreachable server rejects UNREACHABLE', async () => {
  const fake = await startFakePihole();
  const url = fake.url;
  await fake.close();
  await assert.rejects(new PiholeClient({ baseUrl: url, password: 'x' }).login(), code('UNREACHABLE'));
});

test('non-401 HTTP errors reject HTTP with the status', async (t) => {
  const fake = await startFakePihole();
  t.after(fake.close);
  const c = new PiholeClient({ baseUrl: fake.url, password: 'secret' });
  await assert.rejects(c.get('/api/nope'), (e) => e.code === 'HTTP' && e.status === 404);
});

test('many calls hitting an expired session share a single re-login', async (t) => {
  const fake = await startFakePihole();
  t.after(fake.close);
  const c = new PiholeClient({ baseUrl: fake.url, password: 'secret' });
  await c.login();
  fake.expireSessions();
  await Promise.all(Array.from({ length: 5 }, () => c.get('/api/stats/summary')));
  assert.equal(fake.authCalls(), 2);
});

test('a certificate failure rejects CERT_UNTRUSTED, not a vague UNREACHABLE', async () => {
  const fetchImpl = async () => { throw new Error('net::ERR_CERT_AUTHORITY_INVALID'); };
  const c = new PiholeClient({ baseUrl: 'https://pi.hole', password: 'x', fetchImpl });
  await assert.rejects(c.login(), code('CERT_UNTRUSTED'));
});
