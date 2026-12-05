// Everything that depends on the shape of the Pi-hole v6 API lives here.
// These paths and field names follow the v6 docs from memory and are verified
// only against the test fake; if a real Pi-hole disagrees, fix it in this file.

const PATHS = {
  summary: '/api/stats/summary',
  queries: '/api/queries?length=100',
  topBlocked: '/api/stats/top_domains?blocked=true&count=10',
  topClients: '/api/stats/top_clients?count=10',
  history: '/api/history',
};

function shapeError(what) {
  return Object.assign(new Error(`unexpected response shape (${what})`), { code: 'SHAPE' });
}

/** A finite number, or 0 for null / missing / NaN. */
function num(v) {
  const n = typeof v === 'number' ? v : Number(v);
  return v === null || v === undefined || v === '' || !Number.isFinite(n) ? 0 : n;
}

function classifyStatus(raw) {
  const s = String(raw ?? '');
  if (/^(GRAVITY|REGEX|DENYLIST|EXTERNAL_BLOCKED|DBBUSY|SPECIAL_DOMAIN)/.test(s)) return 'blocked';
  if (/^CACHE/.test(s)) return 'cached';
  if (/^(FORWARDED|RETRIED)/.test(s)) return 'allowed';
  return 'other';
}

function normalizeSummary(json) {
  const q = json?.queries;
  if (!q || typeof q !== 'object') throw shapeError('summary.queries');
  return {
    total: num(q.total),
    blocked: num(q.blocked),
    percentBlocked: num(q.percent_blocked),
    domainsOnBlocklist: num(json.gravity?.domains_being_blocked),
    activeClients: num(json.clients?.active),
  };
}

function normalizeQueries(json) {
  if (!Array.isArray(json?.queries)) throw shapeError('queries.queries');
  return json.queries.map((q) => ({
    id: num(q.id),
    t: Math.round(num(q.time) * 1000),
    domain: String(q.domain ?? ''),
    client: String(q.client?.name || q.client?.ip || ''),
    type: String(q.type ?? ''),
    status: classifyStatus(q.status),
    rawStatus: String(q.status ?? ''),
  }));
}

function normalizeTopBlocked(json) {
  if (!Array.isArray(json?.domains)) throw shapeError('top_domains.domains');
  return json.domains.map((d) => ({ domain: String(d.domain ?? ''), count: num(d.count) }));
}

function normalizeTopClients(json) {
  if (!Array.isArray(json?.clients)) throw shapeError('top_clients.clients');
  return json.clients.map((c) => ({ name: String(c.name || c.ip || ''), ip: String(c.ip ?? ''), count: num(c.count) }));
}

function normalizeHistory(json) {
  if (!Array.isArray(json?.history)) throw shapeError('history.history');
  return json.history.map((h) => ({ t: Math.round(num(h.timestamp) * 1000), total: num(h.total), blocked: num(h.blocked) }));
}

module.exports = { PATHS, classifyStatus, normalizeSummary, normalizeQueries, normalizeTopBlocked, normalizeTopClients, normalizeHistory };
