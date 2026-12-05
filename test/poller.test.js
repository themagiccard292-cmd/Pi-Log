const test = require('node:test');
const assert = require('node:assert/strict');
const { createPoller } = require('../src/main/poller');

const flush = () => new Promise((r) => setImmediate(r));
const err = (code, status) => Object.assign(new Error(code), { code, status });

function harness(t, fetchImpl) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const snaps = [];
  const statuses = [];
  const calls = { n: 0 };
  const poller = createPoller({
    makeClient: () => ({}),
    fetchSnapshot: async () => { calls.n++; return fetchImpl(calls.n); },
    intervalMs: 3000,
    onSnapshot: (s) => snaps.push(s),
    onStatus: (s) => statuses.push(s),
  });
  t.after(() => poller.stop());
  return { poller, snaps, statuses, calls };
}

test('a good poll emits a snapshot and live, then polls again after the interval', async (t) => {
  const h = harness(t, (n) => ({ n }));
  h.poller.start();
  await flush();
  assert.deepEqual(h.snaps, [{ n: 1 }]);
  assert.equal(h.statuses.at(-1).state, 'live');
  t.mock.timers.tick(3000);
  await flush();
  assert.equal(h.snaps.length, 2);
});

test('unreachable backs off 2s, 4s, 8s ... capped at 30s', async (t) => {
  const h = harness(t, () => { throw err('UNREACHABLE'); });
  h.poller.start();
  await flush();
  const seen = [];
  for (let i = 0; i < 7; i++) {
    const s = h.statuses.at(-1);
    assert.equal(s.state, 'retrying');
    seen.push(s.retryInMs);
    t.mock.timers.tick(s.retryInMs);
    await flush();
  }
  assert.deepEqual(seen, [2000, 4000, 8000, 16000, 30000, 30000, 30000]);
});

test('retrying never emits an empty snapshot, and recovery emits live plus fresh data', async (t) => {
  const h = harness(t, (n) => { if (n === 2 || n === 3) throw err('UNREACHABLE'); return { n }; });
  h.poller.start();
  await flush();
  t.mock.timers.tick(3000);
  await flush();
  assert.equal(h.statuses.at(-1).state, 'retrying');
  assert.deepEqual(h.snaps, [{ n: 1 }]);
  t.mock.timers.tick(2000);
  await flush();
  t.mock.timers.tick(4000);
  await flush();
  assert.equal(h.statuses.at(-1).state, 'live');
  assert.deepEqual(h.snaps.at(-1), { n: 4 });
});

test('a wrong password reports auth-failed and schedules no retry', async (t) => {
  const h = harness(t, () => { throw err('BAD_PASSWORD'); });
  h.poller.start();
  await flush();
  assert.equal(h.statuses.at(-1).state, 'auth-failed');
  t.mock.timers.tick(120000);
  await flush();
  assert.equal(h.calls.n, 1);
});

test('a 401 that survives re-login is also auth-failed', async (t) => {
  const h = harness(t, () => { throw err('HTTP', 401); });
  h.poller.start();
  await flush();
  assert.equal(h.statuses.at(-1).state, 'auth-failed');
});

test('hidden window stops polling; showing it polls immediately', async (t) => {
  const h = harness(t, (n) => ({ n }));
  h.poller.start();
  await flush();
  h.poller.setVisible(false);
  t.mock.timers.tick(60000);
  await flush();
  assert.equal(h.calls.n, 1);
  h.poller.setVisible(true);
  await flush();
  assert.equal(h.calls.n, 2);
});

test('stop() ignores a poll that finishes afterwards', async (t) => {
  let release;
  const h = harness(t, () => new Promise((r) => { release = () => r({ late: true }); }));
  h.poller.start();
  await flush();
  h.poller.stop();
  release();
  await flush();
  assert.deepEqual(h.snaps, []);
});

test('restarting while a poll is pending polls afresh instead of stalling', async (t) => {
  const resolvers = [];
  const h = harness(t, (n) => new Promise((r) => resolvers.push(() => r({ n }))));
  h.poller.start();
  await flush();
  h.poller.start();
  await flush();
  assert.equal(h.calls.n, 2);
  resolvers[0]();
  resolvers[1]();
  await flush();
  assert.deepEqual(h.snaps, [{ n: 2 }]);
});
