# Pi-Log: an improved Pi-hole dashboard (design)

## Intent
Pi-hole stays the backend. Pi-Log is a nicer front end for it: what is being
blocked right now, the query log, and percent blocked, readable at a glance.
It replaces nothing in Pi-hole; it only reads from its API.

## Goals
- Big, live percent-blocked readout plus total / blocked query counts.
- Live feed of domains being blocked right now (newest first).
- Query log: time, domain, client, status (blocked / allowed / cached), filterable and searchable.
- Top blocked domains and top clients.
- Queries-over-time chart showing blocked vs allowed.
- A distinctive, intentional look (built with the frontend-design skill), not a generic admin panel.

## Non-goals
- No Pi-hole administration (no block/allow lists, no settings, no enable/disable).
- No demo mode, no fake data shipped.
- No Pi-hole v5 / `api.php` support. Target is the current v6 REST API.
- No build step, no npm, no separate server process.

## Anti-goals
- Needing Node, Python, Docker or anything else installed.
- Storing the Pi-hole password anywhere persistent (not in files, not in localStorage).

## Constraints
- Pi-hole v6 API is session based: `POST /api/auth` returns a session ID (SID); sent as `X-FTL-SID` header or `sid` cookie/query. Sessions expire, so the page must handle 401 by asking for the password again. If 2FA is on, the login also needs a TOTP code.
- Pi-hole's own web server (FTL/Civetweb) serves the files, so the page and API are same-origin: no CORS, no proxy.
- FTL only serves files outside its admin home directory when `webserver.serve_all` is `true` (default is off), and it does not follow symlinks, so files must be copied, not linked.
- Files must live outside `admin/` so a Pi-hole web update does not overwrite them.
- I cannot reach a Pi-hole from the build environment, so I cannot verify against real data. First run on the user's Pi is the real test.

## Approaches considered
1. Node server proxying the API. Needs Node, which the user does not have.
2. Python stdlib server proxying the API. Needs a second process and Python; fine on a Pi, not elsewhere.
3. **Chosen (by the user): static page served by Pi-hole's own web server.** Nothing to install or keep running; trade-off is one config setting (`serve_all`) and some sensitivity to Pi-hole version changes in how it serves custom files.

## Design
- Plain HTML, CSS and ES modules, no dependencies fetched from the internet (fonts and chart code bundled locally, so it works on a LAN with no outside access, and Pi-hole may be blocking CDNs anyway).
- Files: `pilog/index.html`, `css/`, `js/` (api client, state/poller, views), `fonts/`.
- Install script `install.sh`, run on the Pi: reads the webroot with `pihole-FTL --config webserver.paths.webroot`, copies the app to `<webroot>/pilog/`, runs `pihole-FTL --config webserver.serve_all true`, prints the URL (`http://pi.hole/pilog/`). Idempotent; re-run to update.
- Auth: on load, try the API with the existing Pi-hole dashboard session; on 401 show a login screen (password, plus TOTP field if the API says 2FA is on). SID is kept in memory / sessionStorage only. Re-prompt on expiry.
- Data (polled every few seconds, paused when the tab is hidden): stats summary, recent queries, top blocked domains, top clients, history. Exact endpoint names and response shapes are to be confirmed against the user's own `http://pi.hole/api/docs` (not verifiable from here); the API client isolates them in one module so a mismatch is a one-file fix.
- Errors: unreachable API, 401, and empty data each get a visible, honest state, not a blank page.

## Decided by the user
- Approach 3 (serve from Pi-hole's own web server).
- Pi-hole v6 (latest), no demo mode.

## My calls (correct any)
- Path `/pilog/`; all assets bundled locally.
- Install via a small shell script rather than by-hand copying.
- Testing: a throwaway fake Pi-hole API used only to check the UI during the build, not shipped or committed.
- Visual direction left to the frontend-design step, within the goals above.

## Left to the builder
- Layout, typography, color, motion, chart implementation.
- Polling intervals, exact query-log columns and filters.
- Responsive behavior (usable on a phone, since it is a LAN dashboard).

## Risks
- `serve_all=true` exposes everything under the webroot on the LAN; fine for a home network, restrict with `webserver.acl` otherwise.
- A future Pi-hole release could change how custom files are served.
- Endpoint names are unverified until it runs against a real v6 instance.
