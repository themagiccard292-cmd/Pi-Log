import { h } from '../dom.js';
import { pct, compact, timeAgo, clip } from '../format.js';
import { renderChart } from '../chart.js';

const views = new WeakMap();
const FEED_ROWS = 12;
const LOG_ROWS = 100;

function build(root, ui, handlers) {
  const ref = {};
  const filterButtons = [['all', 'All'], ['blocked', 'Blocked'], ['allowed', 'Allowed']].map(([key, label]) =>
    h('button', { type: 'button', class: 'chipbtn', 'data-filter': key, onclick: () => { ui.filter = key; update(v); } }, label));
  ref.search = h('input', { type: 'search', class: 'search', 'data-testid': 'search', placeholder: 'Search domains or devices', 'aria-label': 'Search domains or devices',
    oninput: (e) => { ui.search = e.target.value; update(v); } });
  ref.search.value = ui.search ?? '';

  ref.percent = h('div', { class: 'hero-num', 'data-testid': 'percent' }, '—');
  ref.heroSub = h('p', { class: 'hero-sub' }, 'Waiting for the first data from your Pi-hole.');
  ref.gateFill = h('div', { class: 'gate-fill' });
  ref.fTotal = h('dd', {}, '—'); ref.fBlocked = h('dd', {}, '—'); ref.fList = h('dd', {}, '—'); ref.fClients = h('dd', {}, '—');
  ref.statusText = h('span', {}, 'Connecting');
  ref.status = h('div', { class: 'status', 'data-testid': 'status', role: 'status' }, h('span', { class: 'status-dot', 'aria-hidden': 'true' }), ref.statusText);
  ref.feed = h('ul', { class: 'feed', 'data-testid': 'feed' });
  ref.chart = h('div', { class: 'chart-host' });
  ref.topBlocked = h('ol', { class: 'bars bars-blocked' });
  ref.topClients = h('ol', { class: 'bars bars-clients' });
  ref.tbody = h('tbody');
  ref.notes = h('p', { class: 'notes', hidden: true });

  const fact = (label, dd) => h('div', {}, h('dt', {}, label), dd);
  const el = h('div', { class: 'dash', 'data-testid': 'dashboard' },
    h('header', { class: 'bar' },
      h('div', { class: 'brand' }, 'Pi-Log'),
      ref.status,
      h('button', { type: 'button', class: 'ghost', onclick: () => handlers.onDisconnect?.() }, 'Disconnect')),
    h('section', { class: 'hero', 'aria-label': 'Percent blocked' },
      ref.percent, ref.heroSub,
      h('div', { class: 'gate', 'aria-hidden': 'true' }, ref.gateFill),
      h('dl', { class: 'facts' },
        fact('Queries', ref.fTotal), fact('Blocked', ref.fBlocked), fact('On blocklist', ref.fList), fact('Active devices', ref.fClients))),
    h('section', { class: 'chart-sec' },
      h('div', { class: 'sec-head' },
        h('h2', {}, 'Queries over time'),
        h('div', { class: 'legend' },
          h('span', {}, h('i', { class: 'sw sw-blocked' }), 'Blocked'),
          h('span', {}, h('i', { class: 'sw sw-allowed' }), 'Allowed'))),
      ref.chart),
    h('section', { class: 'feed-sec' }, h('h2', {}, 'Blocked right now'), ref.feed),
    h('section', { class: 'tops-sec' },
      h('h2', {}, 'Most blocked'), ref.topBlocked,
      h('h2', { class: 'second' }, 'Busiest devices'), ref.topClients),
    h('section', { class: 'log-sec' },
      h('div', { class: 'sec-head' },
        h('h2', {}, 'Query log'),
        h('div', { class: 'controls' }, h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }, filterButtons), ref.search)),
      h('div', { class: 'scroll', 'data-testid': 'log' },
        h('table', {},
          h('thead', {}, h('tr', {},
            h('th', { class: 'c-time' }, 'Time'), h('th', { class: 'c-result' }, 'Result'), h('th', {}, 'Domain'),
            h('th', { class: 'c-device' }, 'Device'), h('th', { class: 'c-type' }, 'Type'))),
          ref.tbody))),
    ref.notes);

  root.replaceChildren(el);
  const v = { el, ref, ui, handlers, snapshot: null, seen: null, filterButtons, status: { state: 'connecting' } };
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = 0;
    new ResizeObserver(() => {
      const w = ref.chart.clientWidth;
      if (w !== lastW) { lastW = w; renderChart(ref.chart, v.snapshot?.history ?? []); }
    }).observe(ref.chart);
  }
  return v;
}

function swatch(kind) {
  return h('i', { class: `sw sw-${kind === 'blocked' ? 'blocked' : kind === 'allowed' ? 'allowed' : 'other'}`, 'aria-hidden': 'true' });
}
const resultLabel = (s) => (s === 'blocked' ? 'Blocked' : s === 'allowed' ? 'Allowed' : s === 'cached' ? 'Cached' : 'Other');

