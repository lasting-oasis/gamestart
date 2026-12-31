/* Long on Me: everything worked out from the data block and the saved docs, and the write actions.
   Pure: no DOM, no storage, no clock of its own. The clock comes in as `now`. Money is whole cents. */
(function (root) {
  const dep = name => (root.LOM && root.LOM[name]) || (typeof require === 'function' ? require('./' + name + '.js') : undefined);

  const SIZES = ['ten', 'normal', 'free'];
  const QUOTA = { P: 2, M: 1 };
  /* skills: the old page's five, plus one for the Me line */
  const SK = {
    people: ['Talking to people', 'Texts, calls and sit-downs'],
    decide: ['Making the call', 'Yes, no, or let it go'],
    eye: ['Sharp eye', 'Watching, testing, spotting what\u2019s off'],
    launch: ['Getting it live', 'Links, settings and releases'],
    sell: ['Selling your work', 'Prices, owners and customers'],
    care: ['Looking after yourself', 'Sleep, food, movement, people, mind'],
  };
  const pts = t => (t.min <= 5 ? 10 : t.min <= 15 ? 20 : t.min <= 45 ? 40 : 60);
  const need = n => 5 * n * (n + 1);
  const lvl = x => { let n = 0; while (x >= need(n + 1)) n++; return n; };

  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const count = o => Object.keys(o).length;
  const same = (a, b) => {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
  };

  /* a saved day doc, with every field present. Always a deep copy. */
  const normDoc = d => ({
    size: SIZES.includes(d.size) ? d.size : 'normal',
    rest: d.rest === 'planned' || d.rest === 'sick' ? d.rest : false,
    deal: (Array.isArray(d.deal) ? d.deal : []).filter(x => x && x.id).map(x => ({ id: x.id, side: x.side === 'M' ? 'M' : 'P', v: +x.v || 0, cat: !!x.cat })),
    quota: isObj(d.quota) ? { P: +d.quota.P || 0, M: +d.quota.M || 0 } : { ...QUOTA },
    done: isObj(d.done) ? { ...d.done } : {},
    extra: Object.fromEntries(Object.entries(isObj(d.extra) ? d.extra : {}).filter(([, x]) => isObj(x)).map(([k, x]) => [k, { side: x.side === 'M' ? 'M' : 'P', v: +x.v || 0, at: x.at }])),
    swaps: +d.swaps || 0,
  });
  /* the settings doc, with every field present */
  const normSet = s => ({ ...s, lightsOut: typeof s.lightsOut === 'string' ? s.lightsOut : '', workdaysTen: !!s.workdaysTen, open: isDate(s.open) ? s.open : '', plan: isObj(s.plan) ? s.plan : {} });

  function build({ D, ticks, goals, days, settings, now }) {
    const util = dep('util'), engine = dep('engine'), deal = dep('deal');
    ticks = ticks || {}; goals = goals || {}; days = days || {};
    const rawSet = (settings && settings.game) || {}, S = normSet(rawSet), game = D.game || {};
    const today = util.gameDay(now, game.closeHour ?? 3);
    const open = S.open || game.open;
    const preMarket = today < open;

    /* what can be ticked: project tasks, goal milestones with points of their own, Me moves */
    const cat = deal.catalogue(D);
    const tasks = new Map(D.tasks.map(t => [t.id, t])), byId = i => tasks.get(i);
    const areas = (D.me && D.me.areas) || [];
    const me = new Map(areas.flatMap(a => a.moves.map(m => [m.id, { ...m, area: a.id }])));
    const stones = new Map(D.goals.flatMap(g => g.ms.filter(m => m[2]).map(m => [m[0], { id: m[0], side: 'P', t: m[1], min: 0, v: Math.round(m[3] * 2.5), s: m[2], p: g.t, g: g.id, ms: true }])));
    const kindOf = id => (me.has(id) ? 'me' : tasks.has(id) ? 'task' : stones.has(id) ? 'ms' : null);
    const move = id => cat.get(id) || stones.get(id) || (me.has(id) ? { ...me.get(id), side: 'M', s: 'care' } : tasks.has(id) ? { ...byId(id), side: 'P', v: util.value(byId(id).min) } : null);

    /* the old page, unchanged: done and when for project tasks and milestones */
    const isDone = i => (ticks[i] ? !!ticks[i].done : !!byId(i)?.done) || (!!byId(i)?.in && !!ticks[byId(i).in]?.done);
    const when = i => (ticks[i]?.done ? ticks[i].day : byId(i)?.done || ticks[byId(i)?.in]?.day);
    const GO = () => D.goals.map(g => {
      const m = goals[g.id];
      return { ...g, ...(m?.t ? { t: m.t, by: m.by, ...(typeof m.y === 'string' ? { y: m.y } : {}) } : {}), gone: !!m?.gone };
    });

    /* days as the engine sees them */
    const planned = d => S.plan[d]?.rest === 'planned';
    const restOf = d => (days[d] ? normDoc(days[d]).rest : planned(d) ? 'planned' : false);
    const engineDay = (date, saved) => {
      if (!saved) return { date, kind: planned(date) ? 'rest' : 'unopened', deal: [], extras: [], quota: { ...QUOTA } };
      const d = normDoc(saved);
      return {
        date, kind: d.rest ? 'rest' : d.size,
        deal: d.deal.map(x => ({ side: x.side, v: x.v, cat: x.cat, done: !!d.done[x.id] })),
        extras: Object.values(d.extra).map(x => ({ side: x.side, v: x.v })),
        quota: d.quota,
      };
    };
    const past = [];
    for (let d = open; d < today; d = util.shift(d, 1)) past.push(engineDay(d, days[d]));
    const run = engine.run(past), state = run.state;
    const doc = days[today] ? normDoc(days[today]) : null;
    const rest = restOf(today);
    const engineToday = preMarket ? null : engineDay(today, days[today]);
    const live = preMarket || rest ? null : engine.live(state, engineToday);
    const didToday = doc ? count(doc.done) + count(doc.extra) : 0;
    const dealt = doc ? doc.deal.map(x => ({ ...(move(x.id) || { id: x.id, t: x.id, min: 0 }), side: x.side, v: x.v, cat: x.cat, done: !!doc.done[x.id] })) : [];
    const recent = [];
    for (let k = 7; k >= 1; k--) { const d = util.shift(today, -k); if (days[d]) recent.push({ ...normDoc(days[d]), date: d }); }

    const price = state.P + state.M;
    /* planned rest days: two a week, Monday to Sunday */
    const restLeftFor = date => {
      const w = util.weekStart(date); let used = 0;
      for (let k = 0; k < 7; k++) { const d = util.shift(w, k); if (d >= open && restOf(d) === 'planned') used++; }
      return Math.max(0, 2 - used);
    };

    /* coming back: the last counted day was empty and nothing is done yet today. `repair` is the empty day, at most
       three days back, that a rest day can still cover. `fix` is a small move to start with. */
    let back = null;
    if (!preMarket && !rest && !didToday && state.zero > 0) {
      let repair = null, lastEmpty = null;
      for (let k = 1, d = util.shift(today, -1); d >= open && k <= 60; k++, d = util.shift(d, -1)) {
        if (restOf(d)) continue;
        if (engineDay(d, days[d]).kind !== 'unopened' && days[d] && count(normDoc(days[d]).done) + count(normDoc(days[d]).extra)) break;
        lastEmpty = lastEmpty || d;
        if (!repair && k <= 3 && restLeftFor(d) > 0) repair = d;
      }
      back = { days: state.zero, lastEmpty, repair, frozen: state.halted, pays: engine.BACK, fix: deal.smallestFix({ D, isDone, doc: doc || normDoc({}) }) || null };
    }

    /* skills, levels, streak, badges: worked out from real ticks, nothing stored */
    const ITEM = {};
    D.tasks.forEach(t => { ITEM[t.id] = { s: t.s, p: pts(t), hard: t.lv === 'hard' }; });
    D.goals.forEach(g => g.ms.forEach(m => { if (m[2]) ITEM[m[0]] = { s: m[2], p: m[3] }; }));
    me.forEach(m => { ITEM[m.id] = { s: 'care', p: m.v / 2.5 }; });
    const real = i => (ticks[i] ? !!ticks[i].done : !!byId(i)?.done);
    const wins = () => {
      const W = Object.keys(ITEM).filter(i => !me.has(i) && real(i)).map(i => ({ i, d: ticks[i]?.day || byId(i)?.done }));
      Object.keys(days).sort().forEach(d => {
        const x = days[d]; if (!isObj(x) || !isDate(d)) return;
        new Set([...Object.keys(isObj(x.done) ? x.done : {}), ...Object.keys(isObj(x.extra) ? x.extra : {})]).forEach(i => { if (me.has(i)) W.push({ i, d }); });
      });
      return W;
    };
    /* the days between two wins, leaving out planned rest and sick days: those never break a run */
    let restDays = null, memo = null;
    const gap = (a, b, upTo) => {
      restDays = restDays || [...new Set([...Object.keys(days), ...Object.keys(S.plan)])].filter(d => isDate(d) && restOf(d));
      return util.days(a, b) - restDays.filter(d => d > a && (upTo ? d <= b : d < b)).length;
    };
    const stat = () => {
      if (memo) return memo;
      const W = wins(), xp = Object.fromEntries(Object.keys(SK).map(k => [k, 0]));
      W.forEach(w => { const m = ITEM[w.i]; if (m.s in xp) xp[m.s] += m.p; });
      const A = [...new Set(W.map(w => w.d).filter(isDate))].sort();
      let streak = 0, best = 0;
      A.forEach((d, i) => { streak = i && gap(A[i - 1], d) <= 3 ? streak + 1 : 1; best = Math.max(best, streak); });
      const lastWin = A[A.length - 1];
      if (!lastWin || gap(lastWin, today, true) > 3) streak = 0;
      const per = {}; W.forEach(w => { per[w.d] = (per[w.d] || 0) + 1; });
      const lv = Object.values(xp).map(lvl);
      return (memo = {
        W, xp, run: streak, best, last: lastWin, per, lv, all: lv.reduce((a, b) => a + b, 0),
        bd: [
          ['First one done', W.length > 0], ['Three in one day', Object.values(per).some(n => n >= 3)], ['A three-day run', best >= 3],
          ['First hard job', W.some(w => ITEM[w.i].hard)], ['Ten finished', W.length >= 10], ['Every skill started', lv.every(n => n > 0)],
          ['A seven-day run', best >= 7], ['A skill at level 4', lv.some(n => n >= 4)],
          ['A whole goal reached', D.goals.some(g => g.ms.every(m => isDone(m[0])))],
        ],
      });
    };

    /* this month's count for one Me area */
    const meCount = areaId => {
      const a = areas.find(x => x.id === areaId); if (!a) return { n: 0, target: 0, unit: '' };
      const month = today.slice(0, 7); let n = 0;
      Object.keys(days).forEach(d => {
        if (d.slice(0, 7) !== month || !isObj(days[d])) return;
        const x = normDoc(days[d]);
        a.moves.forEach(m => { if (x.done[m.id] || x.extra[m.id]) n += m.n || 0; });
      });
      return { n, target: a.goal?.n || 0, unit: a.goal?.unit || '' };
    };
    const areaBars = () => {
      const all = D.fams.flatMap(f => f.ps), near = all.filter(p => p.pc >= 80).length;
      return [
        { id: 'projects', label: 'Projects', note: `${near} of ${all.length} near done`, pct: all.length ? Math.round(near / all.length * 100) : 0 },
        ...areas.map(a => { const c = meCount(a.id); return { id: a.id, label: a.t, note: `${c.n} of ${c.target}`, pct: c.target ? Math.min(100, Math.round(c.n / c.target * 100)) : 0 }; }),
      ];
    };

    return {
      today, open, preMarket, now, cat, move, kindOf, isDone, when,
      goals: GO, goal: i => GO().find(g => g.id === i && !g.gone),
      doc, dealt, run, live, candles: run.candles, back, status: preMarket ? 'premarket' : rest ? 'rest' : state.halted && !didToday ? 'halted' : 'open',
      stat, meCount, restLeft: restLeftFor(today), restLeftFor, areaBars,
      /* extras the screens find handy */
      SK, item: i => ITEM[i] || null, price: live ? live.price : price, settings: S, tomorrow: util.shift(today, 1),
      engineToday, recent, doneToday: i => !!doc && !!(doc.done[i] || doc.extra[i]),
      meExtraUsed: !!doc && Object.values(doc.extra).some(x => x.side === 'M'),
      src: { D, ticks, goals, days, settings: rawSet },
    };
  }

  /* ---- actions: each returns the writes [{col,id,doc}], every doc whole. Nothing is saved here. ---- */
  const changed = (M, writes) => writes.filter(w => !same(w.doc, w.col === 'settings' ? M.src.settings : M.src[w.col][w.id]));
  const dealFor = (M, size) => {
    const r = dep('deal').forDay({ D: M.src.D, date: M.today, size, isDone: M.isDone, state: M.run.state, recent: M.recent });
    return normDoc({ deal: r.deal, quota: r.quota });
  };
  /* today's doc as it is first made. `rest` given overrides the plan. */
  const fresh = (M, size, rest) => {
    const plan = M.settings.plan[M.today] || {};
    size = SIZES.includes(size) ? size : SIZES.includes(plan.size) ? plan.size : dep('deal').defaultSize(M.today, M.settings);
    rest = rest || (plan.rest === 'planned' ? 'planned' : false);
    const d = rest ? { deal: [], quota: { P: 0, M: 0 } } : dealFor(M, size);
    return { size, rest, deal: d.deal, quota: d.quota, done: {}, extra: {}, swaps: 0 };
  };
  const ticked = d => count(d.done) + count(d.extra) > 0;
  const setDoc = (M, patch) => ({ ...normSet(M.src.settings), ...patch });

  const actions = {
    openDay(M) {
      if (M.preMarket || M.doc) return [];
      return [{ col: 'days', id: M.today, doc: fresh(M) }];
    },

    tick(M, id) {
      const kind = M.kindOf(id); if (!kind) return [];
      const at = M.now.toISOString(), day = M.today, ticks = M.src.ticks, w = [];
      const doc = M.preMarket ? null : M.doc ? normDoc(M.doc) : fresh(M);
      const dealt = !!doc && doc.deal.some(x => x.id === id);
      const put = (i, done) => w.push({ col: 'ticks', id: i, doc: { done, day, at } });
      if (kind === 'me') {
        if (!doc) return [];
        const was = dealt ? doc.done[id] : doc.extra[id]?.at, on = dealt ? !doc.done[id] : !doc.extra[id];
        if (on && !dealt && Object.values(doc.extra).some(x => x.side === 'M')) return [];
        if (dealt) { if (on) doc.done[id] = at; else delete doc.done[id]; } else if (on) doc.extra[id] = { side: 'M', v: M.move(id).v, at }; else delete doc.extra[id];
        /* a Me move that replaced a project task finishes that task the first time (cooking one dish) */
        Object.entries(M.src.D.game?.moved || {}).forEach(([task, to]) => {
          if (to !== id || M.kindOf(task) !== 'task') return;
          if (on && !M.isDone(task)) put(task, true);
          else if (!on && ticks[task]?.done && was && ticks[task].at === was) put(task, false);
        });
      } else {
        const on = dealt ? !doc.done[id] : !M.isDone(id);
        put(id, on);
        if (doc && dealt) { if (on) doc.done[id] = at; else delete doc.done[id]; } else if (doc && on) doc.extra[id] = { side: 'P', v: M.move(id).v, at }; else if (doc) delete doc.extra[id];
      }
      if (doc) w.push({ col: 'days', id: day, doc });
      return changed(M, w);
    },

    setSize(M, size) {
      if (M.preMarket || !SIZES.includes(size)) return [];
      if (!M.doc) return [{ col: 'days', id: M.today, doc: fresh(M, size) }];
      if (M.doc.rest || M.doc.size === size || ticked(M.doc)) return [];
      const d = dealFor(M, size);
      return changed(M, [{ col: 'days', id: M.today, doc: { ...normDoc(M.doc), size, deal: d.deal, quota: d.quota } }]);
    },

    swap(M, id) {
      if (M.preMarket || !M.doc || M.doc.rest) return [];
      const doc = normDoc(M.doc), i = doc.deal.findIndex(x => x.id === id);
      if (i < 0 || doc.done[id] || doc.swaps >= 1) return [];
      const r = dep('deal').swap({ D: M.src.D, date: M.today, doc: normDoc(M.doc), id, isDone: M.isDone });
      if (!r || !r.id || doc.deal.some(x => x.id === r.id)) return [];
      doc.deal[i] = { id: r.id, side: r.side === 'M' ? 'M' : 'P', v: +r.v || 0, cat: !!r.cat };
      doc.swaps += 1;
      return [{ col: 'days', id: M.today, doc }];
    },

    planTomorrow(M, p) {
      p = p || {};
      const t = M.tomorrow, plan = { ...M.settings.plan }, cur = { ...(plan[t] || {}) };
      if (p.size !== undefined) { if (SIZES.includes(p.size)) cur.size = p.size; else if (!p.size) delete cur.size; else return []; }
      if (p.rest !== undefined) {
        if (p.rest === 'planned') { if (cur.rest !== 'planned' && M.restLeftFor(t) <= 0) return []; cur.rest = 'planned'; }
        else if (!p.rest) delete cur.rest; else return [];
      }
      if (count(cur)) plan[t] = cur; else delete plan[t];
      if (same(plan, M.settings.plan)) return [];
      return [{ col: 'settings', id: 'game', doc: setDoc(M, { plan }) }];
    },

    sickDay(M) {
      if (M.preMarket) return [];
      if (!M.doc) return M.status === 'rest' ? [] : [{ col: 'days', id: M.today, doc: fresh(M, null, 'sick') }];
      if (M.doc.rest || ticked(M.doc)) return [];
      return [{ col: 'days', id: M.today, doc: { ...normDoc(M.doc), rest: 'sick' } }];
    },

    /* a rest day used after the fact, on the empty day the page offers. It counts toward the two a week. */
    restAfter(M) {
      const d = M.back && M.back.repair; if (!d) return [];
      const doc = M.src.days[d] ? normDoc(M.src.days[d]) : normDoc({ quota: { P: 0, M: 0 } });
      return [{ col: 'days', id: d, doc: { ...doc, rest: 'planned' } }];
    },

    setSetting(M, key, value) {
      if (typeof key !== 'string' || !key) return [];
      let v = value;
      if (key === 'workdaysTen') v = !!value;
      else if (key === 'open') { v = value || ''; if (v && !isDate(v)) return []; }
      else if (key === 'lightsOut') { v = value || ''; if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return []; }
      else if (key === 'plan' && !isObj(value)) return [];
      if (same(M.settings[key], v)) return [];
      return [{ col: 'settings', id: 'game', doc: setDoc(M, { [key]: v }) }];
    },

    setGoal(M, id, v) {
      const g = M.goals().find(x => x.id === id); if (!g) return [];
      v = v || {};
      const str = x => String(x ?? '').trim(), y = v.y ?? g.y;
      const doc = { t: str(v.t ?? g.t), by: str(v.by ?? g.by), ...(y === undefined || y === null ? {} : { y: str(y) }), gone: !!(v.gone ?? g.gone) };
      if (!doc.t) return [];
      return changed(M, [{ col: 'goals', id, doc }]);
    },
  };

  const model = { build, actions, SK, pts, need, lvl };
  root.LOM = root.LOM || {}; root.LOM.model = model;
  if (typeof module !== 'undefined') module.exports = model;
})(typeof globalThis !== 'undefined' ? globalThis : this);
