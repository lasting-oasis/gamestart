/* Long on Me: today's list. Pure: no DOM, no storage, no clock. The date always comes in as an argument. */
(function (root) {
  const util = (typeof module !== 'undefined' && module.exports && typeof require === 'function')
    ? require('./util.js') : root.LOM.util;

  const P_KEYS = ['w', 'u', 'ul', 'to', 'say', 'due', 'g', 'lv', 'in', 'pr', 'after', 'parts', 'small'];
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

  /* `pick` is what the player chose: {active, gone: project ids, off: task ids put aside}. Without one, the data block's active three. */
  const LOT = 3;          /* days a main move may lead the list before the page asks about it */
  const setOf = x => new Set(x || []);
  const normPick = (D, pick) => ({ active: setOf((pick && pick.active) || (D.game && D.game.active)), gone: setOf(pick && pick.gone), off: setOf(pick && pick.off) });

  /* A task forDay may deal: not done, not put aside, its turn has come, its project not let go,
     not on a paused or parked group (unless its own project is active), not moved to the Me side. */
  function allowed(D, isDone, pick) {
    const g = D.game || {}, off = new Set([...(g.paused || []), ...(g.parked || [])]), k = normPick(D, pick);
    return t => !isDone(t.id) && !(off.has(t.p) && !k.active.has(t.pr)) && !has(g.moved, t.id)
      && !k.off.has(t.id) && !k.gone.has(t.pr) && !(t.after && !isDone(t.after));
  }

  const projectsById = D => new Map((D.fams || []).flatMap(f => f.ps || []).filter(p => p.id).map(p => [p.id, p]));
  /* a project that is built, or nearly, and waits on the player */
  const nearDone = p => !!p && p.pc >= 80 && p.who === 'you';

  /* The main project move of each recent day, newest first. Rest days and days led by a Me move do not count. */
  function mains(recent) {
    const L = (Array.isArray(recent) ? recent : Object.keys(recent || {}).sort().map(k => recent[k])).filter(Boolean);
    return L.reverse().map(doc => ({ date: doc.date, m: !doc.rest && (doc.deal || []).find(m => m && m.cat && m.side !== 'M') })).filter(x => x.m).map(x => ({ id: x.m.id, date: x.date }));
  }
  /* open moves that led the list three days and are still open: they stop leading, and the page asks about them */
  function stuckIds(recent, isDone) {
    const n = new Map(); for (const x of mains(recent)) n.set(x.id, (n.get(x.id) || 0) + 1);
    return [...n].filter(([id, k]) => k >= LOT && !isDone(id)).map(x => x[0]);
  }
  /* yesterday's main move, when it is still open and has not led for three days */
  function carried(recent, isDone) {
    const x = mains(recent)[0];
    return x && !isDone(x.id) && !stuckIds(recent, isDone).includes(x.id) ? x : null;
  }

  /* The old page's rotation: the list starts `per` places later every day since D.start. */
  function rot(D, date, L, per) {
    const k = Math.max(0, util.days(D.start || date, date)), o = L.length ? (k * per) % L.length : 0;
    return [...L.slice(o), ...L.slice(0, o)];
  }

  const isDue = (t, date) => !!t.due && t.due <= util.shift(date, 1);

  /* Why a task comes when it does. Lower comes first: a first step the player wrote, yesterday's main move, due by tomorrow,
     a project one step from done, an active project, then everything else. */
  const TIERS = ['small', 'carry', 'due', 'near', 'active', 'next'];
  function tierOf(D, date, x) {
    const P = projectsById(D);
    return t => (t.small ? 'small' : x.carry && x.carry.id === t.id ? 'carry' : isDue(t, date) ? 'due'
      : nearDone(P.get(t.pr)) ? 'near' : x.pick.active.has(t.pr) ? 'active' : 'next');
  }

  /* In tier order, and inside a tier the rotation, with a move dealt on a recent day behind every move that was not,
     the latest last.
     Due moves go by date and keep coming back. A move that led for three days waits behind its own kind. */
  function order(D, date, L, per, ok, x) {
    const tier = tierOf(D, date, x), key = new Map();
    rot(D, date, L, per).filter(ok).forEach((t, i) => {
      const k = tier(t), stuck = x.stuck.includes(t.id) ? 1 : 0, due = k === 'due';
      key.set(t, [stuck && !due ? 9 : TIERS.indexOf(k), stuck, due ? t.due : '', due ? 0 : x.seen.get(t.id) || 0, i]);
    });
    return [...key.keys()].sort((a, b) => {
      const p = key.get(a), q = key.get(b);
      for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return p[i] < q[i] ? -1 : 1;
      return 0;
    });
  }

  function lists(D, date, isDone, recent, pick) {
    const T = D.tasks || [], ok = allowed(D, isDone, pick);
    const x = { pick: normPick(D, pick), seen: seenIds(recent), carry: carried(recent, isDone), stuck: stuckIds(recent, isDone) };
    const tier = tierOf(D, date, x);
    return {
      x,
      active: t => tier(t) === 'active', free: t => ['near', 'next'].includes(tier(t)),
      norm: order(D, date, T.filter(t => t.lv !== 'hard'), 3, ok, x),
      hard: order(D, date, T.filter(t => t.lv === 'hard'), 2, ok, x),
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

  function projects(size, norm, hard, x) {
    const out = [];
    /* what leads the list whatever the day's size, when it fits the size: the player's own first step, or yesterday's main move */
    const lead = [...norm, ...(size === 'free' ? hard : [])].filter(t => t.small || (x.carry && t.id === x.carry.id)).filter(t => size !== 'ten' || short(t));
    take(out, lead.sort((a, b) => (b.small ? 1 : 0) - (a.small ? 1 : 0)), 1);
    if (size === 'ten') {
      take(out, norm.filter(short), 2);
      take(out, byMin([...norm, ...hard]), 2);
    } else if (size === 'free') {
      if (!out.some(t => t.lv === 'hard')) take(out, hard, out.length + 1);
      take(out, norm, 3);
    } else take(out, norm, 3);
    /* one of the three is always from an active project, unless deadlines fill the day */
    if (size !== 'ten' && out.length === 3 && !out.some(x.active) && x.free(out[2])) {
      const two = out.slice(0, 2), t = take(two.slice(), norm.filter(x.active), 3)[2];
      if (t) out[2] = t;
    }
    /* a move that already led for three days is never the main one while another is dealt */
    const i = out.findIndex(t => !x.stuck.includes(t.id));
    if (i > 0) out.unshift(...out.splice(i, 1));
    return out;
  }

  /* ids dealt on the recent days, each with how lately: the higher, the later. Takes a list of day docs or an object of them by date. */
  function seenIds(recent) {
    const s = new Map(), L = Array.isArray(recent) ? recent : Object.keys(recent || {}).sort().map(k => recent[k]);
    L.forEach((doc, i) => { for (const m of (doc && doc.deal) || []) if (m && m.id) s.set(m.id, i + 1); });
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

  function forDay({ D, date, size, isDone, state, recent, pick }) {
    const cat = catalogue(D), done = isDone || never;
    const { norm, hard, x, active, free } = lists(D, date, done, recent, pick);
    const deal = [
      ...projects(size, norm, hard, { ...x, active, free }).map(t => t.id),
      ...meIds(D, date, size, cat),
    ].map(id => { const m = cat.get(id); return { id, side: m.side, v: m.v, cat: false }; });

    /* One main move, and it carries the catalyst: the first project move. Once the Me line has been still for two days it is
       the weekday's Me move, which can be done today. The keystone is asked about last night, so it leads only when nothing else can. */
    const key = D.me && D.me.keystone, at = f => deal.findIndex(f);
    let c = state && state.runM >= 2 ? at(m => m.side === 'M' && m.id !== key) : -1;
    if (c < 0 && state && state.runM >= 2) c = at(m => m.id === key);
    if (c < 0) c = at(m => m.side === 'P');
    if (c < 0) c = at(m => m.id === key);
    if (c < 0 && deal.length) c = 0;
    if (c >= 0) { deal[c].cat = true; if (deal[c].id !== key) deal.unshift(...deal.splice(c, 1)); }

    const count = s => deal.filter(m => m.side === s).length;
    return { deal, quota: { P: Math.min(2, count('P')), M: Math.min(1, count('M')) } };
  }

  function swap({ D, date, doc, id, isDone, pick, recent }) {
    if (!doc || (doc.swaps || 0) >= 1) return null;
    const dealt = doc.deal || [], old = dealt.find(m => m.id === id);
    if (!old || on(doc.done, id)) return null;
    const cat = catalogue(D), done = isDone || never;
    const used = i => dealt.some(m => m.id === i) || on(doc.done, i) || on(doc.extra, i);
    let from;
    if (old.side === 'M') from = meOrder(D, date, cat);
    else {
      const { norm, hard } = lists(D, date, done, recent, pick);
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

  function smallestFix({ D, isDone, doc, pick }) {
    const cat = catalogue(D), done = isDone || never;
    const open = ((doc && doc.deal) || [])
      .map(m => cat.get(m.id))
      .filter(m => m && !on(doc.done, m.id) && !(m.side === 'P' && done(m.id)));
    if (open.length)
      return open.sort((a, b) => (a.ask ? 1 : 0) - (b.ask ? 1 : 0) || a.min - b.min || (a.side === b.side ? 0 : a.side === 'P' ? -1 : 1))[0];   /* a move answered tomorrow morning is the last resort */
    const left = byMin((D.tasks || []).filter(allowed(D, done, pick)));
    return left.length ? cat.get(left[0].id) : null;
  }

  /* Why the main move was picked, as a kind and what it needs to be said: {k, date?, project?}. */
  function why({ D, date, id, isDone, recent, pick }) {
    const t = (D.tasks || []).find(x => x.id === id); if (!t) return { k: 'me' };
    const done = isDone || never, carry = carried(recent, done), k = tierOf(D, date, { pick: normPick(D, pick), carry })(t), p = projectsById(D).get(t.pr);
    return { k, ...(k === 'carry' ? { date: carry.date } : {}), ...(p ? { project: p.name } : {}) };
  }

  /* the move to ask about: it led the list for three days and is still open */
  function stuck({ D, isDone, recent, pick }) {
    const done = isDone || never, ok = allowed(D, done, pick), T = new Map((D.tasks || []).map(t => [t.id, t]));
    return stuckIds(recent, done).find(id => T.has(id) && ok(T.get(id)) && !T.get(id).small) || null;
  }

  const deal = { catalogue, forDay, swap, defaultSize, smallestFix, why, stuck, nearDone };
  root.LOM = root.LOM || {}; root.LOM.deal = deal;
  if (typeof module !== 'undefined') module.exports = deal;
})(typeof globalThis !== 'undefined' ? globalThis : this);
