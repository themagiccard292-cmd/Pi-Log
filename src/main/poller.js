const AUTH_CODES = new Set(['BAD_PASSWORD', 'TOTP_REQUIRED', 'BAD_TOTP']);
const isAuthFailure = (e) => AUTH_CODES.has(e?.code) || (e?.code === 'HTTP' && e?.status === 401);

/**
 * Polls Pi-hole on a timer. Pauses while hidden, backs off while unreachable,
 * stops on auth failure, and never emits a snapshot for a failed poll.
 */
function createPoller({ makeClient, fetchSnapshot, intervalMs, onSnapshot, onStatus }) {
  let client = null;
  let running = false;
  let visible = true;
  let inFlight = false;
  let timer = null;
  let failures = 0;
  let generation = 0;

  const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };
  const schedule = (ms) => { clear(); timer = setTimeout(tick, ms); };

  async function tick() {
    timer = null;
    if (!running || !visible || inFlight) return;
    inFlight = true;
    const mine = generation;
    try {
      client ??= makeClient();
      const snapshot = await fetchSnapshot(client);
      if (mine !== generation) return;
      failures = 0;
      onSnapshot(snapshot);
      onStatus({ state: 'live' });
      if (running && visible) schedule(intervalMs);
    } catch (e) {
      if (mine !== generation) return;
      if (isAuthFailure(e)) {
        running = false;
        onStatus({ state: 'auth-failed', message: e.message, code: e.code });
        return;
      }
      const retryInMs = Math.min(2000 * 2 ** failures, 30000);
      failures++;
      onStatus({ state: 'retrying', message: e.message, retryInMs });
      if (running && visible) schedule(retryInMs);
    } finally {
      if (mine === generation) inFlight = false;
    }
  }

  return {
    start() {
      generation++;
      running = true;
      inFlight = false;
      clear();
      client = null;
      failures = 0;
      onStatus({ state: 'connecting' });
      tick();
    },
    stop() {
      generation++;
      running = false;
      inFlight = false;
      clear();
    },
    setVisible(v) {
      visible = v;
      if (!v) clear();
      else if (running && !inFlight) { clear(); tick(); }
    },
  };
}

module.exports = { createPoller };
