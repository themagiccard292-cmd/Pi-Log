const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

let chromium = null;
try { ({ chromium } = require('playwright')); } catch { /* Playwright is optional (not installed on CI) */ }
const skip = chromium ? false : 'playwright not installed';

const ROOT = path.join(__dirname, '../src/renderer');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
const STUB = `
window.__h = { snapshot: [], status: [] };
window.__connectResult = { ok: true };
window.pilog = {
  loadSaved: async () => ({ address: 'http://pi.hole', remember: false, hasPassword: false }),
  connect: async () => window.__connectResult,
  connectSaved: async () => ({ ok: false }),
  disconnect: async () => {},
  onSnapshot: (cb) => { window.__h.snapshot.push(cb); return () => {}; },
  onStatus: (cb) => { window.__h.status.push(cb); return () => {}; },
};
window.__snap = (s) => window.__h.snapshot.forEach((f) => f(s));
window.__stat = (s) => window.__h.status.forEach((f) => f(s));
`;

let server, base, browser;
test.before(async () => {
  if (skip) return;
  server = http.createServer((req, res) => {
    const file = path.join(ROOT, req.url === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await new Promise((r) => server?.close(r)); });

const q = (id, domain, status = 'GRAVITY', cls = 'blocked', t = Date.now() - id * 1000) =>
  ({ id, t, domain, client: 'laptop', type: 'A', status: cls, rawStatus: status });
const snapshot = (over = {}) => ({
  summary: { total: 1000, blocked: 250, percentBlocked: 25, domainsOnBlocklist: 120000, activeClients: 3 },
  queries: [q(1, 'ads.example.com'), q(2, 'example.org', 'FORWARDED', 'allowed'), q(3, 'tracker.test', 'REGEX')],
  topBlocked: [{ domain: 'ads.example.com', count: 90 }],
  topClients: [{ name: 'laptop', ip: '192.168.1.5', count: 600 }],
  history: Array.from({ length: 20 }, (_, i) => ({ t: Date.now() - (20 - i) * 600000, total: 50 + i, blocked: 10 + (i % 5) })),
  fetchedAt: Date.now(),
  warnings: [],
  ...over,
});
const zero = () => snapshot({
  summary: { total: 0, blocked: 0, percentBlocked: 0, domainsOnBlocklist: 0, activeClients: 0 },
  queries: [], topBlocked: [], topClients: [], history: [],
});

async function open(t, snap, viewport = { width: 1280, height: 800 }) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  t.after(() => page.close());
  page.setDefaultTimeout(4000);
  await page.addInitScript(STUB);
  await page.goto(base);
  await page.fill('#password', 'secret');
  await page.getByRole('button', { name: 'Connect' }).click();
  await page.waitForSelector('[data-testid=dashboard]');
  if (snap) await page.evaluate((s) => window.__snap(s), snap);
  return { page, errors };
}

test('hostile domain text renders as inert literal text', { skip }, async (t) => {
  const evil = '<img src=x onerror=window.__pwned=1>.example';
  const { page, errors } = await open(t, snapshot({ queries: [q(1, evil)] }));
  await page.waitForSelector('[data-testid=log] tbody tr');
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  assert.equal(await page.locator('[data-testid=log] img').count(), 0);
  assert.match(await page.locator('[data-testid=log] tbody').innerText(), /<img src=x/);
  assert.deepEqual(errors, []);
});

test('a 300-character domain does not widen the page', { skip }, async (t) => {
  const { page } = await open(t, snapshot({ queries: [q(1, 'a'.repeat(300) + '.example.com')] }), { width: 480, height: 800 });
  await page.waitForSelector('[data-testid=log] tbody tr');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 0, `page overflows by ${overflow}px`);
});

test('a Pi-hole with no queries shows zeros, not NaN/null/undefined', { skip }, async (t) => {
  const { page, errors } = await open(t, zero());
  assert.equal((await page.locator('[data-testid=percent]').innerText()).trim(), '0.0%');
  assert.doesNotMatch(await page.locator('body').innerText(), /NaN|undefined|null/);
  assert.deepEqual(errors, []);
});

test('a single history point and an empty one both draw without errors', { skip }, async (t) => {
  const one = [{ t: Date.now(), total: 5, blocked: 1 }];
  const { page, errors } = await open(t, snapshot({ history: one }));
  await page.evaluate((s) => window.__snap(s), snapshot({ history: [] }));
  assert.deepEqual(errors, []);
});

test('retrying shows a status chip while the last data stays on screen', { skip }, async (t) => {
  const { page } = await open(t, snapshot());
  await page.evaluate(() => window.__stat({ state: 'retrying', retryInMs: 4000, message: 'Cannot reach Pi-hole' }));
  assert.match(await page.locator('[data-testid=status]').innerText(), /retrying/i);
  assert.equal((await page.locator('[data-testid=percent]').innerText()).trim(), '25.0%');
});

test('typing in search filters the query log', { skip }, async (t) => {
  const { page } = await open(t, snapshot());
  assert.equal(await page.locator('[data-testid=log] tbody tr').count(), 3);
  await page.fill('[data-testid=search]', 'ads');
  assert.equal(await page.locator('[data-testid=log] tbody tr').count(), 1);
});

test('the Blocked filter hides allowed queries', { skip }, async (t) => {
  const { page } = await open(t, snapshot());
  await page.getByRole('button', { name: 'Blocked', exact: true }).click();
  assert.doesNotMatch(await page.locator('[data-testid=log] tbody').innerText(), /example\.org/);
});

test('the live feed lists only blocked queries', { skip }, async (t) => {
  const { page } = await open(t, snapshot());
  const text = await page.locator('[data-testid=feed]').innerText();
  assert.match(text, /ads\.example\.com/);
  assert.doesNotMatch(text, /example\.org/);
});

test('auth-failed returns to the connect screen with a plain message', { skip }, async (t) => {
  const { page } = await open(t, snapshot());
  await page.evaluate(() => window.__stat({ state: 'auth-failed', code: 'BAD_PASSWORD', message: 'x' }));
  await page.waitForSelector('#password');
  assert.match(await page.locator('[role=alert]').innerText(), /sign.?in|password/i);
});

test('connect errors are specific: password, 2FA, certificate, unreachable', { skip }, async (t) => {
  const page = await browser.newPage();
  t.after(() => page.close());
  page.setDefaultTimeout(4000);
  await page.addInitScript(STUB);
  await page.goto(base);
  const attempt = async (result) => {
    await page.evaluate((r) => { window.__connectResult = r; }, result);
    await page.fill('#password', 'x');
    await page.getByRole('button', { name: 'Connect' }).click();
    await page.waitForFunction(() => document.querySelector('[role=alert]')?.textContent.trim());
    return page.locator('[role=alert]').innerText();
  };
  assert.match(await attempt({ ok: false, code: 'BAD_PASSWORD' }), /password/i);
  assert.match(await attempt({ ok: false, code: 'TOTP_REQUIRED' }), /code/i);
  assert.equal(await page.locator('#totp').isVisible(), true);
  assert.match(await attempt({ ok: false, code: 'CERT_UNTRUSTED' }), /certificate/i);
  assert.equal(await page.locator('#trust').isVisible(), true);
  assert.match(await attempt({ ok: false, code: 'UNREACHABLE' }), /reach/i);
});
