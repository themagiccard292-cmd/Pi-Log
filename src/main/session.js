const { normalizeAddress } = require('./address');
const { PiholeClient } = require('./pihole-client');
const { fetchSnapshot } = require('./snapshot');
const { createPoller } = require('./poller');

/**
 * One connection to a Pi-hole: validates the address and login, remembers
 * settings, and runs the poller, pushing results out through `send`.
 */
function createSession({ settings, send, fetchImpl, intervalMs = 4000, timeoutMs }) {
  let poller = null;
  let visible = true;
  const trusted = new Set(settings.load().trustedHosts);

  function disconnect() {
    poller?.stop();
    poller = null;
  }

  async function connect({ address, password, totp, remember = false, trustCert = false }) {
    let baseUrl;
    try {
      baseUrl = normalizeAddress(address);
    } catch (e) {
      return { ok: false, code: e.code, message: e.message };
    }
    const url = new URL(baseUrl);
    if (trustCert && url.protocol === 'https:') {
      trusted.add(url.hostname);
      settings.save({ trustedHosts: [...trusted] });
    }
    disconnect();
    const client = new PiholeClient({ baseUrl, password, totp, fetchImpl, timeoutMs });
    try {
      await client.login();
    } catch (e) {
      return { ok: false, code: e.code ?? 'UNKNOWN', message: e.message };
    }
    settings.save({ address: baseUrl, remember, password: remember ? password : undefined });
    poller = createPoller({
      makeClient: () => client,
      fetchSnapshot,
      intervalMs,
      onSnapshot: (s) => send('pilog:snapshot', s),
      onStatus: (s) => send('pilog:status', s),
    });
    poller.setVisible(visible);
    poller.start();
    return { ok: true };
  }

  async function loadSaved() {
    const s = settings.load();
    return { address: s.address, remember: s.remember, hasPassword: s.password !== null };
  }

  /** Reconnect with the remembered password, if there is one. */
  async function connectSaved() {
    const s = settings.load();
    if (!s.remember || s.password === null) return { ok: false, code: 'NO_SAVED_LOGIN', message: 'Nothing saved' };
    return connect({ address: s.address, password: s.password, remember: true });
  }

  return {
    connect,
    connectSaved,
    loadSaved,
    disconnect,
    setVisible(v) { visible = v; poller?.setVisible(v); },
    isTrusted: (host) => trusted.has(host),
  };
}

module.exports = { createSession };
