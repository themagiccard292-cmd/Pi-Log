# Pi-Log Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A portable Windows `.exe` that connects to a Pi-hole v6 over the LAN and shows live blocked domains, the query log, and percent blocked.

**Architecture:** Electron app. The main process owns all network access (Pi-hole v6 session auth, polling, re-login) and pushes snapshots to a sandboxed renderer over IPC. The renderer is plain HTML/CSS/ES modules. The exe is built by a GitHub Actions Windows runner.

**Tech Stack:** Electron, electron-builder (portable target), Node built-in test runner (`node --test`), no UI framework, no runtime npm dependencies besides Electron.

**Spec:** `docs/superpowers/specs/2026-12-05-pi-log-dashboard-design.md`

## Global Constraints

- Target Pi-hole **v6** REST API only (`POST /api/auth`, SID in the `X-FTL-SID` header). No v5 / `api.php`.
- Output is a single portable Windows `.exe`; the user installs nothing else.
- No demo mode and no fake data shipped; the fake API used in tests lives in `test/` and is excluded from the packaged app.
- Renderer: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP, no network access, no remote assets (fonts and chart code bundled).
- Password never written in plain text; saved only if "remember me" is ticked, encrypted with Electron `safeStorage`.
- Default address `http://pi.hole`. HTTPS self-signed certificates are rejected unless the user trusts that host explicitly.
- Unverified assumption: v6 endpoint names and response shapes. They live only in `src/main/endpoints.js`.
- UI is built with the frontend-design skill: distinctive, not a generic admin panel.

## Review Focus

1. Address typed as `pi.hole`, ` http://192.168.1.2/ `, or `https://pi.hole:443/` is normalized; an unusable value gives a clear error, not a crash.
2. Zero queries (new/cleared Pi-hole): percent blocked, history and top lists render as 0 / empty, never `NaN`, `null` or a blank panel.
3. Domain and client names are untrusted DNS text (e.g. `<img src=x onerror=alert(1)>.example`, very long, non-ASCII): rendered inert and truncated without breaking layout.
4. Session expires mid-poll: one transparent re-login and retry; a wrong password shows an error and does not loop.
5. Pi-hole unreachable at start or disappearing mid-session: visible status, last good data kept on screen, retry with backoff, recovery without restarting the app.

---

### Task 1: Project scaffold and Pi-hole client

**Files:**
- Create: `package.json`, `.gitignore`, `src/main/pihole-client.js`, `src/main/address.js`
- Test: `test/pihole-client.test.js`, `test/address.test.js`, `test/fake-pihole.js`

**Interfaces:**
- Produces:
  - `normalizeAddress(input: string): string` — returns origin like `http://pi.hole`; throws `Error` with `code: 'BAD_ADDRESS'`.
  - `class PiholeClient { constructor({ baseUrl: string, password: string, totp?: string, fetchImpl?: typeof fetch }) ; login(): Promise<void>; get(path: string): Promise<object> }`
  - Errors carry `code`: `'UNREACHABLE' | 'BAD_PASSWORD' | 'TOTP_REQUIRED' | 'BAD_TOTP' | 'HTTP'`.
  - `test/fake-pihole.js`: `startFakePihole({ password, totp?, sessionTtlRequests? }): Promise<{ url: string, close(): Promise<void>, expireSessions(): void, setData(partial): void }>` — serves `/api/auth` and the data endpoints from Task 2 on an ephemeral port.

- [ ] **Step 1: Write failing tests** in `test/address.test.js`: `normalizeAddress('pi.hole') === 'http://pi.hole'`; `' http://192.168.1.2/ '` → `'http://192.168.1.2'`; `'https://pi.hole:443/'` → `'https://pi.hole'`; `''` and `'http://'` throw with `code === 'BAD_ADDRESS'`.
- [ ] **Step 2: Write failing tests** in `test/pihole-client.test.js` against the fake: `login()` then `get('/api/stats/summary')` succeeds and sends `X-FTL-SID`; wrong password rejects with `code === 'BAD_PASSWORD'`; fake with `totp` and none supplied rejects `TOTP_REQUIRED`, wrong code `BAD_TOTP`; after `expireSessions()` a `get` re-logs in once and succeeds (assert exactly 2 auth calls total); a closed server rejects `UNREACHABLE`; a 401 that persists after the re-login rejects instead of looping (assert ≤ 2 auth calls).
- [ ] **Step 3: Run** `node --test test/` — expected: FAIL (modules missing).
- [ ] **Step 4: Implement** `package.json` (scripts: `test`, `start`, `dist`; `main: src/main/main.js`; electron and electron-builder as devDependencies; `build.files` excludes `test/` and `docs/`), `.gitignore` (`node_modules`, `dist`), `normalizeAddress`, `PiholeClient` (fetch with ~8 s timeout via `AbortSignal.timeout`; map network errors to `UNREACHABLE`), and `fake-pihole.js` using `node:http`.
- [ ] **Step 5: Run** `node --test test/` — expected: all PASS.
- [ ] **Step 6: Commit** `feat: pihole v6 client with session handling`.

### Task 2: Endpoints and snapshot

