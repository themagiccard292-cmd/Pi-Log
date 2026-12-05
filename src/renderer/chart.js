import { h, svg } from './dom.js';
import { compact } from './format.js';

const M = { l: 44, r: 66, t: 14, b: 28 };
const HEIGHT = 290;

function niceMax(v) {
  const pow = 10 ** Math.floor(Math.log10(Math.max(v, 1)));
  for (const m of [1, 2, 5, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Blocked vs allowed queries over time: two lines, hover crosshair, a table for screen readers. */
export function renderChart(host, history) {
  host.replaceChildren();
  if (!history.length) {
    host.append(h('p', { class: 'empty' }, 'No history yet. The chart fills in as queries come through.'));
    return;
  }
  const rows = history.map((p) => ({ t: p.t, blocked: p.blocked, allowed: Math.max(0, p.total - p.blocked) }));
  const W = Math.max(host.clientWidth, 300);
  const pw = W - M.l - M.r;
  const ph = HEIGHT - M.t - M.b;
  const maxY = niceMax(Math.max(1, ...rows.flatMap((r) => [r.blocked, r.allowed])));
  const t0 = rows[0].t;
  const t1 = rows[rows.length - 1].t;
  const x = (t) => (t1 === t0 ? M.l + pw / 2 : M.l + (pw * (t - t0)) / (t1 - t0));
  const y = (v) => M.t + ph * (1 - v / maxY);
  const line = (key) => rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.t).toFixed(1)} ${y(r[key]).toFixed(1)}`).join('');

  const last = rows[rows.length - 1];
  let yB = y(last.blocked);
  let yA = y(last.allowed);
  if (Math.abs(yB - yA) < 14) { if (yB <= yA) yB -= 7; else yA -= 7; }

  const ticks = [0, maxY / 2, maxY];
  const timeTicks = [0, 1 / 3, 2 / 3, 1].map((f) => t0 + (t1 - t0) * f);
  const cross = svg('line', { class: 'cross', y1: M.t, y2: M.t + ph, visibility: 'hidden' });
  const dotB = svg('circle', { class: 'dot dot-blocked', r: 4, visibility: 'hidden' });
  const dotA = svg('circle', { class: 'dot dot-allowed', r: 4, visibility: 'hidden' });
  const overlay = svg('rect', { class: 'overlay', x: M.l, y: M.t, width: pw, height: ph });

  const chart = svg('svg', { viewBox: `0 0 ${W} ${HEIGHT}`, width: '100%', height: HEIGHT, role: 'img',
    'aria-label': `Queries over time. Latest interval: ${last.blocked} blocked, ${last.allowed} allowed.` },
    svg('defs', {}, svg('pattern', { id: 'pl-hatch', width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
      svg('rect', { class: 'hatch-bg', width: 8, height: 8 }), svg('rect', { class: 'hatch-bar', width: 4, height: 8 }))),
    ticks.map((v) => svg('g', {},
      svg('line', { class: 'grid', x1: M.l, x2: M.l + pw, y1: y(v), y2: y(v) }),
      svg('text', { class: 'tick', x: M.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, compact(v)))),
    timeTicks.map((t, i) => svg('text', { class: 'tick', x: x(t), y: HEIGHT - 8, 'text-anchor': i === 0 ? 'start' : i === 3 ? 'end' : 'middle' }, clock(t))),
    rows.length > 1 && svg('path', { class: 'area-blocked', d: `${line('blocked')}L${x(t1).toFixed(1)} ${y(0)}L${x(t0).toFixed(1)} ${y(0)}Z` }),
    rows.length > 1 && svg('path', { class: 'line line-allowed', d: line('allowed') }),
    rows.length > 1 && svg('path', { class: 'line line-blocked', d: line('blocked') }),
    rows.length === 1 && svg('circle', { class: 'dot dot-allowed', r: 4, cx: x(last.t), cy: y(last.allowed) }),
    rows.length === 1 && svg('circle', { class: 'dot dot-blocked', r: 4, cx: x(last.t), cy: y(last.blocked) }),
    svg('text', { class: 'direct direct-blocked', x: x(last.t) + 10, y: yB + 4 }, 'Blocked'),
    svg('text', { class: 'direct direct-allowed', x: x(last.t) + 10, y: yA + 4 }, 'Allowed'),
    cross, dotB, dotA, overlay);

  const tipTime = h('div', { class: 'tip-time' });
  const tipB = h('div', {}, h('span', { class: 'sw sw-blocked' }), h('span', {}));
  const tipA = h('div', {}, h('span', { class: 'sw sw-allowed' }), h('span', {}));
  const tip = h('div', { class: 'tip', hidden: true }, tipTime, tipB, tipA);

  overlay.addEventListener('pointermove', (e) => {
    const box = chart.getBoundingClientRect();
    const px = ((e.clientX - box.left) * W) / box.width;
    let best = 0;
    rows.forEach((r, i) => { if (Math.abs(x(r.t) - px) < Math.abs(x(rows[best].t) - px)) best = i; });
    const r = rows[best];
    cross.setAttribute('x1', x(r.t)); cross.setAttribute('x2', x(r.t));
    dotB.setAttribute('cx', x(r.t)); dotB.setAttribute('cy', y(r.blocked));
    dotA.setAttribute('cx', x(r.t)); dotA.setAttribute('cy', y(r.allowed));
    for (const el of [cross, dotB, dotA]) el.setAttribute('visibility', 'visible');
    tipTime.textContent = clock(r.t);
    tipB.lastChild.textContent = `Blocked ${r.blocked.toLocaleString()}`;
    tipA.lastChild.textContent = `Allowed ${r.allowed.toLocaleString()}`;
    tip.hidden = false;
    const left = (x(r.t) / W) * box.width;
    tip.style.left = `${Math.min(Math.max(left + 12, 0), box.width - 150)}px`;
  });
  overlay.addEventListener('pointerleave', () => {
    for (const el of [cross, dotB, dotA]) el.setAttribute('visibility', 'hidden');
    tip.hidden = true;
  });

  const table = h('table', {},
    h('caption', {}, 'Queries per interval'),
    h('thead', {}, h('tr', {}, h('th', {}, 'Time'), h('th', {}, 'Blocked'), h('th', {}, 'Allowed'))),
    h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, clock(r.t)), h('td', {}, String(r.blocked)), h('td', {}, String(r.allowed))))));

  host.append(chart, tip, h('div', { class: 'sr-only' }, table));
}
