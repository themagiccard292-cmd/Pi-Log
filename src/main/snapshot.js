const E = require('./endpoints');

const SECTIONS = [
  ['summary', E.PATHS.summary, E.normalizeSummary, () => ({ total: 0, blocked: 0, percentBlocked: 0, domainsOnBlocklist: 0, activeClients: 0 })],
  ['queries', E.PATHS.queries, E.normalizeQueries, () => []],
  ['top_blocked', E.PATHS.topBlocked, E.normalizeTopBlocked, () => []],
  ['top_clients', E.PATHS.topClients, E.normalizeTopClients, () => []],
  ['history', E.PATHS.history, E.normalizeHistory, () => []],
];

const FATAL = new Set(['UNREACHABLE', 'BAD_PASSWORD', 'TOTP_REQUIRED', 'BAD_TOTP']);

/** One poll's worth of data. Connection and login problems throw; a single odd endpoint becomes a warning. */
async function fetchSnapshot(client) {
  if (!client.sid) await client.login();
  const results = await Promise.allSettled(SECTIONS.map(([, path]) => client.get(path)));
  const warnings = [];
  const out = {};
  results.forEach((r, i) => {
    const [name, , normalize, empty] = SECTIONS[i];
    if (r.status === 'fulfilled') {
      try {
        out[name] = normalize(r.value);
        return;
      } catch (e) {
        warnings.push(`${name}: ${e.message}`);
      }
    } else if (FATAL.has(r.reason?.code) || r.reason?.status === 401) {
      throw r.reason;
    } else {
      warnings.push(`${name}: ${r.reason?.message ?? 'failed'}`);
    }
    out[name] = empty();
  });
  return {
    summary: out.summary,
    queries: out.queries,
    topBlocked: out.top_blocked,
    topClients: out.top_clients,
    history: out.history,
    fetchedAt: Date.now(),
    warnings,
  };
}

module.exports = { fetchSnapshot };