**Files:**
- Create: `src/main/endpoints.js`, `src/main/snapshot.js`
- Test: `test/snapshot.test.js` (extend `test/fake-pihole.js` with the data endpoints)

**Interfaces:**
- Consumes: `PiholeClient.get`.
- Produces: `fetchSnapshot(client: PiholeClient): Promise<Snapshot>` where
  `Snapshot = { summary: { total: number, blocked: number, percentBlocked: number, domainsOnBlocklist: number, activeClients: number }, queries: Query[], topBlocked: { domain: string, count: number }[], topClients: { name: string, ip: string, count: number }[], history: { t: number, total: number, blocked: number }[], fetchedAt: number }` and
  `Query = { id: number, t: number, domain: string, client: string, type: string, status: 'blocked' | 'allowed' | 'cached' | 'other', rawStatus: string }`.
- `endpoints.js` exports the paths (`/api/stats/summary`, `/api/queries?length=100`, `/api/stats/top_domains?blocked=true&count=10`, `/api/stats/top_clients?count=10`, `/api/history`) and one `normalize*` function per endpoint plus `classifyStatus(raw: string)` (`GRAVITY*`, `REGEX*`, `DENYLIST*`, `EXTERNAL_BLOCKED_*`, `DBBUSY`, `SPECIAL_DOMAIN` → blocked; `FORWARDED`, `RETRIED*` → allowed; `CACHE*` → cached; else other).

- [ ] **Step 1: Write failing tests**: a populated fake yields the exact `Snapshot` fields above; `classifyStatus('GRAVITY') === 'blocked'`, `'CACHE' → 'cached'`, `'FORWARDED' → 'allowed'`, unknown → `'other'`; **zero-queries fake** (`total 0, percent_blocked null, empty lists`) gives `percentBlocked === 0`, empty arrays, no `NaN` anywhere (`JSON.stringify` contains no `null` in numeric fields); a missing/renamed field in one endpoint yields that section empty plus an entry in a `snapshot.warnings: string[]` rather than throwing.
- [ ] **Step 2: Run** `node --test test/snapshot.test.js` — expected: FAIL.
- [ ] **Step 3: Implement** `endpoints.js` and `fetchSnapshot` (fetch the five endpoints in parallel with `Promise.allSettled`; auth/unreachable errors propagate, per-endpoint shape errors become warnings).
- [ ] **Step 4: Run** `node --test test/` — expected: PASS.
- [ ] **Step 5: Commit** `feat: snapshot from v6 endpoints`.

### Task 3: Settings store

**Files:**
- Create: `src/main/settings.js`
- Test: `test/settings.test.js`

**Interfaces:**
- Produces: `createSettings({ dir: string, crypto: { isAvailable(): boolean, encrypt(s: string): Buffer, decrypt(b: Buffer): string } }): { load(): { address: string, remember: boolean, password: string | null, trustedHosts: string[] }, save(partial): void, clearPassword(): void }`. In the app, `crypto` wraps Electron `safeStorage`.

