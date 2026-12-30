/* Long on Me: today's list. Pure: no DOM, no storage, no clock. The date always comes in as an argument. */
(function (root) {
  const util = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
    ? require('./util.js') : root.LOM.util;

  const P_KEYS = ['w', 'u', 'ul', 'to', 'say', 'due', 'g', 'lv', 'in'];
  const M_KEYS = ['w', 'u', 'ul', 'to', 'say', 'n', 'ask'];
  const copy = (from, keys, into) => { for (const k of keys) if (from[k] !== undefined) into[k] = from[k]; return into; };
  const has = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);
  const on = (o, k) => has(o, k) && !!o[k];   /* a saved doc entry that is set */
  const never = () => false;

  /* Every project task and every Me move in one shape, by id. */
  function catalogue(D) {
    const cat = new Map();
    for (const t of D.tasks || [])
      cat.set(t.id, copy(t, P_KEYS, { id: t.id, side: 'P', t: t.t, min: t.min, v: util.value(t.min), s: t.s, p: t.p }));
    for (const a of (D.me && D.me.areas) || [])
      for (const m of a.moves || [])
        cat.set(m.id, copy(m, M_KEYS, { id: m.id, side: 'M', t: m.t, min: m.min || 0, v: m.v, s: 'care', p: a.t, area: a.id, g: a.id }));
    return cat;
  }

  /* ---- project moves ---- */

  /* A task forDay may deal: not done, not on a paused or parked project, not moved to the Me side. */
  function allowed(D, isDone) {
    const g = D.game || {}, off = new Set([...(g.paused || []), ...(g.parked || [])]);
    return t => !isDone(t.id) && !off.has(t.p) && !has(g.moved, t.id);
  }

  /* The old page's rotation: the list starts `per` places later every day since D.start. */
  function rot(D, date, L, per) {
    const k = Math.max(0, util.days(D.start || date, date)), o = L.length ? (k * per) % L.length : 0;
    return [...L.slice(o), ...L.slice(0, o)];
  }

  const isDue = (t, date) => !!t.due && t.due <= util.shift(date, 1);

  /* Due by tomorrow first (earliest first), then the rotation. A move dealt on a recent day
     waits behind every move that was not, unless it is due: those come back until done. */
  function order(D, date, L, per, ok, seen) {
    const R = rot(D, date, L, per).filter(ok);
    const due = R.filter(t => isDue(t, date)).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
    const rest = R.filter(t => !isDue(t, date));
    return [...due, ...rest.filter(t => !seen.has(t.id)), ...rest.filter(t => seen.has(t.id))];
  }

  function lists(D, date, isDone, seen) {
    const T = D.tasks || [], ok = allowed(D, isDone);
    return {
      norm: order(D, date, T.filter(t => t.lv !== 'hard'), 3, ok, seen),
      hard: order(D, date, T.filter(t => t.lv === 'hard'), 2, ok, seen),
    };
  }

  const byMin = L => L.slice().sort((a, b) => a.min - b.min);
  const short = t => t.min <= 5;

  /* Add from `from` until `out` holds n. A part is never dealt on the same day as the whole it belongs to. */
  function take(out, from, n) {
    for (const t of from) {
      if (out.length >= n) break;
      if (out.includes(t) || out.some(o => o.id === t.in || o.in === t.id)) continue;
      out.push(t);
    }
    return out;
  }

  function projects(size, norm, hard) {
    const out = [];
    if (size === 'ten') {
      take(out, norm.filter(short), 2);
      take(out, byMin([...norm, ...hard]), 2);
    } else if (size === 'free') {
      take(out, hard, 1);
      take(out, norm, 3);
    } else take(out, norm, 3);
    return out;
  }

  /* ids dealt on the recent days. Takes a list of day docs or an object of them by date. */
  function seenIds(recent) {
    const s = new Set();
    for (const doc of Array.isArray(recent) ? recent : Object.values(recent || {}))
      for (const m of (doc && doc.deal) || []) if (m && m.id) s.add(m.id);
    return s;
  }

  /* ---- Me moves ---- */

  /* The weekday's Me move. When it is the keystone, the next weekday's takes its place. */
  function weekdayMe(D, date, cat) {
    const me = D.me || {}, R = me.rotation || {}, wd = util.weekday(date);
    for (let i = 0; i < 7; i++) {
      const id = R[(wd + i) % 7];
      if (id && id !== me.keystone && cat.has(id)) return id;
    }
    return null;
  }

  function meIds(D, date, size, cat) {
    const key = D.me && D.me.keystone, out = [];
    if (key && cat.has(key)) out.push(key);
    if (size !== 'ten') { const r = weekdayMe(D, date, cat); if (r) out.push(r); }
    return out;
  }

  /* Every Me move in the order a day would reach for it: keystone, the weekday's, the coming weekdays', then the rest. */
  function meOrder(D, date, cat) {
    const me = D.me || {}, R = me.rotation || {}, wd = util.weekday(date), ids = [me.keystone];
    for (let i = 0; i < 7; i++) ids.push(R[(wd + i) % 7]);
    for (const a of me.areas || []) for (const m of a.moves || []) ids.push(m.id);
    return [...new Set(ids)].filter(id => id && cat.has(id) && cat.get(id).side === 'M').map(id => cat.get(id));
  }

  /* ---- the interface ---- */

  function forDay({ D, date, size, isDone, state, recent }) {
    const cat = catalogue(D), done = isDone || never;
    const { norm, hard } = lists(D, date, done, seenIds(recent));
    const deal = [
      ...projects(size, norm, hard).map(t => t.id),
      ...meIds(D, date, size, cat),
    ].map(id => { const m = cat.get(id); return { id, side: m.side, v: m.v, cat: false }; });

    /* One catalyst: the first project move, or the keystone once Me has been red two days. */
    const key = D.me && D.me.keystone, at = f => deal.findIndex(f);
    let c = state && state.runM >= 2 ? at(m => m.id === key) : -1;
    if (c < 0) c = at(m => m.side === 'P');
    if (c < 0) c = at(m => m.id === key);
    if (c < 0 && deal.length) c = 0;
    if (c >= 0) deal[c].cat = true;

    const count = s => deal.filter(m => m.side === s).length;
    return { deal, quota: { P: Math.min(2, count('P')), M: Math.min(1, count('M')) } };
  }

  function swap({ D, date, doc, id, isDone }) {
    if (!doc || (doc.swaps || 0) >= 1) return null;
    const dealt = doc.deal || [], old = dealt.find(m => m.id === id);
    if (!old || on(doc.done, id)) return null;
    const cat = catalogue(D), done = isDone || never;
    const used = i => dealt.some(m => m.id === i) || on(doc.done, i) || on(doc.extra, i);
    let from;
    if (old.side === 'M') from = meOrder(D, date, cat);
    else {
      const { norm, hard } = lists(D, date, done, new Set());
      const first = doc.size === 'ten' ? [...norm.filter(short), ...byMin(norm.filter(t => !short(t)))] : norm;
      const stay = dealt.filter(m => m.id !== id).map(m => cat.get(m.id)).filter(Boolean);
      const wasHard = (cat.get(id) || {}).lv === 'hard';
      from = (wasHard ? [...hard, ...first] : [...first, ...hard])
        .filter(t => !stay.some(o => o.id === t.in || o.in === t.id))
        .map(t => cat.get(t.id));
    }
    const hit = from.find(m => !used(m.id) && m.v >= old.v);
    return hit ? { id: hit.id, side: hit.side, v: hit.v, cat: !!old.cat } : null;
  }

  function defaultSize(date, settings) {
    const wd = util.weekday(date);
    return settings && settings.workdaysTen && wd >= 1 && wd <= 5 ? 'ten' : 'normal';
  }

  function smallestFix({ D, isDone, doc }) {
    const cat = catalogue(D), done = isDone || never;
    const open = ((doc && doc.deal) || [])
      .map(m => cat.get(m.id))
      .filter(m => m && !on(doc.done, m.id) && !(m.side === 'P' && done(m.id)));
    if (open.length)
      return open.sort((a, b) => (a.ask ? 1 : 0) - (b.ask ? 1 : 0) || a.min - b.min || (a.side === b.side ? 0 : a.side === 'P' ? -1 : 1))[0];   /* a move answered tomorrow morning is the last resort */
    const left = byMin((D.tasks || []).filter(allowed(D, done)));
    return left.length ? cat.get(left[0].id) : null;
  }

  const deal = { catalogue, forDay, swap, defaultSize, smallestFix };
  root.LOM = root.LOM || {}; root.LOM.deal = deal;
  if (typeof module !== 'undefined') module.exports = deal;
})(typeof globalThis !== 'undefined' ? globalThis : this);
