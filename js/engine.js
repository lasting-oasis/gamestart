/* Long on Me: the stock rules. Pure functions, whole cents, nothing stored.
   The price is never saved. It is rebuilt every time from the day records.
   Four rules (since opening day, January 1, 2027):
   1. a finished move pays its amount and the day keeps all of it;
   2. the daily three (two project moves and one Me move) adds 50 cents;
   3. a day with nothing done costs 75 cents, and the third one in a row freezes the price;
   4. the first move after an empty day adds 50 cents. */
(function (root) {
  const CAT = 50;                 /* catalyst bonus */
  const THREE = 50;               /* daily three, split evenly between the two lines */
  const BACK = 50;                /* first move after an empty day, split the same way */
  const EMPTY = { P: 50, M: 25 }; /* a day with nothing done: 75 cents, two parts to Projects and one to Me */
  const QUOTA = { P: 2, M: 1 };

  /* zero = empty days in a row. runM = counted days in a row without a Me move. ath = the highest close. */
  const initial = () => ({ P: 5000, M: 5000, ath: 10000, zero: 0, runM: 0, halted: false });

  const cents = v => Math.round(Number(v) || 0);
  const count = v => Math.max(0, Math.round(Number(v) || 0));
  const sideOf = m => (m.side === 'M' ? 'M' : 'P');

  /* What the day's moves add up to. */
  function tally(day) {
    const unopened = day.kind === 'unopened';
    const deal = unopened ? [] : day.deal || [], extras = unopened ? [] : day.extras || [];
    const q = (!unopened && day.quota) || QUOTA;
    const quota = { P: count(q.P ?? QUOTA.P), M: count(q.M ?? QUOTA.M) };
    const e = { P: 0, M: 0 }, cnt = { P: 0, M: 0 };
    for (const m of deal) if (m.done) { const k = sideOf(m); e[k] += cents(m.v) + (m.cat ? CAT : 0); cnt[k]++; }
    for (const x of extras) { const k = sideOf(x); e[k] += cents(x.v); cnt[k]++; }
    const short = { P: Math.max(0, quota.P - cnt.P), M: Math.max(0, quota.M - cnt.M) }, n = cnt.P + cnt.M;
    return { e, n, cnt, of: deal.length, short, three: n > 0 && !short.P && !short.M };
  }

  function closeDay(state, day) {
    const s = { ...state }, o = s.P + s.M, ev = [];
    const flat = (kind, of) => ({ candle: { date: day.date, kind, o, h: o, l: o, c: o, chg: 0, P: s.P, M: s.M, dP: 0, dM: 0, n: 0, of, ev }, state: s });

    /* Planned rest or sick: flat, and no counter moves. */
    if (day.kind === 'rest') { ev.push({ type: 'rest' }); return flat('rest', 0); }

    const t = tally(day);
    s.zero = t.n ? 0 : s.zero + 1;
    s.runM = t.cnt.M ? 0 : s.runM + 1;
    if (s.zero >= 3) {
      if (!s.halted) ev.push({ type: 'halt' });
      s.halted = true;
      return flat('halt', t.of);
    }

    let dP, dM;
    if (t.n) {
      if (s.halted) { s.halted = false; ev.push({ type: 'resume' }); }
      dP = t.e.P; dM = t.e.M;
      if (t.three) { dP += THREE / 2; dM += THREE / 2; ev.push({ type: 'three', amt: THREE }); }
      if (state.zero > 0) { dP += BACK / 2; dM += BACK / 2; ev.push({ type: 'back', amt: BACK }); }
    } else {
      /* never below half the highest close, and never a line below zero */
      const cost = Math.min(EMPTY.P + EMPTY.M, Math.max(0, o - Math.ceil(s.ath / 2)));
      let cP = Math.min(s.P, Math.round(cost * EMPTY.P / (EMPTY.P + EMPTY.M))), cM = Math.min(s.M, cost - cP);
      cP = Math.min(s.P, cost - cM);
      dP = -cP; dM = -cM;
      ev.push({ type: 'empty', amt: cP + cM });
      /* one more empty day freezes the price: the morning alert goes out on this one */
      if (s.zero === 2) ev.push({ type: 'alert', line: 'price' });
    }

    s.P += dP || 0; s.M += dM || 0;
    const c = s.P + s.M;
    if (c > s.ath) { if (o < s.ath) ev.push({ type: 'newHigh', level: s.ath }); s.ath = c; }
    return {
      candle: { date: day.date, kind: day.kind || 'normal', o, h: Math.max(o, c), l: Math.min(o, c), c, chg: c - o, P: s.P, M: s.M, dP: dP || 0, dM: dM || 0, n: t.n, of: t.of, ev },
      state: s,
    };
  }

  function run(days) {
    let state = initial();
    const candles = [];
    for (const day of days || []) { const r = closeDay(state, day); candles.push(r.candle); state = r.state; }
    return { candles, state };
  }

  /* Today so far. What has been earned is already kept, so once a move is done the price is also tonight's close.
     stopHere = tonight if nothing more is done, three = tonight with the daily three, finishAll = with every dealt move. */
  function live(state, day) {
    const o = state.P + state.M;
    if (day.kind === 'rest') return { o, price: o, earned: 0, dP: 0, dM: 0, stopHere: o, three: o, finishAll: o, threeDone: false, shortP: 0, shortM: 0, back: 0 };
    const t = tally(day), now = closeDay(state, day).candle, deal = day.deal || [];
    const need = { ...t.short };
    const upTo = deal.map(m => { const k = sideOf(m); return !m.done && need[k] > 0 ? (need[k]--, { ...m, done: true }) : m; });
    return {
      o, price: t.n ? now.c : o, earned: t.n ? now.chg : 0, dP: t.n ? now.dP : 0, dM: t.n ? now.dM : 0,
      stopHere: now.c,
      three: closeDay(state, { ...day, deal: upTo }).candle.c,
      finishAll: closeDay(state, { ...day, deal: deal.map(m => ({ ...m, done: true })) }).candle.c,
      threeDone: t.three, shortP: t.short.P, shortM: t.short.M,
      back: state.zero > 0 && !t.n ? BACK : 0,   /* waiting for the first move */
    };
  }

  const engine = { initial, closeDay, run, live, CAT, THREE, BACK, EMPTY: EMPTY.P + EMPTY.M };
  root.LOM = root.LOM || {}; root.LOM.engine = engine;
  if (typeof module !== 'undefined' && module.exports) module.exports = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
