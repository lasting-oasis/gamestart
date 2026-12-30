/* Long on Me: small shared helpers. Money is always whole cents. */
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = s => { const [a, b, c] = s.split('-').map(Number); return new Date(a, b - 1, c); };
  const shift = (s, k) => { const d = at(s); d.setDate(d.getDate() + k); return iso(d); };
  const days = (a, b) => Math.round((at(b) - at(a)) / 864e5);
  const util = {
    iso, at, shift, days,
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    /* 10775 -> "$107.75" */
    fmt: c => `$${(Math.abs(c) / 100).toFixed(2)}`,
    /* 125 -> "+$1.25", -50 -> "−$0.50", 0 -> "$0.00" */
    fmtSigned: c => (c > 0 ? '+' : c < 0 ? '\u2212' : '') + `$${(Math.abs(c) / 100).toFixed(2)}`,
    /* the game day: the calendar day that started before closeHour. 2:30 AM on Jan 2 is still Jan 1. */
    gameDay: (now = new Date(), closeHour = 3) => { const d = new Date(now.getTime()); if (d.getHours() < closeHour) d.setDate(d.getDate() - 1); return iso(d); },
    nice: s => at(s).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }),
    weekday: s => at(s).getDay(), /* 0 = Sunday */
    /* Monday that starts the week of s */
    weekStart: s => shift(s, -((at(s).getDay() + 6) % 7)),
    /* minutes -> cents: the page's own point tiers at 40 points to the dollar */
    value: min => (min <= 5 ? 25 : min <= 15 ? 50 : min <= 45 ? 100 : 150),
    len: m => (m < 60 ? m + ' min' : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m / 60 + ' h'),
  };
  root.LOM = root.LOM || {}; root.LOM.util = util;
  if (typeof module !== 'undefined') module.exports = util;
})(typeof globalThis !== 'undefined' ? globalThis : this);
