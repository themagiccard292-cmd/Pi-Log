# Pi-Log: an improved Pi-hole dashboard (design)

Status: approved by the user, with one change on 2026-12-05: it must ship as a
Windows `.exe`, not a page served by Pi-hole. This revision reflects that.

## Intent
Pi-hole stays the backend. Pi-Log is a desktop app: a nicer front end for it.
It shows what is being blocked right now, the query log, and percent blocked,
readable at a glance. It replaces nothing in Pi-hole; it only reads its API.

## Goals
- A single Windows `.exe` the user double-clicks. Nothing to install first (no Node, Python, Docker).
- Big, live percent-blocked readout plus total / blocked query counts.
- Live feed of domains being blocked right now (newest first).
- Query log: time, domain, client, status (blocked / allowed / cached), filterable and searchable.
- Top blocked domains and top clients.
- Queries-over-time chart, blocked vs allowed.
- A distinctive, intentional look (built with the frontend-design skill), not a generic admin panel.

## Non-goals
- No Pi-hole administration (no block/allow lists, settings, or enable/disable).
- No demo mode, no fake data shipped.
- No Pi-hole v5 / `api.php`. Target is the current v6 REST API.
- No installer, auto-update, macOS/Linux builds (the portable Windows exe only).

## Anti-goals
- Anything the user has to install or run alongside the exe.
- Leaving the Pi-hole password in plain text on disk.

## Constraints
- Pi-hole v6 API is session based: `POST /api/auth` returns a session ID (SID), sent as the `X-FTL-SID` header. Sessions expire, so the app re-logs-in on 401. If 2FA is on, login also needs a TOTP code.
- The app talks to Pi-hole over the LAN, so the API calls are made by the app's main process (no browser CORS limits).
- Pi-hole v6 serves HTTPS with a self-signed certificate by default. The app defaults to plain `http://pi.hole` (or the Pi's IP) and offers a per-host "trust this certificate" option for HTTPS.
- I cannot reach a Pi-hole from the build environment, and I cannot build a Windows exe locally, so neither the real-data behavior nor the final exe can be verified here (see Build).

## Approaches considered
1. Node server proxying the API: needs Node; wrong shape for an exe.
2. Python server: same problem.
3. Static page served by Pi-hole's own web server (chosen first, dropped): cannot be an exe.
4. **Chosen: Electron desktop app, packaged as a portable Windows exe.** The exe bundles its own runtime (so the user needs no Node). The UI is plain HTML/CSS/JS; Electron's main process makes the API calls. Trade-off: the exe is large (~80-100 MB).
5. Rejected: Tauri (needs a Rust/Windows toolchain, heavier to build) and .NET/WPF (rewrites the UI outside web tech, which is where the design work is best done).

## Design
- First run: a connect screen asks for the Pi-hole address (default `http://pi.hole`), password, and TOTP if needed. Address is saved. The password is saved only if the user ticks "remember me", and then only encrypted with Electron `safeStorage` (Windows' own credential protection).
- Main process: API client (login, re-login on 401, polling, error mapping); renderer gets data over IPC. Renderer has no network access, strict CSP, context isolation on, no Node in the renderer.
- Data (polled every few seconds, paused when the window is hidden): stats summary, recent queries, top blocked domains, top clients, history. Exact v6 endpoint names and response shapes are unverified from here and kept in one module so a mismatch is a one-file fix.
- UI: single window, responsive to resizing. Fonts and chart code bundled locally.
- Errors: unreachable Pi-hole, wrong password, expired session, and empty data each get a visible, honest state.

## Build
- Source in the repo; `npm run dist` runs electron-builder with a `portable` Windows target.
- Because I am on Linux, the exe is built by a GitHub Actions workflow on a Windows runner and uploaded as a downloadable artifact. I will push the workflow, but I can only confirm the run if the token allows workflow files; otherwise I will say so.
- On Linux here I can run unit tests (API client against a throwaway fake v6 API, not shipped) and check the UI in a browser. I cannot run the Windows exe.

## Decided by the user
- Pi-hole v6 (latest), no demo mode.
- It must be an exe.

## My calls (correct any)
- Windows portable exe via Electron, built on GitHub Actions.
- Address saved, password only if "remember me", encrypted.
- Visual direction left to the frontend-design step.

## Left to the builder
- Layout, typography, color, motion, chart implementation.
- Polling intervals, query-log columns and filters.

## Risks
- Endpoint names unverified until run against a real v6 instance.
- The Windows build is unverified until the Actions run succeeds and the user tries the exe. SmartScreen will warn on an unsigned exe.
