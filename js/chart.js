/* Long on Me: the candle chart, on Lightweight Charts v5 (global `LightweightCharts`).
   Money comes in as whole cents; the chart's axis shows dollars.
   LOM.chart.mount(el) -> { update, resize, destroy }. The chart and its series are made once and reused. */
(function (root) {
  'use strict';

  const COL = {
    bg: '#0a2f3b', grid: '#1d4350', text: '#a9c3c8', white: '#ffffff',
    up: '#37c978', down: '#ff5a47', flat: '#6f8f97',
    ma7: '#ffce3a', ma30: 'rgba(255,255,255,.85)', res: '#ff8f80', sup: '#5fe0a0',
  };
  const FONT = 'Outfit, "Avenir Next", "Segoe UI", system-ui, sans-serif';
  /* n = candles shown, min = slots kept on screen while the history is still short (so one candle is not a wall) */
  const RANGES = {
    W: { n: 7, weekly: false, min: 7, name: 'the last 7 days' },
    M: { n: 31, weekly: false, min: 10, name: 'the last 31 days' },
    Q: { n: 13, weekly: true, min: 8, name: 'the last 13 weeks' },
    Y: { n: 52, weekly: true, min: 12, name: 'the last 52 weeks' },
  };
  /* event labels, most important first. `above` = the side of the candle tried first. */
  const MARKS = [
    { type: 'breakout', text: 'Breakout', above: false },
    { type: 'halt', text: 'Halt', above: false },
    { type: 'rejected', text: 'Rejected', above: true },
    { type: 'alert', text: 'Alert', above: false },
  ];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const START = 10000; /* the price before the first candle: $100.00 */

  const isFlat = k => k === 'rest' || k === 'halt';
  const dollars = c => c / 100;
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
  const shift = (s, k) => { const d = at(s); d.setDate(d.getDate() + k); return iso(d); };
  const weekStart = s => shift(s, -((at(s).getDay() + 6) % 7));
  const money = c => `$${(Math.abs(c) / 100).toFixed(2)}`;

  /* history + today's live candle, one row per calendar day, in cents */
  function dailyRows(candles, live) {
    const rows = candles.map(c => ({ date: c.date, end: c.date, kind: c.kind, o: c.o, h: c.h, l: c.l, c: c.c, ev: c.ev || [], live: false }));
    if (live) {
      const last = rows[rows.length - 1];
      const row = liveRow(live);
      if (!last || live.date > last.date) rows.push(row);
      else if (live.date === last.date) rows[rows.length - 1] = row;
    }
    return rows;
  }
  function liveRow(live) {
    const o = live.o, c = live.c;
    return { date: live.date, end: live.date, kind: 'normal', o, c, h: Math.max(live.h, o, c), l: Math.min(live.l, o, c), ev: [], live: true };
  }
  /* Monday-start weeks. A week of nothing but rest or halt days stays a flat grey bar. */
  function weeklyRows(rows) {
    const out = [];
    for (const r of rows) {
      const wk = weekStart(r.date);
      let w = out[out.length - 1];
      if (!w || w.date !== wk) {
        w = { date: wk, end: r.date, kind: 'flatweek', o: r.o, h: r.h, l: r.l, c: r.c, ev: [], live: false, halt: false, week: true };
        out.push(w);
      }
      w.end = r.date; w.c = r.c; w.h = Math.max(w.h, r.h); w.l = Math.min(w.l, r.l);
      if (!isFlat(r.kind)) w.kind = 'normal';
      if (r.kind === 'halt') w.halt = true;
      if (r.live) w.live = true;
      if (r.ev.length) w.ev = w.ev.concat(r.ev);
    }
    for (const w of out) if (w.kind === 'flatweek') w.kind = w.halt ? 'halt' : 'rest';
    return out;
  }
  /* simple average of the last n closes at each day, keyed by date (cents, not rounded) */
  function smaMap(rows, n) {
    const m = new Map(); let sum = 0;
    for (let i = 0; i < rows.length; i++) {
      sum += rows[i].c;
      if (i >= n) sum -= rows[i - n].c;
      if (i >= n - 1) m.set(rows[i].date, sum / n);
    }
    return m;
  }
  function lastSma(rows, n) {
    if (rows.length < n) return null;
    let sum = 0;
    for (let i = rows.length - n; i < rows.length; i++) sum += rows[i].c;
    return sum / n;
  }
  /* cheap fingerprint of the history, so update() can tell "only the live candle moved" from "the past changed" */
  function fingerprint(cs) {
    let h = cs.length | 0;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      h = (Math.imul(h, 31) + c.o) | 0; h = (Math.imul(h, 31) + c.h) | 0;
      h = (Math.imul(h, 31) + c.l) | 0; h = (Math.imul(h, 31) + c.c) | 0;
      const k = c.kind || '';
      for (let j = 0; j < k.length; j++) h = (Math.imul(h, 31) + k.charCodeAt(j)) | 0;
      if (c.ev) for (const e of c.ev) h = (Math.imul(h, 31) + (e && e.type ? e.type.length * 131 + e.type.charCodeAt(0) : 0)) | 0;
    }
    return cs.length ? `${cs.length}:${cs[0].date}:${cs[cs.length - 1].date}:${h}` : '0';
  }
  function bar(r) {
    const col = isFlat(r.kind) ? COL.flat : r.c >= r.o ? COL.up : COL.down;
    return { time: r.date, open: dollars(r.o), high: dollars(r.h), low: dollars(r.l), close: dollars(r.c), color: col, wickColor: col, borderColor: r.live ? COL.white : col };
  }
  /* at most two resistance and two support lines: the ones nearest to the price */
  function pickLevels(levels, price) {
    const near = (list, n) => [...new Set((list || []).filter(Number.isFinite))].sort((a, b) => Math.abs(a - price) - Math.abs(b - price)).slice(0, n);
    return { res: near(levels && levels.res, 2), sup: near(levels && levels.sup, 2) };
  }
  /* the width the library gives a candle body, in bitmap pixels (same arithmetic as its candlestick renderer) */
  function bodyWidth(spacing, ratio) {
    if (spacing >= 2.5 && spacing <= 4) return Math.floor(3 * ratio);
    const coeff = 1 - 0.2 * Math.atan(Math.max(4, spacing) - 4) / (Math.PI * 0.5);
    const w = Math.min(Math.floor(spacing * coeff * ratio), Math.floor(spacing * ratio));
    return Math.max(Math.floor(ratio), w);
  }
  function dateParts(time) {
    if (typeof time === 'string') { const d = at(time); return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), wd: d.getDay() }; }
    if (typeof time === 'number') { const d = new Date(time * 1000); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay() }; }
    const d = new Date(time.year, time.month - 1, time.day); return { y: time.year, m: time.month - 1, d: time.day, wd: d.getDay() };
  }

  function mount(el) {
    const LWC = root.LightweightCharts;
    if (!LWC) throw new Error('LOM.chart: the Lightweight Charts script is not loaded');
    if (!el) throw new Error('LOM.chart.mount needs an element');

    /* st.rows = the candles on screen (cents). st.all = every day incl. the live one. */
    const st = { w: 0, h: 0, big: false, narrow: true, range: 'M', rows: [], all: [], sig: null, liveSig: '', lvSig: '', scale: [], axis: [], ticks: [], mask: '', lines: [], scaleTags: [], labels: [], last: null, dead: false, touching: false, hideTimer: 0, fontFlip: false };

    /* The wrapper takes the size the page's CSS gives `el`. The library's own element sits inside it, absolutely placed, so it can never push the page wider. */
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;touch-action:pan-y pinch-zoom;';
    wrap.className = 'lom-chart';
    wrap.setAttribute('role', 'group'); /* the label below says what the picture shows; the library's own link inside stays reachable */
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;';
    const tip = document.createElement('div');
    tip.className = 'lom-chart-tip';
    tip.style.cssText = `position:absolute;left:8px;top:6px;z-index:3;pointer-events:none;padding:2px 7px;border-radius:6px;background:rgba(4,33,42,.88);color:#fff;font:600 12px/1.4 ${FONT};white-space:nowrap;`;
    tip.hidden = true;
    wrap.append(host, tip);
    el.appendChild(wrap);

    const chart = LWC.createChart(host, {
      width: Math.max(1, wrap.clientWidth), height: Math.max(1, wrap.clientHeight),
      layout: { background: { type: LWC.ColorType.Solid, color: COL.bg }, textColor: COL.text, fontFamily: FONT, fontSize: 11, attributionLogo: true },
      grid: { vertLines: { visible: false }, horzLines: { color: COL.grid } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.1 }, entireTextOnly: true },
      timeScale: {
        borderVisible: false, lockVisibleTimeRangeOnResize: true, allowBoldLabels: false,
        tickMarkFormatter: (time, type) => {
          const p = dateParts(time);
          if (type === LWC.TickMarkType.Year && st.range === 'Y') return String(p.y);
          if (st.range === 'W') return `${DAYS[p.wd]} ${p.d}`;
          if (st.range === 'Y' && type === LWC.TickMarkType.Month) return MONTHS[p.m];
          return `${MONTHS[p.m]} ${p.d}`;
        },
      },
      crosshair: {
        mode: LWC.CrosshairMode.Magnet,
        vertLine: { color: 'rgba(255,255,255,.4)', width: 1, style: LWC.LineStyle.Dashed, labelVisible: false },
        horzLine: { color: 'rgba(255,255,255,.4)', width: 1, style: LWC.LineStyle.Dashed, labelBackgroundColor: COL.grid },
      },
      /* The window is fixed to W, M, Q or Y. With every drag turned off, a finger moving up or down over the chart scrolls the page. */
      handleScroll: { mouseWheel: false, pressedMouseMove: false, horzTouchDrag: false, vertTouchDrag: false },
      handleScale: { mouseWheel: false, pinch: false, axisPressedMouseMove: false, axisDoubleClickReset: false },
      kineticScroll: { touch: false, mouse: false },
      hoveredSeriesOnTop: false, /* the average lines stay in front of the candles under the pointer */
      localization: {
        priceFormatter: p => p.toFixed(2),
        /* whole dollars when every tick is whole; a tick that would sit under a price label is left blank, as in the drawing */
        tickmarksPriceFormatter: ps => {
          const whole = ps.every(p => Math.abs(p - Math.round(p)) < 1e-6);
          st.ticks = ps.slice(); st.mask = tickMask();
          return ps.map((p, i) => (st.mask[i] === '1' ? '' : whole ? String(Math.round(p)) : p.toFixed(2)));
        },
      },
    });

    /* Keep the scale at least $4 tall, and stretch it to a nearby support or resistance line so the player sees what is close. */
    const autoscale = base => {
      const b = base();
      if (!b || !b.priceRange) return b;
      let lo = b.priceRange.minValue, hi = b.priceRange.maxValue;
      for (const v of st.scale) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (hi - lo < 4) { const mid = (hi + lo) / 2; lo = mid - 2; hi = mid + 2; }
      return { priceRange: { minValue: lo, maxValue: hi }, margins: b.margins };
    };
    const price = { type: 'price', precision: 2, minMove: 0.01 };
    const quiet = { priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: price };
    const candle = chart.addSeries(LWC.CandlestickSeries, {
      upColor: COL.up, downColor: COL.down, wickUpColor: COL.up, wickDownColor: COL.down, borderUpColor: COL.up, borderDownColor: COL.down,
      borderVisible: true, priceLineVisible: false, lastValueVisible: true, priceFormat: price, autoscaleInfoProvider: autoscale,
    });
    const ma30 = chart.addSeries(LWC.LineSeries, { ...quiet, color: COL.ma30, lineWidth: 1, lineStyle: LWC.LineStyle.Dashed });
    const ma7 = chart.addSeries(LWC.LineSeries, { ...quiet, color: COL.ma7, lineWidth: 2 });
    /* shown only before the first candle: one flat line at $100.00 */
    const flat = chart.addSeries(LWC.LineSeries, { ...quiet, color: COL.text, lineWidth: 2, lastValueVisible: true, autoscaleInfoProvider: autoscale });
    const scaleOf = () => (st.rows.length ? candle : flat);
    /* Where the price labels end up on the scale. The library keeps today's label in place and stacks the level labels away from it, above and below. */
    function labelYs() {
      const s = scaleOf(), box = (st.big ? 13 : 11) + 5;
      const ys = st.axis.map(v => s.priceToCoordinate(v));
      const anchor = ys[0], rest = ys.slice(1).filter(y => y !== null);
      if (anchor === null || anchor === undefined) return rest;
      const out = [anchor];
      let lim = anchor - box;
      for (const y of rest.filter(q => q <= anchor).sort((p, q) => q - p)) { const at = Math.min(y, lim); out.push(at); lim = at - box; }
      lim = anchor + box;
      for (const y of rest.filter(q => q > anchor).sort((p, q) => p - q)) { const at = Math.max(y, lim); out.push(at); lim = at + box; }
      return out;
    }
    /* which of the scale's ticks are too close to a price label ('1') */
    function tickMask() {
      const s = scaleOf(), gap = st.big ? 17.5 : 14.5; /* half a label box plus half a line of text */
      const ys = labelYs();
      return st.ticks.map(p => { const y = s.priceToCoordinate(p); return y !== null && ys.some(q => Math.abs(q - y) < gap) ? '1' : '0'; }).join('');
    }
    /* the library keeps its tick labels until the scale changes; ask for new ones when a label has moved onto or off a tick */
    function refreshTicks() { if (st.ticks.length && tickMask() !== st.mask) chart.applyOptions({ localization: { tickmarksPriceFormatter: chart.options().localization.tickmarksPriceFormatter } }); }

    /* What the library cannot draw by itself, painted over the candles on every frame:
       a visible tick for flat rest and halt days (a zero-height candle is a hairline), a white frame around today's candle
       with a dotted lead to its label on the price scale, and the event labels. The library's own markers cannot keep
       their text off each other or inside the pane, so the labels are placed here: most important first, on the free side of the candle. */
    const overlay = (() => {
      const hit = (a, b) => a.x < b.x + b.w + 6 && a.x + a.w + 6 > b.x && a.y < b.y + b.h && a.y + a.h > b.y; /* 6px of air between labels on one line */
      function paint({ context: ctx, horizontalPixelRatio: hr, verticalPixelRatio: vr, bitmapSize }) {
        const ts = chart.timeScale(), rows = st.rows;
        const x0 = ts.logicalToCoordinate(0), x1 = ts.logicalToCoordinate(1);
        if (!rows.length || x0 === null || x1 === null) return;
        const spacing = x1 - x0, bw = bodyWidth(spacing, hr), W = bitmapSize.width / hr, H = bitmapSize.height / vr;
        const y = c => candle.priceToCoordinate(dollars(c));
        const geo = rows.map((r, i) => {
          const x = ts.logicalToCoordinate(i), top = y(r.h), bot = y(r.l), yo = y(r.o), yc = y(r.c);
          return x === null || top === null || bot === null || yo === null || yc === null ? null : { x, top, bot, yo, yc, half: bw / hr / 2 };
        });
        ctx.save();
        rows.forEach((r, i) => {
          const g = geo[i], flatBar = isFlat(r.kind);
          if (!g || (!flatBar && !r.live)) return;
          const left = Math.round(g.x * hr) - Math.floor(bw / 2);
          if (flatBar) {
            const th = Math.max(2, Math.round(3 * vr));
            ctx.fillStyle = COL.flat;
            ctx.fillRect(left, Math.round(g.yc * vr) - Math.floor(th / 2), bw, th);
          }
          if (r.live) {
            const lw = Math.max(1, Math.round((st.big ? 2 : 1.5) * hr));
            let top = Math.round(Math.min(g.yo, g.yc) * vr), bot = Math.round(Math.max(g.yo, g.yc) * vr);
            if (bot - top < 2 * vr) { top -= Math.round(vr); bot += Math.round(vr); }
            ctx.strokeStyle = COL.white; ctx.lineWidth = lw; ctx.setLineDash([]);
            ctx.strokeRect(left - lw / 2, top - lw / 2, bw + lw, bot - top + lw);
            const ly = Math.round(g.yc * vr) + 0.5;
            ctx.lineWidth = Math.max(1, Math.floor(hr)); ctx.setLineDash([2 * hr, 3 * hr]);
            ctx.beginPath(); ctx.moveTo(left + bw + lw + 2 * hr, ly); ctx.lineTo(bitmapSize.width, ly); ctx.stroke();
            ctx.setLineDash([]);
          }
        });
        /* taken already: the library's logo (bottom left) and the R and S tags at the right end of the level lines */
        const taken = [{ x: 0, y: H - 34, w: 58, h: 34 }];
        for (const v of st.scaleTags) { const ty = candle.priceToCoordinate(v); if (ty !== null) taken.push({ x: W - 30, y: ty - 11, w: 30, h: 22 }); }
        ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
        for (const L of st.labels) {
          const g = geo[L.i];
          if (!g) continue;
          const fs = L.cap ? 11 : st.big ? 12.5 : 10.5, th = fs + 3;
          ctx.font = `${L.cap ? 500 : 700} ${fs * vr}px ${FONT}`;
          const tw = ctx.measureText(L.text).width / hr;
          const bx = Math.max(3, Math.min(W - tw - 3, g.x - tw / 2)) - 2;
          let spot = null;
          for (const above of L.cap ? [false] : [L.above, !L.above]) {
            const box = { x: bx, y: above ? g.top - 5 - th : g.bot + 5, w: tw + 4, h: th };
            if (box.y < 1 || box.y + box.h > H - 1 || taken.some(t => hit(box, t))) continue;
            const onCandle = geo.some((q, j) => q && j !== L.i && box.x < q.x + q.half && box.x + box.w > q.x - q.half && box.y < q.bot + 2 && box.y + box.h > q.top - 2);
            if (!onCandle) { spot = box; break; }
            if (!spot && !L.cap) spot = box; /* still readable over a neighbour, thanks to the dark edge around the letters */
          }
          if (!spot) continue;
          taken.push(spot);
          const tx = (spot.x + 2) * hr, ty = (spot.y + 1.5) * vr;
          ctx.strokeStyle = COL.bg; ctx.lineWidth = 4 * hr; ctx.strokeText(L.text, tx, ty);
          ctx.fillStyle = L.cap ? COL.text : COL.white; ctx.fillText(L.text, tx, ty);
        }
        ctx.restore();
      }
      const renderer = { draw(target) { target.useBitmapCoordinateSpace(paint); } };
      const views = [{ zOrder: () => 'top', renderer: () => renderer }];
      return { paneViews: () => views, updateAllViews() {} };
    })();
    candle.attachPrimitive(overlay);

    function setTip(r) {
      if (!r) { tip.hidden = true; return; }
      const p = dateParts(r.date);
      const when = r.week ? `Week of ${MONTHS[p.m]} ${p.d}` : `${DAYS[p.wd]}, ${MONTHS[p.m]} ${p.d}`;
      const what = r.live ? 'So far' : r.kind === 'rest' ? 'Rest. Close' : r.kind === 'halt' ? 'Halted. Close' : 'Close';
      tip.textContent = `${when}. ${what} ${money(r.c)}`;
      tip.hidden = false;
    }
    function hideTip() { st.hideTimer = 0; tip.hidden = true; try { chart.clearCrosshairPosition(); } catch (e) { /* chart already gone */ } }

    /* Mouse: the library's own crosshair. It snaps to the day's close, and the tip names the day. */
    const onCross = param => {
      if (st.touching || st.hideTimer) return;
      const r = param && param.time !== undefined ? st.rows.find(q => q.date === param.time) : null;
      setTip(r || null);
    };
    chart.subscribeCrosshairMove(onCross);

    /* Touch: sliding a finger sideways scrubs through the days. `touch-action: pan-y` on the wrapper leaves up and down to the page. */
    function scrub(e) {
      if (!st.rows.length) return;
      const x = e.clientX - wrap.getBoundingClientRect().left;
      const logical = chart.timeScale().coordinateToLogical(x);
      if (logical === null) return;
      const r = st.rows[Math.max(0, Math.min(st.rows.length - 1, Math.round(logical)))];
      chart.setCrosshairPosition(dollars(r.c), r.date, candle);
      setTip(r);
    }
    const onDown = e => { if (e.pointerType !== 'touch') return; st.touching = true; clearTimeout(st.hideTimer); st.hideTimer = 0; scrub(e); };
    const onMove = e => { if (st.touching && e.pointerType === 'touch') scrub(e); };
    const onUp = e => { if (!st.touching || e.pointerType !== 'touch') return; st.touching = false; clearTimeout(st.hideTimer); st.hideTimer = setTimeout(hideTip, 1600); };
    wrap.addEventListener('pointerdown', onDown);
    wrap.addEventListener('pointermove', onMove);
    wrap.addEventListener('pointerup', onUp);
    wrap.addEventListener('pointercancel', onUp);

    function setWindow() {
      const win = RANGES[st.range];
      const slots = Math.max(st.rows.length, win.min);
      chart.timeScale().setVisibleLogicalRange({ from: -0.75, to: slots - 0.25 });
    }

    function setLevels(levels, priceNow, lo, hi) {
      const pick = st.rows.length ? pickLevels(levels, priceNow) : { res: [], sup: [] };
      /* a line joins the scale when it is within reach of the candles on screen; a far one must not squash them */
      const reach = Math.max(150, (hi - lo) * 0.6);
      const scale = pick.res.concat(pick.sup).filter(v => v >= lo - reach && v <= hi + reach).map(dollars);
      const shown = pick.res.concat(pick.sup).map(dollars);
      /* price labels on the scale: today's price always, the levels' prices only where there is room for them */
      st.axis = [dollars(priceNow)].concat(shown);
      const sig = `${pick.res}|${pick.sup}|${scale}|${st.big}|${st.narrow}`;
      if (sig !== st.lvSig) {
        st.lvSig = sig; st.scale = scale; st.scaleTags = shown;
        for (const l of st.lines) candle.removePriceLine(l);
        const mk = (v, color, title) => candle.createPriceLine({
          price: dollars(v), color, title, lineWidth: st.big ? 2 : 1, lineStyle: LWC.LineStyle.Dashed,
          lineVisible: true, axisLabelVisible: true, axisLabelColor: color, axisLabelTextColor: '#04212a',
        });
        st.lines = pick.res.map(v => mk(v, COL.res, 'R')).concat(pick.sup.map(v => mk(v, COL.sup, 'S')));
      }
      refreshTicks();
    }
    function span(rows) {
      let lo = Infinity, hi = -Infinity;
      for (const r of rows) { if (r.l < lo) lo = r.l; if (r.h > hi) hi = r.h; }
      return [lo, hi];
    }

    function rebuild(d, range, candles, live) {
      const win = RANGES[range];
      st.range = range;
      st.all = dailyRows(candles, live);
      if (!st.all.length) {
        /* before the opening day, or nothing saved yet */
        st.rows = [];
        candle.setData([]); ma7.setData([]); ma30.setData([]); st.labels = [];
        const end = /^\d{4}-\d\d-\d\d$/.test(d.open || '') ? d.open : iso(new Date());
        const pts = []; for (let i = win.min - 1; i >= 0; i--) pts.push({ time: shift(end, -i), value: dollars(START) });
        flat.setData(pts);
        setLevels(null, START, START, START);
        setWindow();
        wrap.setAttribute('aria-label', `Price chart. Trading has not opened yet. The price starts at ${money(START)}.`);
        return;
      }
      flat.setData([]);
      const a7 = smaMap(st.all, 7), a30 = smaMap(st.all, 30);
      const rows = (win.weekly ? weeklyRows(st.all) : st.all).slice(-win.n);
      st.rows = rows;
      candle.setData(rows.map(bar));
      const line = m => rows.filter(r => m.has(r.end)).map(r => ({ time: r.date, value: dollars(m.get(r.end)) }));
      ma7.setData(line(a7)); ma30.setData(line(a30));
      /* small or weekly charts keep only the two that matter most */
      let labels = [];
      MARKS.slice(0, st.narrow || win.weekly ? 2 : 4).forEach((m, pri) => {
        for (let i = rows.length - 1; i >= 0; i--) if (rows[i].ev.some(e => e && e.type === m.type)) labels.push({ i, pri, text: m.text, above: m.above, cap: false });
      });
      /* a small chart carries three labels, a big one ten (six on weekly candles): the newest ones, placed most important first */
      const most = st.narrow ? 3 : win.weekly ? 6 : 10;
      if (labels.length > most) labels = labels.sort((a, b) => b.i - a.i || a.pri - b.pri).slice(0, most).sort((a, b) => a.pri - b.pri || b.i - a.i);
      if (st.big && !win.weekly) rows.forEach((r, i) => { if (r.kind === 'rest') labels.push({ i, text: 'rest', above: false, cap: true }); });
      st.labels = labels;
      const lastRow = rows[rows.length - 1], [lo, hi] = span(rows);
      setLevels(d.levels, lastRow.c, lo, hi);
      setWindow();
      wrap.setAttribute('aria-label', `Price chart, ${win.name}. Latest price ${money(lastRow.c)}.`);
    }

    /* only today's candle moved: change the last bar in place */
    function patchLive(d, live) {
      const win = RANGES[st.range];
      const day = liveRow(live);
      st.all[st.all.length - 1] = day;
      let row = day;
      if (win.weekly) {
        const wk = weekStart(day.date);
        let i = st.all.length - 1; while (i > 0 && weekStart(st.all[i - 1].date) === wk) i--;
        row = weeklyRows(st.all.slice(i))[0];
      }
      st.rows[st.rows.length - 1] = row;
      candle.update(bar(row));
      const v7 = lastSma(st.all, 7), v30 = lastSma(st.all, 30);
      if (v7 !== null) ma7.update({ time: row.date, value: dollars(v7) });
      if (v30 !== null) ma30.update({ time: row.date, value: dollars(v30) });
      const [lo, hi] = span(st.rows);
      setLevels(d.levels, row.c, lo, hi);
      const label = `Price chart, ${win.name}. Latest price ${money(row.c)}.`;
      if (wrap.getAttribute('aria-label') !== label) wrap.setAttribute('aria-label', label);
    }

    function update(d) {
      if (st.dead) return;
      d = d || {};
      st.last = d;
      const range = RANGES[d.range] ? d.range : 'M';
      const candles = Array.isArray(d.candles) ? d.candles : [];
      const last = candles[candles.length - 1];
      const live = d.live && Number.isFinite(d.live.c) && Number.isFinite(d.live.o) && d.live.date && (!last || d.live.date >= last.date) ? d.live : null;
      const sig = `${range}|${d.open || ''}|${fingerprint(candles)}|${live ? live.date : ''}|${st.narrow}|${st.big}`;
      const liveSig = live ? `${live.o},${live.h},${live.l},${live.c}` : '';
      if (sig !== st.sig) {
        st.sig = sig; st.liveSig = liveSig;
        rebuild(d, range, candles, live);
      } else if (live && liveSig !== st.liveSig) {
        st.liveSig = liveSig;
        patchLive(d, live);
      } else if (st.rows.length) {
        const [lo, hi] = span(st.rows);
        setLevels(d.levels, st.rows[st.rows.length - 1].c, lo, hi);
      }
    }

    function resize() {
      if (st.dead) return;
      const w = Math.floor(wrap.clientWidth), h = Math.floor(wrap.clientHeight);
      if (w < 1 || h < 1 || (w === st.w && h === st.h)) return;
      st.w = w; st.h = h;
      const big = w >= 600, narrow = w < 520;
      chart.resize(w, h);
      /* room above and below the candles for a label, and for the library's logo in the bottom corner */
      const paneH = Math.max(60, h - 28);
      chart.priceScale('right').applyOptions({ scaleMargins: { top: Math.min(0.2, 24 / paneH), bottom: Math.min(0.25, 34 / paneH) } });
      if (big !== st.big || narrow !== st.narrow) {
        st.big = big; st.narrow = narrow;
        chart.applyOptions({ layout: { fontSize: big ? 13 : 11 } });
        ma7.applyOptions({ lineWidth: big ? 3 : 2 }); ma30.applyOptions({ lineWidth: big ? 2 : 1 });
        if (st.last) { st.sig = null; update(st.last); return; }
      }
      setWindow();
    }

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
    if (ro) ro.observe(wrap); else root.addEventListener('resize', resize);

    /* Outfit can arrive after the first paint. The library caches text widths per font string, so hand it an equal string that differs by one space. */
    const refont = () => { if (st.dead) return; st.fontFlip = !st.fontFlip; chart.applyOptions({ layout: { fontFamily: st.fontFlip ? FONT + ' ' : FONT } }); };
    const fonts = typeof document !== 'undefined' && document.fonts;
    if (fonts && fonts.addEventListener) fonts.addEventListener('loadingdone', refont);

    resize();
    update({ candles: [], live: null, levels: null, range: 'M' });
    st.last = null;

    function destroy() {
      if (st.dead) return;
      st.dead = true;
      clearTimeout(st.hideTimer);
      if (ro) ro.disconnect(); else root.removeEventListener('resize', resize);
      if (fonts && fonts.removeEventListener) fonts.removeEventListener('loadingdone', refont);
      wrap.removeEventListener('pointerdown', onDown); wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerup', onUp); wrap.removeEventListener('pointercancel', onUp);
      chart.unsubscribeCrosshairMove(onCross);
      chart.remove();
      wrap.remove();
    }

    return { update, resize, destroy };
  }

  const chart = { mount };
  root.LOM = root.LOM || {}; root.LOM.chart = chart;
  if (typeof module !== 'undefined') module.exports = chart;
})(typeof globalThis !== 'undefined' ? globalThis : this);
