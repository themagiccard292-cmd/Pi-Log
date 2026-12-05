const test = require('node:test');
const assert = require('node:assert/strict');
const { PiholeClient } = require('../src/main/pihole-client');
const { fetchSnapshot } = require('../src/main/snapshot');
const { classifyStatus, PATHS } = require('../src/main/endpoints');
const { startFakePihole } = require('./fake-pihole');

const populated = () => ({
  [PATHS.summary]: {
    queries: { total: 1000, blocked: 250, percent_blocked: 25, unique_domains: 400 },
    clients: { active: 3, total: 5 },
    gravity: { domains_being_blocked: 120000 },
  },
  [PATHS.queries]: {
    queries: [
      { id: 2, time: 1700000100.5, type: 'A', domain: 'ads.example.com', status: 'GRAVITY', client: { ip: '192.168.1.5', name: 'laptop' } },
      { id: 1, time: 1700000000, type: 'AAAA', domain: 'example.org', status: 'FORWARDED', client: { ip: '192.168.1.6', name: null } },
    ],
  },
  [PATHS.topBlocked]: { domains: [{ domain: 'ads.example.com', count: 90 }] },
  [PATHS.topClients]: { clients: [{ name: 'laptop', ip: '192.168.1.5', count: 600 }] },
  [PATHS.history]: { history: [{ timestamp: 1700000000, total: 50, cached: 5, blocked: 10, forwarded: 35 }] },
});

async function snapshotFor(t, data) {
  const fake = await startFakePihole();
  t.after(fake.close);
  fake.setData(data);
  return fetchSnapshot(new PiholeClient({ baseUrl: fake.url, password: 'secret' }));
}

test('populated Pi-hole produces the Snapshot shape', async (t) => {
  const s = await snapshotFor(t, populated());
  assert.deepEqual(s.summary, { total: 1000, blocked: 250, percentBlocked: 25, domainsOnBlocklist: 120000, activeClients: 3 });
  assert.equal(s.queries.length, 2);
  assert.deepEqual(s.queries[0], { id: 2, t: 1700000100500, domain: 'ads.example.com', client: 'laptop', type: 'A', status: 'blocked', rawStatus: 'GRAVITY' });
  assert.equal(s.queries[1].client, '192.168.1.6');
  assert.deepEqual(s.topBlocked, [{ domain: 'ads.example.com', count: 90 }]);
  assert.deepEqual(s.topClients, [{ name: 'laptop', ip: '192.168.1.5', count: 600 }]);
  assert.deepEqual(s.history, [{ t: 1700000000000, total: 50, blocked: 10 }]);
  assert.equal(typeof s.fetchedAt, 'number');
  assert.deepEqual(s.warnings, []);
});

test('classifyStatus maps Pi-hole statuses', () => {
  for (const b of ['GRAVITY', 'REGEX', 'DENYLIST', 'GRAVITY_CNAME', 'EXTERNAL_BLOCKED_IP', 'DBBUSY', 'SPECIAL_DOMAIN']) assert.equal(classifyStatus(b), 'blocked', b);
  for (const a of ['FORWARDED', 'RETRIED', 'RETRIED_DNSSEC']) assert.equal(classifyStatus(a), 'allowed', a);
  assert.equal(classifyStatus('CACHE'), 'cached');
  assert.equal(classifyStatus('CACHE_STALE'), 'cached');
  assert.equal(classifyStatus('SOMETHING_NEW'), 'other');
  assert.equal(classifyStatus(undefined), 'other');
});

test('a Pi-hole with zero queries gives zeros and empty lists, never NaN or null', async (t) => {
  const s = await snapshotFor(t, {
    [PATHS.summary]: { queries: { total: 0, blocked: 0, percent_blocked: null }, clients: { active: 0 }, gravity: {} },
    [PATHS.queries]: { queries: [] },
    [PATHS.topBlocked]: { domains: [] },
    [PATHS.topClients]: { clients: [] },
    [PATHS.history]: { history: [] },
  });
  for (const [k, v] of Object.entries(s.summary)) assert.ok(Number.isFinite(v), `${k} is ${v}`);
  assert.equal(s.summary.percentBlocked, 0);
  assert.deepEqual([s.queries, s.topBlocked, s.topClients, s.history], [[], [], [], []]);
  assert.deepEqual(s.warnings, []);
});

test('an endpoint with an unexpected shape becomes a warning, the rest still loads', async (t) => {
  const data = populated();
  data[PATHS.history] = { nothing: 'useful' };
  const s = await snapshotFor(t, data);
  assert.deepEqual(s.history, []);
  assert.equal(s.summary.total, 1000);
  assert.equal(s.warnings.length, 1);
  assert.match(s.warnings[0], /history/);
});

test('an endpoint that 404s becomes a warning', async (t) => {
  const data = populated();
  delete data[PATHS.topClients];
  const s = await snapshotFor(t, data);
  assert.deepEqual(s.topClients, []);
  assert.match(s.warnings.join(' '), /top_clients/);
});

test('unreachable Pi-hole propagates instead of becoming warnings', async () => {
  const fake = await startFakePihole();
  const url = fake.url;
  await fake.close();
  await assert.rejects(fetchSnapshot(new PiholeClient({ baseUrl: url, password: 'x' })), (e) => e.code === 'UNREACHABLE');
});

test('a wrong password propagates BAD_PASSWORD', async (t) => {
  const fake = await startFakePihole();
  t.after(fake.close);
  await assert.rejects(fetchSnapshot(new PiholeClient({ baseUrl: fake.url, password: 'wrong' })), (e) => e.code === 'BAD_PASSWORD');
});
