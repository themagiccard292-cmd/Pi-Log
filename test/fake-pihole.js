// Throwaway fake of the Pi-hole v6 API for tests. Not shipped.
const http = require('node:http');

async function startFakePihole({ password = 'secret', totp = null } = {}) {
  let sidCounter = 0;
  let validSids = new Set();
  let authCalls = 0;
  let rejectAllData = false;
  const data = { '/api/stats/summary': { queries: { total: 10, blocked: 3, percent_blocked: 30 } } };

  const server = http.createServer((req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/auth' && req.method === 'POST') {
      authCalls++;
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(raw || '{}'); } catch { return send(400, { error: { key: 'bad_request' } }); }
        if (body.password !== password) return send(401, { session: { valid: false, totp: !!totp, message: 'password incorrect' } });
        if (totp && (body.totp === undefined || body.totp === '')) return send(401, { session: { valid: false, totp: true, message: '2FA token missing' } });
        if (totp && String(body.totp).padStart(6, '0') !== totp) return send(401, { session: { valid: false, totp: true, message: '2FA token invalid' } });
        const sid = 'sid-' + ++sidCounter;
        validSids.add(sid);
        send(200, { session: { valid: true, totp: !!totp, sid, csrf: 'csrf', validity: 300 } });
      });
      return;
    }
    const sid = req.headers['x-ftl-sid'];
    if (rejectAllData || !validSids.has(sid)) return send(401, { error: { key: 'unauthorized' } });
    const key = url.pathname + url.search;
    const body = data[key] ?? data[url.pathname];
    if (body === undefined) return send(404, { error: { key: 'not_found' } });
    send(200, body);
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
    expireSessions: () => { validSids = new Set(); },
    rejectAllData: (v = true) => { rejectAllData = v; },
    authCalls: () => authCalls,
    setData: (partial) => Object.assign(data, partial),
  };
}
module.exports = { startFakePihole };