function bars(list, max, empty) {
  if (!list.length) return [h('li', { class: 'empty' }, empty)];
  return list.map((it) => h('li', {},
    h('div', { class: 'bar-row' }, h('span', { class: 'bar-name', title: it.label }, clip(it.label, 60)), h('span', { class: 'bar-count' }, it.count.toLocaleString())),
    h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', 'data-w': String(Math.round((it.count / max) * 100)) }))));
}
function applyWidths(list) {
  for (const f of list.querySelectorAll('.bar-fill')) f.style.width = `${f.dataset.w}%`;
}

function update(v) {
  const { ref, snapshot: s, ui } = v;
  v.filterButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === ui.filter)));
  if (!s) return;
  const now = Date.now();
  const sum = s.summary;

  ref.percent.textContent = pct(sum.percentBlocked);
  ref.gateFill.style.width = `${Math.min(100, Math.max(0, Number.isFinite(sum.percentBlocked) ? sum.percentBlocked : 0))}%`;
  ref.heroSub.textContent = sum.total > 0
    ? 'of DNS queries blocked in the last 24 hours'
    : 'No queries yet. Devices will show up here as soon as they use this Pi-hole.';
  const full = (n) => n.toLocaleString();
  ref.fTotal.textContent = compact(sum.total); ref.fTotal.title = full(sum.total);
  ref.fBlocked.textContent = compact(sum.blocked); ref.fBlocked.title = full(sum.blocked);
  ref.fList.textContent = compact(sum.domainsOnBlocklist); ref.fList.title = full(sum.domainsOnBlocklist);
  ref.fClients.textContent = String(sum.activeClients);

  // Live feed: newest blocked lookups; rows not seen in an earlier poll arrive with a short highlight.
  const blocked = s.queries.filter((q) => q.status === 'blocked').sort((a, b) => b.t - a.t).slice(0, FEED_ROWS);
  const firstPaint = v.seen === null;
  const seen = v.seen ?? new Set();
  ref.feed.replaceChildren(...(blocked.length
    ? blocked.map((q) => h('li', { class: !firstPaint && !seen.has(q.id) ? 'fresh' : '' },
        h('span', { class: 'feed-domain', title: q.domain }, clip(q.domain, 80)),
        h('span', { class: 'feed-meta' }, `${clip(q.client, 24)}, ${timeAgo(q.t, now)}`)))
    : [h('li', { class: 'empty' }, 'Nothing blocked yet. Blocked lookups appear here the moment they happen.')]));
  v.seen = new Set([...seen, ...s.queries.map((q) => q.id)]);

  renderChart(ref.chart, s.history);

  const maxB = Math.max(1, ...s.topBlocked.map((d) => d.count));
  ref.topBlocked.replaceChildren(...bars(s.topBlocked.map((d) => ({ label: d.domain, count: d.count })), maxB, 'No blocked domains yet.'));
  const maxC = Math.max(1, ...s.topClients.map((c) => c.count));
  ref.topClients.replaceChildren(...bars(s.topClients.map((c) => ({ label: c.name, count: c.count })), maxC, 'No devices have made queries yet.'));
  applyWidths(ref.topBlocked); applyWidths(ref.topClients);

  const needle = (ui.search ?? '').trim().toLowerCase();
  const rows = s.queries
    .filter((q) => ui.filter === 'all' || q.status === ui.filter)
    .filter((q) => !needle || q.domain.toLowerCase().includes(needle) || q.client.toLowerCase().includes(needle))
    .slice(0, LOG_ROWS);
  ref.tbody.replaceChildren(...(rows.length
    ? rows.map((q) => h('tr', {},
        h('td', { class: 'c-time', title: new Date(q.t).toLocaleString() }, timeAgo(q.t, now)),
        h('td', { class: 'c-result' }, swatch(q.status), resultLabel(q.status)),
        h('td', { class: 'c-domain', title: q.domain }, clip(q.domain, 120)),
        h('td', { class: 'c-device', title: q.client }, q.client),
        h('td', { class: 'c-type' }, q.type)))
    : [h('tr', {}, h('td', { colspan: '5', class: 'empty' }, s.queries.length ? 'No queries match this filter.' : 'No queries yet.'))]));

  ref.notes.hidden = !s.warnings.length;
  ref.notes.textContent = s.warnings.length
    ? `Some data didn't load (${s.warnings.map((w) => w.split(':')[0]).join(', ')}). Pi-Log may not match this Pi-hole's API version yet.`
    : '';
}

/** Builds the dashboard on first call, then updates it in place. `snapshot` may be null before the first poll. */
export function renderDashboard(root, snapshot, ui, handlers = {}) {
  let v = views.get(root);
  if (!v || !root.contains(v.el)) { v = build(root, ui, handlers); views.set(root, v); }
  v.ui = ui;
  v.handlers = handlers;
  if (snapshot) v.snapshot = snapshot;
  update(v);
  setStatus(root, v.status);
}

export function setStatus(root, status) {
  const v = views.get(root);
  if (!v) return;
  v.status = status;
  const text = status.state === 'live' ? 'Live'
    : status.state === 'retrying' ? `Retrying in ${Math.max(1, Math.round((status.retryInMs ?? 0) / 1000))}s`
    : 'Connecting';
  v.ref.statusText.textContent = text;
  v.ref.status.dataset.state = status.state;
  v.ref.status.title = status.state === 'retrying' ? (status.message ?? '') : '';
}