- [ ] **Step 1: Write failing tests** (fake `crypto` that reverses bytes): saving `remember: false` writes no password and the file contains no plaintext password; `remember: true` stores it only encrypted and `load()` returns it decrypted; if `crypto.isAvailable()` is false the password is not stored and `load().password === null`; a corrupt settings file loads as defaults instead of throwing; `trustedHosts` round-trips.
- [ ] **Step 2: Run** — expected FAIL. **Step 3: Implement** (JSON file in `dir`, password as base64 of the encrypted buffer). **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat: encrypted settings store`.

### Task 4: Electron main process, IPC and polling

**Files:**
- Create: `src/main/main.js`, `src/main/poller.js`, `src/main/preload.js`
- Test: `test/poller.test.js`

**Interfaces:**
- Consumes: `normalizeAddress`, `PiholeClient`, `fetchSnapshot`, `createSettings`.
- Produces: `createPoller({ makeClient: () => PiholeClient, intervalMs: number, onSnapshot(s: Snapshot): void, onStatus(s: { state: 'connecting' | 'live' | 'retrying' | 'auth-failed', message?: string, retryInMs?: number }): void }): { start(), stop(), setVisible(visible: boolean) }` — pauses while not visible, backs off 2 s → 4 s … max 30 s on `UNREACHABLE`, stops and reports `auth-failed` on `BAD_PASSWORD`/`TOTP_*`, keeps the last snapshot (does not emit an empty one) while retrying.
- Preload exposes `window.pilog = { connect({ address, password, totp, remember, trustCert }): Promise<{ ok: true } | { ok: false, code: string, message: string }>, loadSaved(): Promise<{ address, remember, hasPassword }>, disconnect(): Promise<void>, onSnapshot(cb), onStatus(cb) }`.
- IPC: `pilog:connect`, `pilog:load-saved`, `pilog:disconnect`; events `pilog:snapshot`, `pilog:status`. Self-signed HTTPS is accepted only for hosts in `trustedHosts` via `session.setCertificateVerifyProc`. Window pauses polling on `hide`/`minimize`.

- [ ] **Step 1: Write failing tests** with fake timers/clients: backoff sequence 2000, 4000, 8000 … capped 30000; recovery after the server returns emits `live` and a snapshot; `setVisible(false)` stops fetches and `true` resumes with an immediate fetch; `BAD_PASSWORD` emits `auth-failed` and schedules no retry; during `retrying` no empty snapshot is emitted.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** `poller.js`, then `main.js` (window creation, CSP header, IPC wiring, saved-password auto-connect on launch if `remember`), `preload.js` with `contextBridge`. **Step 4: Run** `node --test test/` — PASS.
- [ ] **Step 5: Manual check** (if Electron downloads in this environment): `xvfb-run npx electron .` against the fake; otherwise record that the Electron shell could not be launched here.
- [ ] **Step 6: Commit** `feat: electron shell, ipc and poller`.

### Task 5: Renderer UI

**Files:**
- Create: `src/renderer/index.html`, `src/renderer/styles.css`, `src/renderer/app.js`, `src/renderer/views/connect.js`, `src/renderer/views/dashboard.js`, `src/renderer/chart.js`, `src/renderer/format.js`, `src/renderer/fonts/*`
- Test: `test/format.test.js`, `test/render.test.js` (Playwright, Chromium preinstalled)

**Interfaces:**
- Consumes: `window.pilog` from Task 4 and `Snapshot` from Task 2.
- Produces: `format.js` exports `pct(n: number): string` (one decimal, `'0.0%'` for 0/NaN/null), `compact(n: number): string` (`1234 → '1.2k'`), `timeAgo(t: number, now: number): string`, `clip(s: string, max: number): string`. `dashboard.js` exports `renderDashboard(root: HTMLElement, snapshot: Snapshot, uiState: { filter: 'all' | 'blocked' | 'allowed', search: string }): void`.

**Design step (REQUIRED SUB-SKILL: frontend-design):** invoke it before writing markup. Required content: giant percent-blocked readout; total and blocked counters; live "being blocked now" feed (newest first, new rows animate in); query log with status filter and domain search; top blocked domains; top clients; blocked-vs-allowed chart (hand-written SVG, no chart library); connection status chip (`live` / `retrying in Ns` / `auth failed`); connect screen (address, password, TOTP shown when needed, remember me, trust certificate when HTTPS). Fonts bundled locally. Usable from ~480 px up.

- [ ] **Step 1: Write failing tests**: `pct(0) === '0.0%'`, `pct(NaN) === '0.0%'`, `pct(23.456) === '23.5%'`; `compact(999) === '999'`, `compact(1234) === '1.2k'`; `clip` truncates with `…`. In `render.test.js` load the page in Chromium with a stub `window.pilog` and assert: a query whose domain is `<img src=x onerror=window.__pwned=1>.example` appears as literal text and `window.__pwned` is undefined; a 300-character domain does not widen the page (`document.documentElement.scrollWidth <= innerWidth`); the zero-query snapshot shows `0.0%` and no text `NaN`/`null`/`undefined`; `retrying` status shows the chip while the previous data stays visible; search "ads" filters the log rows.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** with the frontend-design direction. All dynamic text is set via `textContent`, never `innerHTML`.
- [ ] **Step 4: Run** `node --test test/` — PASS. **Step 5: Screenshot** the dashboard at 1280×800 and 480×800 (populated and zero-query) and review them.
- [ ] **Step 6: Commit** `feat: dashboard UI`.

### Task 6: Windows build and delivery

**Files:**
- Create: `.github/workflows/build.yml`, `README.md`
- Modify: `package.json` (`build` section: `win.target: portable`, `artifactName: Pi-Log.exe`, `files` excluding `test/`)

- [ ] **Step 1: Write the workflow**: on push to the branch and on `workflow_dispatch`; `windows-latest`; `npm ci`, `npm test`, `npm run dist`; upload `dist/Pi-Log.exe` with `actions/upload-artifact`.
- [ ] **Step 2: Write `README.md`**: where to download the exe, the "SmartScreen warns on unsigned apps → More info → Run anyway" note, first-run steps (address, password or app password, 2FA), how to create a Pi-hole app password, and the unverified-endpoints caveat.
- [ ] **Step 3: Verify locally** that `npm test` passes and `npx electron-builder --dir --linux` (or equivalent) packages without error and the package lacks `test/`.
- [ ] **Step 4: Push** the branch; check the workflow run with `gh api repos/themagiccard292-cmd/Pi-Log/actions/runs`. If workflow files are refused by the token, state that plainly instead of claiming a build.
- [ ] **Step 5: Commit** `ci: windows portable build`.

---

## Self-review

- Spec coverage: exe (T6), live percent/counts/feed/log/top lists/chart (T2, T5), v6 auth with TOTP and re-login (T1), address default and trust-cert (T4), remembered password encrypted (T3), no demo mode (Global Constraints, fake excluded), frontend-design (T5), build on Actions (T6), risks surfaced in README (T6).
- Types: `Snapshot`, `Query`, `PiholeClient`, `normalizeAddress`, `window.pilog` names are used identically across tasks.
- Proportion: plan is test-first with signatures and assertions only; bodies are left to the implementer.
