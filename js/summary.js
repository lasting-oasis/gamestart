/* Long on Me: what the next closes would be if nothing more were done.
   The page saves this small record so the morning alert can be decided without opening the page.
   Pure: LOM.summary.build(M, n) -> null before the opening day, else
   { today, price, lastClose, ahead:[{date, close, chg, red, alert:'price'|null, halt}], fix:{t,min}|null }
   alert = the second empty day in a row: one more freezes the price */
(function (root) {
  const dep = n => (root.LOM && root.LOM[n]) || (typeof require === 'function' ? require('./' + n + '.js') : null);
  function build(M, n) {
    if (!M || M.preMarket) return null;
    const engine = dep('engine'), util = dep('util'), dealer = dep('deal');
    const plan = (M.settings && M.settings.plan) || {};
    let state = M.run.state; const ahead = [];
    for (let k = 0; k < (n || 7); k++) {
      const date = util.shift(M.today, k);
      const day = k === 0 ? M.engineToday
        : { date, kind: plan[date] && plan[date].rest === 'planned' ? 'rest' : 'unopened', deal: [], extras: [], quota: { P: 2, M: 1 } };
      const r = engine.closeDay(state, day); state = r.state; const c = r.candle;
      const al = c.ev.find(e => e.type === 'alert');
      ahead.push({ date, close: c.c, chg: c.chg, red: c.chg < 0, alert: al ? al.line : null, halt: c.kind === 'halt' });
    }
    const last = M.candles[M.candles.length - 1];
    const f = dealer.smallestFix({ D: M.src.D, isDone: M.isDone, doc: M.doc || { deal: [], done: {}, extra: {} }, pick: M.pick });
    return { today: M.today, price: M.price, lastClose: last ? last.c : 10000, ahead, fix: f ? { t: f.t, min: f.min } : null };
  }
  const summary = { build };
  root.LOM = root.LOM || {}; root.LOM.summary = summary;
  if (typeof module !== 'undefined') module.exports = summary;
})(typeof globalThis !== 'undefined' ? globalThis : this);
