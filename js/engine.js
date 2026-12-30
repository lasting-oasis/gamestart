/* Long on Me: the stock rules. Pure functions, whole cents, nothing stored.
   A port of ref/simulator.py (class Sim): same rules, same order of operations.
   The price is never saved. It is rebuilt every time from the day records. */
(function (root) {
  const SHORT = 75;      /* a move missing from the daily three, charged to its own line */
  const CAT = 50;        /* catalyst bonus */
  const SWEEP = 50;      /* clean sweep bonus, split evenly between the two lines */
  const BANK_MAX = 300;  /* most that a rejected candle can hold back */
  const DIP_MAX = 100;   /* most that buy the dip can win back */
  const NEAR = 50;       /* a new level is not drawn this close to an old one */
  const QUOTA = { P: 2, M: 1 };

  const initial = () => ({
    P: 5000, M: 5000, sup: [10000], res: [], ath: 10000, zero: 0, redRun: 0, slide: 0,
    dipUsed: false, runP: 0, runM: 0, bank: { P: 0, M: 0 }, halted: false,
  });

  const copy = s => ({ ...s, sup: [...s.sup], res: [...s.res], bank: { P: s.bank.P, M: s.bank.M } });
  const cents = v => Math.round(Number(v) || 0);
  const count = v => Math.max(0, Math.round(Number(v) || 0));
  const sideOf = m => (m.side === 'M' ? 'M' : 'P');
  const asc = (a, b) => a - b;

  /* Half the slide, to the nearest 5 cents, at most $1.00. A tie goes to the even step,
     as Python's round() does in the simulator. */
  function dipOf(slide) {
    const q = Math.floor(slide / 10), r = slide - q * 10;
    const steps = r > 5 ? q + 1 : r < 5 ? q : q % 2 ? q + 1 : q;
    return Math.min(DIP_MAX, steps * 5);
  }
  const dipDue = (state, n) => (state.slide > 0 && n > 0 && !state.dipUsed ? dipOf(state.slide) : 0);

  /* What the day's moves add up to, before any rule about levels. */
  function tally(day) {
    const unopened = day.kind === 'unopened';
    const deal = unopened ? [] : day.deal || [];
    const extras = unopened ? [] : day.extras || [];
    const q = (!unopened && day.quota) || QUOTA;
    const quota = { P: count(q.P ?? QUOTA.P), M: count(q.M ?? QUOTA.M) };
    const e = { P: 0, M: 0 }, cnt = { P: 0, M: 0 };
    let dealt = 0;
    for (const m of deal) {
      if (!m.done) continue;
      const k = sideOf(m);
      e[k] += cents(m.v) + (m.cat ? CAT : 0); cnt[k]++; dealt++;
    }
    for (const x of extras) { const k = sideOf(x); e[k] += cents(x.v); cnt[k]++; }
    return {
      e, n: dealt + extras.length, of: deal.length,
      short: { P: Math.max(0, quota.P - cnt.P), M: Math.max(0, quota.M - cnt.M) },
      sweep: deal.length >= 5 && dealt === deal.length,
    };
  }

  function closeDay(state, day) {
    const s = copy(state);
    const o = s.P + s.M;
    const ev = [];
    const flat = (kind, of) => ({
      candle: { date: day.date, kind, o, h: o, l: o, c: o, chg: 0, P: s.P, M: s.M, dP: 0, dM: 0, n: 0, of, ev },
      state: s,
    });

    /* Planned rest or sick: flat, and no counter moves. */
    if (day.kind === 'rest') { ev.push({ type: 'rest' }); return flat('rest', 0); }

    const t = tally(day);
    s.zero = t.n === 0 ? s.zero + 1 : 0;
    if (s.zero >= 3) {
      if (!s.halted) ev.push({ type: 'halt' });
      s.halted = true;
      return flat('halt', t.of);
    }
    if (s.halted && t.n > 0) { s.halted = false; ev.push({ type: 'resume' }); }

    const e = t.e;
    /* The day that would have been frozen: the first move starts trading again and the daily three is
       not charged, so one move never leaves the price lower than no move at all. (Not in the simulator.) */
    const restart = state.zero >= 2 && t.n > 0;
    const m = restart ? { P: 0, M: 0 } : { P: SHORT * t.short.P, M: SHORT * t.short.M };
    if (t.sweep) { e.P += SWEEP / 2; e.M += SWEEP / 2; }

    let dip = 0;
    if (s.slide > 0 && t.n > 0 && !s.dipUsed) {
      dip = dipOf(s.slide); s.dipUsed = true;
      if (dip > 0) ev.push({ type: 'dip', amt: dip });
    }
    /* A line is red when it nets a loss. Decided on the exact halves, before the dip is
       split into whole cents and before anything below trims or clamps the line. */
    const redP = 2 * (e.P - m.P) + dip < 0;
    const redM = 2 * (e.M - m.M) + dip < 0;
    e.P += Math.ceil(dip / 2); e.M += Math.floor(dip / 2);
    let dP = e.P - m.P, dM = e.M - m.M;

    const ok = !redP && !redM;
    if (ok && s.bank.P + s.bank.M > 0) {
      const b = s.bank.P + s.bank.M;
      dP += s.bank.P; dM += s.bank.M; e.P += s.bank.P; e.M += s.bank.M;
      s.bank = { P: 0, M: 0 };
      ev.push({ type: 'paid', amt: b });
    }

    const h = o + e.P + e.M;
    const raw = h - m.P - m.M;
    const l = Math.min(o, raw);
    let c = raw;
    const weak = redM ? 'M' : 'P';

    if (raw < o) {
      const floor = Math.min(o, Math.ceil(s.ath / 2));
      const below = s.sup.filter(x => x < o);
      if (below.length && raw < Math.max(...below)) {
        c = Math.max(...below);
        if (c >= floor) ev.push({ type: 'supportHeld', level: c });
      }
      c = Math.max(c, floor);
      if (s.sup.includes(o)) {
        ev.push({ type: 'supportBroke', level: o });
        s.sup = s.sup.filter(x => x !== o);
        if (s.res.every(x => Math.abs(o - x) >= NEAR)) s.res.push(o);
      }
      /* Trim both lines by the same share, in whole cents, so they still add up to the close. */
      const tot = c - o;
      const nP = Math.round((dP * tot) / (raw - o));
      dP = nP; dM = tot - nP;
      /* A fall from a green or flat day leaves that day's close behind as resistance. */
      if (state.redRun === 0 && s.res.concat(s.sup).every(x => Math.abs(o - x) >= NEAR)) s.res.push(o);
    } else if (raw > o && !ok) {
      const caps = s.res.filter(x => x >= o);
      if (s.ath >= o) caps.push(s.ath);
      if (caps.length && raw > Math.min(...caps)) {
        const L = Math.min(...caps);
        c = L;
        const held = Math.max(0, Math.min(raw - L, BANK_MAX - s.bank.P - s.bank.M));
        ev.push({ type: 'rejected', level: L, weak, held });
        if (redM) { dP = (c - o) - dM; s.bank.P += held; }
        else { dM = (c - o) - dP; s.bank.M += held; }
      }
    }

    /* A line never goes below 0. The other line then carries the whole close. */
    let P = s.P + dP, M = s.M + dM;
    if (P < 0) { P = 0; M = c; } else if (M < 0) { M = 0; P = c; }

    const crossed = s.res.filter(x => c > x).sort(asc);
    if (crossed.length) {
      s.res = s.res.filter(x => !(c > x));
      for (const x of crossed) { s.sup.push(x); ev.push({ type: 'breakout', level: x }); }
    }
    if (c > s.ath) {
      if (!crossed.length) ev.push({ type: 'newHigh' });
      s.ath = c;
    }
    if (c < o) { s.redRun += 1; s.slide += o - c; }
    else { s.redRun = 0; s.slide = 0; s.dipUsed = false; }
    s.runP = redP ? s.runP + 1 : 0;
    s.runM = redM ? s.runM + 1 : 0;

    /* One alert per slide: the second red close in a row, unless a line already raised it
       on the first one. A line raises it only while the price has not. */
    if (s.redRun === 2) {
      if (state.runP !== 2 && state.runM !== 2) ev.push({ type: 'alert', line: 'price' });
    } else if (s.redRun < 2) {
      if (s.runM === 2) ev.push({ type: 'alert', line: 'M' });
      else if (s.runP === 2) ev.push({ type: 'alert', line: 'P' });
    }
    if (t.sweep) ev.unshift({ type: 'sweep' });

    s.res.sort(asc); s.sup.sort(asc);
    const candle = {
      date: day.date, kind: day.kind || 'normal', o, h, l, c, chg: c - o,
      P, M, dP: P - s.P, dM: M - s.M, n: t.n, of: t.of, ev,
    };
    s.P = P; s.M = M;
    return { candle, state: s };
  }

  function run(days) {
    let state = initial();
    const candles = [];
    for (const day of days || []) {
      const r = closeDay(state, day);
      candles.push(r.candle); state = r.state;
    }
    return { candles, state };
  }

  /* Today so far. The price shows what has been earned; the two closes show what tonight would make of it. */
  function live(state, day) {
    const o = state.P + state.M;
    if (day.kind === 'rest') return { o, price: o, earned: 0, stopHere: o, finishAll: o, shortP: 0, shortM: 0 };
    const t = tally(day);
    const earned = t.e.P + t.e.M + dipDue(state, t.n);
    const restart = state.zero >= 2 && t.n > 0;   /* see closeDay: nothing is charged on the day trading starts again */
    const all = { ...day, deal: (day.deal || []).map(m => ({ ...m, done: true })) };
    return {
      o, price: o + earned, earned,
      stopHere: closeDay(state, day).candle.c,
      finishAll: closeDay(state, all).candle.c,
      shortP: restart ? 0 : t.short.P, shortM: restart ? 0 : t.short.M,
    };
  }

  /* Simple average of the last n closes, in whole cents, from the nth candle on. */
  function sma(candles, n) {
    const out = [];
    if (!(n >= 1)) return out;
    let sum = 0;
    for (let i = 0; i < candles.length; i++) {
      sum += candles[i].c;
      if (i >= n) sum -= candles[i - n].c;
      if (i >= n - 1) out.push({ date: candles[i].date, value: Math.round(sum / n) });
    }
    return out;
  }

  const engine = { initial, closeDay, run, live, sma };
  root.LOM = root.LOM || {}; root.LOM.engine = engine;
  if (typeof module !== 'undefined' && module.exports) module.exports = engine;
})(typeof globalThis !== 'undefined' ? globalThis : this);
