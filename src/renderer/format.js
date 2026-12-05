/** "23.5%". Anything that is not a finite number reads as 0.0%. */
export function pct(n) {
  return `${(Number.isFinite(n) ? n : 0).toFixed(1)}%`;
}

/** 999, 1.2k, 120k, 2.5M. */
export function compact(n) {
  const v = Number.isFinite(n) ? n : 0;
  const trim = (x) => String(Number.isInteger(x) || x >= 100 ? Math.round(x) : x.toFixed(1)).replace(/\.0$/, '');
  if (Math.abs(v) >= 1e6) return `${trim(v / 1e6)}M`;
  if (Math.abs(v) >= 1e3) return `${trim(v / 1e3)}k`;
  return String(Math.round(v));
}

/** "12s ago". `t` and `now` are epoch milliseconds. */
export function timeAgo(t, now) {
  const s = Math.floor((now - t) / 1000);
  if (!Number.isFinite(s) || s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Cut to `max` characters (counting whole characters) and add an ellipsis. */
export function clip(s, max) {
  const chars = Array.from(String(s ?? ''));
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}
