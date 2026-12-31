/* Long on Me: boot, the top screen and the dialogs.
   M is rebuilt from the data block and the saved docs after every change; nothing on screen is kept anywhere else.
   LOM.app is what the drawers (spaces.js) call: do, tick, openFocus, openDrawer, say, burst, chime, sound, setSound. */
(function (root) {
  'use strict';
  const LOM = root.LOM = root.LOM || {};
  if (typeof document === 'undefined') { if (typeof module !== 'undefined' && module.exports) module.exports = {}; return; }

  const { util, engine, deal, model, store } = LOM;
  const $ = s => document.querySelector(s), esc = util.esc, fmt = util.fmt, signed = util.fmtSigned;
  const D0 = JSON.parse($('#map').textContent);
  const CAT = 50, SWEEP = 50, SHORT = 75;   /* the engine's bonuses and charge, for the words only */
  const LIGHTS = 'me-lights';
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
  const num = n => NUM[n] ?? String(n);
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const count = o => Object.keys(o || {}).length;
  const asc = (a, b) => a - b;
  const SIZE = { ten: '10 min', normal: 'Normal', free: 'Free day' };
  const SIZE_IS = { ten: 'a ten-minute day', normal: 'a normal day', free: 'a free day' };
  const CK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>';
  /* one move done and nothing else: what the engine pays for it is the buy-the-dip amount */
  const ONE = { kind: 'normal', deal: [{ side: 'P', v: 0, cat: false, done: true }], extras: [], quota: { P: 0, M: 0 } };

  const get = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) ?? v; } catch (e) { return v; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* kept for this visit only */ } };
  const calm = () => !!root.matchMedia && root.matchMedia('(prefers-reduced-motion:reduce)').matches;

  let M = null, ready = false, muted = false, api = null, fx = null, held = false;
  let range = ['W', 'M', 'Q', 'Y'].includes(get('map-range', 'M')) ? get('map-range', 'M') : 'M';
  let sound = get('map-sound', false) === true, ac = null;
  let surprise = [];
  let previewSize = null, sickAsk = false, openAsk = false, canSend = false, room = null, hotState = null;
  let cur = null, fmode = 'task', last = null;   /* the focus dialog: the move shown, task or reward, the one Undo offers */
  let skip = [];

  const F = $('#focus'), N = $('#night'), O = $('#more');

  /* ---- small pieces ---- */
  const cache = new WeakMap();
  const html = (el, h) => { if (!el || cache.get(el) === h) return false; cache.set(el, h); el.innerHTML = h; return true; };
  const text = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };

  const say = t => { const m = $('#msg'); (document.querySelector('dialog[open]') || document.body).append(m); m.textContent = t; clearTimeout(say.k); say.k = setTimeout(() => { m.textContent = ''; }, 3200); };
  const chime = up => {
    if (!sound) return;
    try {
      ac = ac || new AudioContext(); ac.resume();
      (up ? [523, 659, 784, 1047] : [659, 988]).forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain(), z = ac.currentTime + i * .09;
        o.type = 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(.0001, z); g.gain.exponentialRampToValueAtTime(.16, z + .015); g.gain.exponentialRampToValueAtTime(.0001, z + .4);
        o.connect(g).connect(ac.destination); o.start(z); o.stop(z + .45);
      });
    } catch (e) { /* no sound on this device */ }
  };
  const burst = (el, big) => {
    if (!el || !el.animate || calm()) return;
    const q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2, box = document.querySelector('dialog[open]') || document.body, C = ['#ffce3a', '#cf2e20', '#0f6474', '#ffffff', '#4fc0cf'];
    for (let i = 0; i < (big ? 44 : 20); i++) {
      const p = document.createElement('i'); p.className = 'lom-pop'; p.style.cssText = `left:${x}px;top:${y}px;background:${C[i % 5]}`; box.append(p);
      const a = Math.random() * 6.28, v = (big ? 120 : 70) + Math.random() * (big ? 190 : 90), dx = Math.cos(a) * v, dy = Math.sin(a) * v;
      p.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${dx}px,${dy - 50}px) rotate(${v * 2}deg)`, opacity: 1, offset: .45 }, { transform: `translate(${dx * 1.25}px,${dy + 170}px) rotate(${v * 4}deg)`, opacity: 0 }], { duration: 900 + Math.random() * 600, easing: 'cubic-bezier(.15,.7,.4,1)' }).onfinish = () => p.remove();
    }
  };
  const setSound = on => { sound = !!on; put('map-sound', sound); paintFoot(); drawSpaces(); };

  /* the price, one span a digit, so a change can roll only the digits that moved */
  function roll(el, s) {
    const old = el.dataset.v || '';
    if (old === s) return;
    el.dataset.v = s;
    el.innerHTML = `<span class="sr">Price ${s}</span>` + [...s].map(ch => `<span aria-hidden="true">${ch}</span>`).join('');
    if (!old || calm() || !el.animate) return;
    const up = parseFloat(s.slice(1)) >= parseFloat(old.slice(1));
    [...el.querySelectorAll('span[aria-hidden]')].forEach((d, i) => {
      if (old.length === s.length && old[i] === s[i]) return;
      d.animate([{ transform: `translateY(${up ? '' : '-'}.55em)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: i * 35, easing: 'cubic-bezier(.2,.9,.3,1.25)', fill: 'backwards' });
    });
  }

  /* ---- the data block, with the player's own words for Me goals and Me moves laid over it ---- */
  function dataFor(settings) {
    const D = JSON.parse(JSON.stringify(D0)), ed = settings && settings.game && settings.game.me;
    if (!ed || typeof ed !== 'object' || !D.me) return D;
    const A = ed.areas || {}, V = ed.moves || {}, words = s => (typeof s === 'string' ? s.trim() : '');
    for (const a of D.me.areas || []) {
      const e = A[a.id];
      if (e && typeof e === 'object' && a.goal) {
        if (words(e.t)) a.goal.t = words(e.t);
        if (Number.isFinite(+e.n) && +e.n >= 1) a.goal.n = Math.round(+e.n);
        if (typeof e.y === 'string') a.goal.y = words(e.y);
      }
      for (const m of a.moves || []) { const t = V[m.id] && words(V[m.id].t); if (t) m.t = t; }
    }
    return D;
  }
  function rebuild() {
    const a = store.all();
    M = model.build({ D: dataFor(a.settings), ticks: a.ticks, goals: a.goals, days: a.days, settings: a.settings, now: new Date() });
  }
  const saveFailed = () => say('Saved on this device only');
  const write = w => { muted = true; try { store.write(w).catch(saveFailed); } finally { muted = false; } };

  /* rebuild, open today's doc if this is the first look at the day, draw everything */
  function sync(quiet) {
    rebuild();
    if (ready && !M.preMarket && !M.doc) { const w = model.actions.openDay(M);   /* also from this device's copy when the database is slow: store.js merges the two when it answers */ if (w.length) { write(w); rebuild(); } }
    if (get('map-day', {}).d !== M.today) skip = []; else skip = get('map-day', {}).skip || [];
    render();
    if (!quiet) drawSpaces();
    noteAhead();
  }
  /* the saved copy keeps a small record of the next closes if nothing more were done, for the morning alert */
  let aheadT = null;
  function noteAhead() {
    if (!ready || !store.cloud || store.offline || !LOM.summary) return;
    clearTimeout(aheadT);
    aheadT = setTimeout(() => {
      try {
        const next = LOM.summary.build(M, 7); if (!next) return;
        const had = store.all().settings.summary, strip = x => { const y = { ...(x || {}) }; delete y.at; return JSON.stringify(y); };
        if (strip(had) !== strip(next)) write([{ col: 'settings', id: 'summary', doc: { ...next, at: new Date().toISOString() } }]);
      } catch (e) { console.error(e); }
    }, 1500);
  }
  function drawSpaces() { try { if (M && LOM.spaces && LOM.spaces.render) LOM.spaces.render(M); } catch (e) { console.error(e); } }

  /* ---- reading M ---- */
  const isDealt = id => !!M.doc && M.doc.deal.some(x => x.id === id);
  const isOn = id => (M.kindOf(id) === 'me' || isDealt(id) ? M.doneToday(id) : M.isDone(id));
  const fresh = () => !!M.doc && !count(M.doc.done) && !count(M.doc.extra);
  const closeNow = () => (M.engineToday ? engine.closeDay(M.run.state, M.engineToday) : null);
  const area = id => (M.src.D.me.areas || []).find(a => a.id === id);
  const goalOf = m => (m.side === 'M' && m.area ? (area(m.area) || {}).goal : M.goal(m.g)) || null;
  const mins = m => util.len(m).replace(' min', m === 1 ? ' minute' : ' minutes').replace(/ h\b/, m < 120 ? ' hour' : ' hours');
  const clock = hm => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const monthDay = s => util.at(s).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const rawTitle = id => { for (const a of D0.me.areas) for (const m of a.moves) if (m.id === id) return m.t; return null; };
  /* the lights-out move reads with the player's own time once they have set one */
  const title = m => (m.id === LIGHTS && M.settings.lightsOut && m.t === rawTitle(LIGHTS) ? `Lights out by ${clock(M.settings.lightsOut)} last night` : m.t);

  /* before the opening day: what opening day would deal. Ticks made today stay on the list as done. */
  function preview() {
    const ticks = M.src.ticks, kept = id => M.isDone(id) && !(ticks[id] && ticks[id].done && ticks[id].day === M.today);
    const plan = M.settings.plan[M.open] || {};
    const size = previewSize || (SIZE[plan.size] ? plan.size : deal.defaultSize(M.open, M.settings));
    const r = deal.forDay({ D: M.src.D, date: M.open, size, isDone: kept, state: engine.initial(), recent: [] });
    return { size, list: r.deal.map(x => ({ ...(M.move(x.id) || { id: x.id, t: x.id, min: 0 }), side: x.side, v: x.v, cat: x.cat, done: x.side === 'P' && M.isDone(x.id) })) };
  }
  const todayList = () => (M.preMarket ? preview().list : M.dealt);
  /* the buy-the-dip amount waiting for the first move of the day, or 0 */
  const dipDue = () => (M.live && !M.live.earned && M.doc && fresh() ? engine.live(M.run.state, ONE).earned : 0);
  /* open dealt moves, the ones put off with "Not now" last */
  function queue(not) {
    const L = todayList().filter(x => !x.done && x.id !== not && !(M.preMarket && x.side === 'M'));
    return [...L.filter(x => !skip.includes(x.id)), ...L.filter(x => skip.includes(x.id))];
  }

  /* ---- the words ---- */
  function statusHTML() {
    if (M.status === 'premarket') return `Trading opens ${esc(util.nice(M.open))}. The price starts at <b>${fmt(M.price)}</b>.`;
    if (M.status === 'rest') return `${M.doc && M.doc.rest === 'sick' ? 'Sick day' : 'Rest day'}. The price holds at <b>${fmt(M.price)}</b>.`;
    if (M.status === 'halted') return `Trading is halted. The price is frozen at <b>${fmt(M.price)}</b> until one move is done.`;
    const L = M.live, n = M.dealt.length, open = M.dealt.filter(x => !x.done).length, ath = M.run.state.ath, s = [];
    const res = M.levels.res.filter(x => x >= L.price).sort(asc);
    if (res.length) s.push(res[0] === L.price ? `At resistance, ${fmt(res[0])}.` : `${fmt(res[0] - L.price)} under resistance at ${fmt(res[0])}.`);
    else if (L.price > ath) s.push(`${fmt(L.price - ath)} above the old high of ${fmt(ath)}.`);
    else if (L.price === ath) s.push(`At the all-time high, ${fmt(ath)}.`);
    else s.push(`${fmt(ath - L.price)} under the high of ${fmt(ath)}.`);
    if (!n) s.push(`Stop here: <b>${fmt(L.stopHere)}</b>.`);
    else if (!open) s.push(`${n === 1 ? 'The one move is' : n === 2 ? 'Both are' : `All ${num(n)} are`} done. Tonight closes at <b>${fmt(L.finishAll)}</b>.`);
    else {
      const through = M.levels.res.filter(x => L.finishAll > x).length;
      s.push(`${n === 1 ? 'Finish it' : n === 2 ? 'Finish both' : `Finish all ${num(n)}`}: <b>${fmt(L.finishAll)}</b>${through === 2 ? ', through both lines' : through === 1 ? ', through resistance' : through > 2 ? ', through every line' : ''}. Stop here: <b>${fmt(L.stopHere)}</b>.`);
    }
    return s.join(' ');
  }

  function closeHTML() {
    if (!M.live || M.status === 'premarket' || M.status === 'rest') return '';
    const L = M.live, n = M.dealt.length, open = M.dealt.filter(x => !x.done).length, s = [];
    if (M.status === 'halted') s.push(`Nothing is charged while trading is halted, so stopping here leaves the price at <b>${fmt(L.stopHere)}</b>.`);
    else if (n && !open) s.push(`${n === 1 ? 'The one move is' : n === 2 ? 'Both are' : `All ${num(n)} are`} done. Tonight closes at <b>${fmt(L.finishAll)}</b>.`);
    else s.push(`Stop here and tonight closes at <b>${fmt(L.stopHere)}</b>.`);
    if (n && open) s.push(`${n === 1 ? 'Finish the move' : n === 2 ? 'Finish both' : `Finish all ${num(n)}`} and it closes at <b>${fmt(L.finishAll)}</b>.`);
    /* the phone's header already gives those two numbers when the day is open and unfinished: there the box keeps to the daily three */
    const twice = M.status === 'open' && n && open, lead = s.splice(0).join(' ');
    const need = [];
    if (L.shortP) need.push(`${num(L.shortP)} more project ${L.shortP === 1 ? 'move' : 'moves'}`);
    if (L.shortM) need.push(`${num(L.shortM)} more Me ${L.shortM === 1 ? 'move' : 'moves'}`);
    if (M.status === 'halted') s.push('Once one move is done, the daily three counts again.');
    else if (need.length) s.push(`${cap(need.join(' and '))} ${L.shortP + L.shortM === 1 ? 'completes' : 'complete'} the daily three, so nothing gets charged.`);
    else s.push('The daily three is done, so nothing gets charged.');
    if (n >= 5 && open) s.push(`A clean sweep adds ${fmt(SWEEP)}.`);
    return `<b class="ct">At tonight’s close</b>${twice ? `<span class="lg">${lead} </span>` : lead + ' '}${s.join(' ')}`;
  }

  function bannerHTML() {
    if (M.status === 'premarket') return `<div class="ban pre"><p><b>Trading opens ${esc(util.nice(M.open))}.</b> Until then a tick grows your skills and your run, and the price waits.</p>${openAsk ? `<p>From today the price moves: a short day costs, and this can’t be put back to ${esc(util.nice(M.src.D.game.open))}. What you ticked today is paid.</p><button type="button" data-open="yes">Open it today</button> <button type="button" class="quiet" data-open="no">Wait for opening day</button>` : '<button type="button" data-open="ask">Open trading today</button>'}</div>`;
    if (M.status === 'rest') {
      const sick = M.doc && M.doc.rest === 'sick';
      return `<div class="calm"><p class="big">${sick ? 'Sick day' : 'Rest day'}. The price holds at ${fmt(M.price)}.</p><p>${sick ? 'Looking after yourself is the whole of today.' : 'This one was planned.'} Nothing is charged and your run is safe. The list comes back tomorrow.</p></div>`;
    }
    if (M.status === 'halted') return '<div class="ban halt"><p><b>Trading is halted.</b> One move starts it again.</p></div>';
    if (M.alert) {
      const a = M.alert, f = a.fix;
      const what = a.line === 'P' ? 'The Projects line has closed red two days in a row.' : a.line === 'M' ? 'The Me line has closed red two days in a row.' : 'The price has closed red two days in a row.';
      return `<div class="ban alert"><p><b>${what}</b>${a.risk != null ? ` Support at ${fmt(a.risk)} is at risk.` : ''}${f ? ` The smallest move that fixes it: ${esc(title(f))}${f.min ? ', ' + mins(f.min) : ''}.` : ''}</p>${f ? `<button type="button" data-focus="${esc(f.id)}">Do it now</button>` : ''}</div>`;
    }
    return '';
  }

  /* ---- one row of a list ---- */
  function metaHTML(m, done) {
    const bits = [];
    if (m.ms) bits.push('Milestone', esc(m.p));
    else if (m.side === 'M') { bits.push('Me', esc(m.p)); if (m.ask === 'morning') bits.push('asked this morning'); else if (m.min) bits.push(util.len(m.min)); }
    else { bits.push(esc(m.p)); if (m.min) bits.push(util.len(m.min)); }
    if (m.due && !done) bits.push(`<span class="due">${m.due < M.today ? 'Planned for ' + monthDay(m.due) : m.due === M.today ? 'Due today' : 'Due ' + monthDay(m.due)}</span>`);
    const g = goalOf(m);
    return bits.join(' · ') + (g && g.t ? `<span class="goal"> · Goal: ${esc(g.t)}</span>` : '');
  }
  /* o: {dip: cents, locked: reason the tick is not open, plain: no catalyst bonus (an extra)} */
  function rowHTML(m, o) {
    o = o || {};
    const done = !!m.done, t = title(m), pays = m.v + (m.cat && !o.plain ? CAT : 0), paid = done && !M.preMarket && M.status !== 'rest';
    const tags = (m.cat && !o.plain ? '<span class="cat">Catalyst</span>' : '') + (o.dip ? `<span class="dip">Buy the dip ${signed(o.dip)}</span>` : '');
    const unset = m.id === LIGHTS && !M.settings.lightsOut && !done;
    return `<li class="mv${done ? ' done' : ''}"><button type="button" class="tick" data-tick="${esc(m.id)}" aria-pressed="${done}" aria-label="${done ? 'Undo' : 'Mark done'}: ${esc(t)}"${o.locked && !done ? ' disabled' : ''}><i>${CK}</i></button>`
      + `<button type="button" class="mb" data-focus="${esc(m.id)}"><span><span class="mt">${tags}${esc(t)}</span><span class="mm">${metaHTML(m, done)}</span></span><b class="pr${paid ? ' up' : ''}">${paid ? '+' : ''}${fmt(pays)}</b></button>`
      + (unset ? '<p class="set">The time is yours to set. <button type="button" data-drawer="me">Set it in Me</button></p>' : '') + '</li>';
  }

  /* ---- painting the top screen ---- */
  function paintHead() {
    const s = M.stat(), L = M.live, dayNo = util.days(M.open, M.today) + 1;
    text($('#name'), (D0.game && D0.game.name) || 'Long on Me'); text($('#ticker'), (D0.game && D0.game.ticker) || 'ME');
    text($('#day'), M.preMarket ? util.nice(M.today) : `${util.nice(M.today).split(',')[0]} · day ${dayNo}`);
    text($('#run'), s.run ? `${s.run}-day run` : 'Start a run');
    text($('#restleft'), `Rest days left this week: ${M.restLeft}`);
    $('#restleft').hidden = M.preMarket;
    document.querySelectorAll('.top [data-night]').forEach(b => { b.hidden = M.preMarket; });
    roll($('#price'), fmt(M.price));
    const up = L ? L.price - L.o : 0;
    const two = (a, b, cls) => `<span class="ln${cls ? ' ' + cls : ''}">${a}</span> <span class="ln${cls ? ' ' + cls : ''}">${b}</span>`;   /* two short lines beside the price on a phone */
    html($('#chg'), M.status === 'premarket' ? two('Opens', esc(monthDay(M.open))) : M.status === 'rest' ? two('Flat', 'today') : up > 0 ? two(`<i class="tri" aria-hidden="true"></i><span class="sr">Up </span>${fmt(up)}`, 'today', 'up') : two(fmt(0), 'today'));
    html($('#status'), statusHTML());
  }

  function paintChart() {
    if (!api && LOM.chart) { try { api = LOM.chart.mount($('#chart')); } catch (e) { console.error(e); } }
    const L = M.live, live = L ? { date: M.today, o: L.o, c: L.price, h: Math.max(L.o, L.price), l: Math.min(L.o, L.price) } : null;
    if (api) api.update({ candles: M.candles, live, levels: M.levels, range, open: M.open });
    document.querySelectorAll('.rng [data-range]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.range === range)));
    const p = M.price, res = M.levels.res.filter(x => x >= p).sort(asc).slice(0, 2), sup = M.levels.sup.filter(x => x < p).sort(asc).slice(-1), days = M.candles.length + (live ? 1 : 0);
    html($('#key'), (res.length ? `<span class="res">Resistance ${res.map(fmt).join(', ')}</span>` : '') + (sup.length ? `<span class="sup">Support ${fmt(sup[0])}</span>` : '')
      + `<span class="avg">7-day <span class="smo">avg</span><span class="lg">average${days < 7 ? ' starts on day 7' : ''}</span></span><span class="a30">${days < 30 ? '30-day average starts on day 30' : '30-day average'}</span>`);
  }

  function spark(vals, col) {
    const W = 100, H = 40, lo = Math.min(...vals), hi = Math.max(...vals), n = vals.length;
    const y = v => (hi === lo ? H / 2 : H - 3 - (v - lo) / (hi - lo) * (H - 6)), x = i => (n === 1 ? W : 2 + i * (W - 4) / (n - 1));
    const d = n === 1 ? `M2 ${y(vals[0])}L${W - 2} ${y(vals[0])}` : vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path stroke="${col}" d="${d}"/></svg>`;
  }
  function paintLines() {
    const C = M.candles, st = M.run.state, L = M.live, doc = M.doc, e = { P: 0, M: 0 };
    if (L && doc) {
      doc.deal.forEach(x => { if (doc.done[x.id]) e[x.side] += x.v + (x.cat ? CAT : 0); });
      Object.values(doc.extra).forEach(x => { e[x.side] += x.v; });
      const dip = L.earned - e.P - e.M;   /* buy the dip, split as the engine splits it */
      e.P += Math.ceil(dip / 2); e.M += Math.floor(dip / 2);
    }
    const card = (name, k, col) => {
      const now = st[k] + e[k], d = e[k]; lineNow[k] = { now, d };
      const vals = [...C.map(c => c[k]), ...(L || !C.length ? [now] : [])], five = C.slice(-5), ups = five.filter(c => c['d' + k] > 0).length;
      return `<div class="lc"><span><small>${name} line${five.length ? `<span class="lg"> · up ${ups} of the last ${five.length === 1 ? 'day' : five.length + ' days'}</span>` : ''}</small>`
        + `<b>${fmt(now)}${d > 0 ? ` <span class="d up"><i class="tri" aria-hidden="true"></i><span class="amt">${fmt(d)}</span><span class="sr"> up ${fmt(d)} today</span></span>` : ''}</b></span>${spark(vals, col)}</div>`;
    };
    html($('#lines'), card('Projects', 'P', 'var(--fill)') + card('Me', 'M', 'var(--me)'));
    paintTape();
  }

  /* the tape under the name: the same true numbers as the rest of the board, in one line. It runs once when the
     page opens and then rests; a tap stops it. Nothing on it is news to a screen reader, so it is hidden from one. */
  const lineNow = { P: { now: 5000, d: 0 }, M: { now: 5000, d: 0 } };
  let tapeKey = '';
  function paintTape() {
    const el = $('#tape'); if (!el) return;
    const n2 = c => (c / 100).toFixed(2), items = [];
    const it = (k, v, d) => items.push(`<span class="it">${esc(k)}${v == null ? '' : `<b>${esc(v)}</b>`}${d ? `<span class="${d > 0 ? 'up' : 'dn'}"><i class="tri${d > 0 ? '' : ' down'}"></i>${n2(Math.abs(d))}</span>` : ''}</span>`);
    const s = M.stat(), C = M.candles, last = C[C.length - 1], st = M.run.state, price = M.price;
    if (M.status === 'premarket') {
      it('Opens ' + util.nice(M.open)); it('Listing price', '100.00');
      it('Projects', n2(lineNow.P.now)); it('Me', n2(lineNow.M.now));
      it(`${D0.fams.flatMap(f => f.ps).length} projects on the map`);
      it(`${D0.tasks.filter(t => !M.isDone(t.id)).length} moves open`);
    } else {
      if (M.status === 'halted') it('Trading halted');
      if (M.status === 'rest') it('Rest day');
      if (last) it('Last close', n2(last.c), last.chg);
      it('Projects', n2(lineNow.P.now), lineNow.P.d); it('Me', n2(lineNow.M.now), lineNow.M.d);
      const res = st.res.filter(x => x >= price), sup = st.sup.filter(x => x < price);
      if (res.length) it('Resistance', n2(Math.min(...res)));
      if (sup.length) it('Support', n2(Math.max(...sup)));
      const avg = engine.sma(C, 7); if (avg.length) it('7-day average', n2(avg[avg.length - 1].value));
      it('All-time high', n2(st.ath));
      it(`Day ${util.days(M.open, M.today) + 1}`);
    }
    if (s.run) it(`${s.run}-day run`);
    const key = items.join('');
    if (key === tapeKey) return;
    if (tapeKey) el.classList.add('stop');   /* only the first drawing runs; a later change swaps the numbers in place */
    tapeKey = key;
    html(el, `<span class="run">${key}${key}</span>`);
  }

  function paintMoves() {
    const rest = M.status === 'rest', pre = M.preMarket, L = todayList(), done = L.filter(x => x.done).length;
    const size = pre ? preview().size : M.doc ? M.doc.size : 'normal', canSize = pre || (fresh() && !rest);
    text($('#tt'), rest ? (M.doc && M.doc.rest === 'sick' ? 'Sick day' : 'Rest day') : pre ? 'Opening day’s moves' : 'Today’s moves');
    $('#th').parentElement.hidden = rest;   /* the calm block below says it; the heading still names the section */
    text($('#tn'), rest || !L.length ? '' : `${done} of ${L.length}`);
    const seg = $('#size'); seg.hidden = rest;
    seg.setAttribute('aria-label', canSize ? 'How big today is' : `Today is ${SIZE_IS[size]}. The size is set once the first move is ticked.`);
    seg.querySelectorAll('[data-size]').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.size === size)); b.disabled = !canSize; });
    html($('#banner'), bannerHTML());
    const dip = dipDue(), first = L.findIndex(x => !x.done);
    html($('#list'), rest ? '' : !ready && !pre && !M.doc ? '<li class="wait">Getting today’s list.</li>'
      : L.map((m, i) => rowHTML(m, { dip: i === first ? dip : 0, locked: pre && m.side === 'M' })).join(''));
    let after = '';
    if (!rest) {
      after += '<button type="button" class="pill" id="one">One more</button>';
      if (!pre && fresh()) {
        after += sickAsk
          ? `<div class="ask"><p>Today will hold flat at ${fmt(M.price)}. Nothing is charged and your run is safe. It stays a flat day until tomorrow.</p><button type="button" class="yes" data-sick="yes">Make today flat</button><button type="button" data-sick="no">Keep today’s list</button></div>`
          : '<button type="button" class="lnk" id="sick">Sick or in pain today? Make it a flat day.</button>';
      }
    }
    html($('#after'), after);
    html($('#close'), closeHTML());
  }

  function paintAreas() {
    const all = D0.fams.flatMap(f => f.ps), near = all.filter(p => p.pc >= 80).length;
    html($('#areas'), M.areaBars().map(a => {
      const me = a.id !== 'projects', c = me ? M.meCount(a.id) : null;
      const lg = me ? `${a.note}${c.unit ? ' ' + c.unit : ''}` : a.note, sm = me ? a.note : `${near} near done`;
      return `<div class="ar${me ? ' m' : ''}"><small><span>${esc(a.label)}</span><span><span class="sm">${esc(sm)}</span><span class="lg">${esc(lg)}</span></span></small><div class="bar" role="progressbar" aria-label="${esc(a.label)}: ${esc(lg)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${a.pct}"><i style="width:${a.pct}%"></i></div></div>`;
    }).join(''));
  }

  function paintDrawers() {
    const all = D0.fams.flatMap(f => f.ps), near = all.filter(p => p.pc >= 80).length, s = M.stat(), A = M.src.D.me.areas || [];
    const moving = A.filter(a => M.meCount(a.id).n > 0).length;
    text($('#note-projects'), `${all.length} projects, ${near} near done`);
    text($('#note-me'), `${cap(num(A.length))} areas, ${moving ? num(moving) : 'none'} moving this month`);
    text($('#note-skills'), `${s.all} skill ${s.all === 1 ? 'level' : 'levels'}, ${s.run ? s.run + '-day run' : 'no run yet'}`);
    text($('#note-done'), `${(D0.ends || []).length} put away`);
  }

  function paintFoot() {
    const h = (D0.game && D0.game.closeHour) ?? 3;
    text($('#upd'), D0.updated || '');
    text($('#closes'), `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`);
    text($('#saved'), !store.cloud ? 'Saved on this device.'
      : store.offline ? 'Showing what this device has saved. It catches up when the page reaches its saved copy.'
        : 'Ticks, days and goal changes save to this page, so your phone and your computer match. To change anything else, tell Claude what moved.');
    text($('#snd'), sound ? 'Sound is on' : 'Turn on sound');
    $('#snd').setAttribute('aria-pressed', String(sound));
  }

  function render() {
    const a = document.activeElement, box = a && a.closest && a.closest('#list,#after,#banner,#ob');
    const key = box && (a.dataset.tick ? `[data-tick="${a.dataset.tick}"]` : a.dataset.focus ? `[data-focus="${a.dataset.focus}"]` : a.id ? '#' + a.id : null);
    paintHead(); paintChart(); paintLines(); paintMoves(); paintAreas(); paintDrawers(); paintFoot();
    if (F.open && fmode === 'task') paintFocus();
    if (N.open) paintNight();
    if (O.open) paintMore();
    if (key && !document.activeElement.closest('#' + box.id)) { const b = box.querySelector(key); if (b) b.focus({ preventScroll: true }); }
    document.documentElement.dataset.status = M.status;
  }

  /* ---- doing things ---- */
  /* run a model action, save what it wrote, rebuild and redraw. True when something was written. */
  function act(name, ...args) {
    const fn = model.actions[name];
    if (typeof fn !== 'function' || !M || !ready) return false;   /* nothing is written before the saved copy has been read */
    if (Math.abs(Date.now() - M.now.getTime()) > 1000) rebuild();   /* the write carries the time it was made */
    const c0 = name === 'tick' ? closeNow() : null;
    let w;
    try { w = fn(M, ...args) || []; } catch (e) { console.error(e); return false; }
    if (!w.length) return false;
    write(w);
    sync();
    fx = c0 ? priceFx(c0) : null;
    if (fx && !held) { cheer({ fx }, $('#price')); fx = null; }
    return true;
  }
  /* what the tick did to tonight's close, if it stopped here: a breakout or a clean sweep that was not there before */
  function priceFx(c0) {
    const c1 = closeNow(); if (!c1) return null;
    const a = c0.candle.ev, b = c1.candle.ev, br = b.filter(e => e.type === 'breakout' && !a.some(x => x.type === 'breakout' && x.level === e.level)).map(e => e.level);
    const sweep = b.some(e => e.type === 'sweep') && !a.some(e => e.type === 'sweep');
    return br.length || sweep ? { breakout: br.length ? Math.max(...br) : null, sweep } : null;
  }
  const need = n => model.need(n), lvl = x => model.lvl(x), frac = x => x / need(lvl(x) + 1) * 100;
  function gain(id, b) {
    const a = M.stat(), m = M.item(id); if (!m || !(m.s in a.xp)) return null;
    const n0 = lvl(b.xp[m.s]), n1 = lvl(a.xp[m.s]);
    return { s: M.SK[m.s][0], p: m.p, up: n1 > n0, n: n1, from: frac(b.xp[m.s]), to: n1 > n0 ? 100 : frac(a.xp[m.s]), left: need(n1 + 1) - a.xp[m.s], bd: a.bd.filter((x, i) => x[1] && !b.bd[i][1]).map(x => x[0]), run: a.run, newDay: a.per[M.today] === 1 };
  }
  const whyNot = id => (M.kindOf(id) !== 'me' ? 'That one did not change.' : M.preMarket ? 'Me moves count from opening day.' : !isDealt(id) && M.meExtraUsed ? 'One extra Me move a day, and today’s is used.' : 'That one did not change.');

  /* toggle a move. Returns null when nothing changed, {on:false} for an untick, or what the tick earned. */
  function toggle(id) {
    if (!M || !M.kindOf(id)) return null;
    const s0 = M.stat(), was = isOn(id), p0 = M.price;
    held = true; let ok; try { ok = act('tick', id); } finally { held = false; }
    const f = fx; fx = null;
    if (!ok) { say(whyNot(id)); return null; }
    if (!isOn(id) || was) return { on: false };
    return { on: true, id, dp: M.price - p0, fx: f, ...(gain(id, s0) || {}) };
  }
  /* the toast, the chime, and confetti only for a breakout, a clean sweep or a level-up */
  function cheer(w, el) {
    const f = w.fx, big = !!(w.up || f);
    say(f && f.breakout ? `Breakout above ${fmt(f.breakout)} if tonight’s close holds.` : f && f.sweep ? `Clean sweep. Tonight’s close adds ${fmt(SWEEP)}.` : w.up ? `Level ${w.n}: ${w.s}` : [w.dp > 0 ? signed(w.dp) : '', w.p ? `+${w.p} ${w.s}` : ''].filter(Boolean).join(' and ') || 'Done');
    if (big) burst(el, true);
    chime(big);
  }
  /* a tick with its feedback: for a tick button anywhere on the page */
  function tick(id, el) {
    const w = toggle(id);
    if (w && w.on) cheer(w, (el && el.isConnected ? el : null) || document.querySelector(`#list [data-tick="${CSS.escape(id)}"] i`) || $('#price'));
    return !!w;
  }

  function openDrawer(name) {
    const d = $('#drawer-' + name); if (!d) return;
    [F, N, O].forEach(x => { if (x.open) x.close(); });
    d.open = true;
    d.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    const s = d.querySelector('summary'); if (s) s.focus({ preventScroll: true });
  }
  function openTrading() {
    const size = previewSize, today = M.today;
    /* what was ticked earlier today, before trading opened, is paid as extra moves */
    const early = Object.entries(M.src.ticks).filter(([id, t]) => t && t.done && t.day === today && M.kindOf(id) && M.kindOf(id) !== 'me');
    const w = model.actions.setSetting(M, 'open', today); if (!w.length) return;
    write(w); rebuild();
    const o = size ? model.actions.setSize(M, size) : model.actions.openDay(M);   /* no doc yet, so this makes the day at the size that was picked */
    if (o.length) {
      const doc = o[0].doc, dealt = new Set(doc.deal.map(x => x.id));
      early.forEach(([id, t]) => { const m = M.move(id); if (m && !dealt.has(id)) doc.extra[id] = { side: 'P', v: m.v, at: t.at }; });
      write(o);
    }
    previewSize = null; openAsk = false;
    sync();
    say('Trading is open.');
  }

  /* ---- the one-move dialog ---- */
  const forClaude = t => /^Tell Claude/.test(t.to || '') && !/\s$/.test(t.say || '');
  const linksHTML = t => `${t.u ? `<a href="${esc(t.u)}"${t.u[0] === '#' ? ' data-jump' : ' target="_blank" rel="noopener"'}>${esc(t.ul || 'Open it')}</a>` : ''}${t.say ? `<button type="button" data-copy="${esc(t.id)}">Copy the words</button>` : ''}${forClaude(t) && canSend ? `<button type="button" data-send="${esc(t.id)}">Send to Claude</button>` : ''}`;

  function paintFocus() {
    const m = cur && M.move(cur), close = '<button type="button" data-close>Close</button>';
    const undo = last && last !== cur && M.move(last) ? `<button type="button" class="un" data-undo="${esc(last)}">Undo “${esc(title(M.move(last)))}”</button>` : '';
    if (!m) { html($('#fb'), `<div class="x"><span></span>${close}</div><h2 id="fh">Nothing left here</h2><p class="w">Every move on today’s list is done.</p>${undo}<div class="act one"><button type="button" class="no" data-close>That’s enough</button></div>`); return; }
    const kind = M.kindOf(m.id), on = isOn(m.id), dealt = isDealt(m.id), row = todayList().find(x => x.id === m.id), cat = !!(row && row.cat), g = goalOf(m), it = M.item(m.id);
    const dip = row && !row.done && todayList().find(x => !x.done) === row ? dipDue() : 0;
    const head = kind === 'ms' ? `Milestone · ${esc(m.p)}` : kind === 'me' ? `Me · ${esc(m.p)}${m.min ? ' · ' + util.len(m.min) : ''}` : `${esc(m.p)}${m.min ? ' · ' + util.len(m.min) : ''}`;
    const lights = m.id === LIGHTS ? (M.settings.lightsOut ? `<p class="meta">Your time is ${clock(M.settings.lightsOut)}.</p>` : '<p class="meta">The time is yours to set.</p>') : '';
    const pays = m.v + (cat ? CAT : 0);
    const money = M.preMarket ? `The price opens ${esc(monthDay(M.open))}. Until then this grows your skill and your run.`
      : M.status === 'rest' ? 'The price holds today. This still grows your skill.'
        : `Pays ${fmt(pays)}${cat ? ', with the catalyst' : ''}${dip ? `, and wins back ${fmt(dip)} of the dip` : ''}.`;
    const blocked = on ? '' : kind === 'me' && M.preMarket ? 'Me moves count from opening day.' : kind === 'me' && !dealt && M.meExtraUsed ? 'One extra Me move a day, and today’s is used.' : '';
    const canSwap = dealt && !on && M.doc && !M.doc.rest;
    html($('#fb'), `<div class="x"><span>${head}</span>${close}</div>`
      + `<h2 id="fh">${esc(title(m))}</h2>`
      + (cat || dip ? `<p>${cat ? '<span class="tag">Catalyst</span>' : ''}${dip ? '<span class="tag g">Buy the dip</span>' : ''}</p>` : '')
      + (m.w ? `<p class="w">${esc(m.w)}</p>` : '') + lights
      + (m.say ? `<div class="say"><small>${esc(m.to || '')}</small>${esc(m.say)}</div>` : '')
      + `<div class="row">${linksHTML(m)}${m.id === LIGHTS && !M.settings.lightsOut ? '<button type="button" class="lt" data-drawer="me">Set your time in Me</button>' : ''}${canSwap && M.doc.swaps < 1 ? `<button type="button" class="lt" data-swap="${esc(m.id)}">Swap it</button>` : ''}</div>`
      + `<p class="meta">${g && g.t ? `Goal: ${esc(g.t)}${g.by ? '. ' + esc(g.by) : ''}<br>` : ''}${g && g.y ? `This year: ${esc(g.y)}<br>` : ''}${money}${it && M.SK[it.s] ? `<br>Grows: ${esc(M.SK[it.s][0])}, +${it.p}` : ''}</p>`
      + (canSwap ? `<p class="sm">${M.doc.swaps < 1 ? 'One swap a day, for a move the same size or bigger.' : 'Today’s swap is used.'}</p>` : '')
      + (blocked ? `<p class="sm">${blocked}</p>` : '')
      + (on ? `<div class="act"><button type="button" class="no" data-undo="${esc(m.id)}">Undo, it’s not done</button><button type="button" class="no" data-close>Close</button></div>`
        : `<div class="act"><button type="button" class="ok" data-did="${esc(m.id)}"${blocked ? ' disabled' : ''}>Done</button><button type="button" class="no" data-skip="${esc(m.id)}">Not now</button></div>`)
      + undo);
    F.scrollTop = 0;
  }
  function paintReward(id, w) {
    const m = M.move(id), q = queue(id)[0], f = w.fx, L = M.live;
    const headline = w.up ? `<span class="lv">Level ${w.n}</span>` : f && f.breakout ? 'Breakout' : f && f.sweep ? 'Clean sweep' : 'Done';
    const more = [];
    if (w.p) more.push(`${w.left} points to level ${w.n + 1}.`);
    if (w.newDay && w.run > 1) more.push(`That’s ${w.run} days in your run.`); else if (w.newDay && w.run === 1) more.push('Your run starts today.');
    if (w.bd && w.bd.length) more.push(`New badge: ${w.bd.join(', ')}.`);
    if (f && f.breakout) more.push(`Tonight’s close is above ${fmt(f.breakout)} if you stop here, and that line turns into support.`);
    if (f && f.sweep) more.push(`Every move dealt today is done. The close adds ${fmt(SWEEP)}.`);
    html($('#fb'), `<div class="x"><span>${esc(title(m))}</span><button type="button" data-close>Close</button></div><div class="rw"><div class="big">${CK}</div><h2 id="fh">${headline}</h2>`
      + `<p class="pt">${w.dp > 0 && L ? `${signed(w.dp)} on the price, now ${fmt(L.price)}.` : ''}${w.dp > 0 && L && w.p ? '<br>' : ''}${w.p ? `+${w.p} ${esc(w.s)}` : ''}</p>`
      + (w.p ? `<div class="bar"><i style="width:${w.from}%"></i></div>` : '') + `<p class="w">${more.join(' ')}</p></div>`
      + `<button type="button" class="un" data-undo="${esc(id)}">Undo</button><div class="act${q ? '' : ' one'}">${q ? '<button type="button" class="ok" data-next>Next one</button>' : ''}<button type="button" class="no" data-close>That’s enough</button></div>`);
    F.scrollTop = 0;
    requestAnimationFrame(() => requestAnimationFrame(() => { const i = $('#fb .bar i'); if (i) i.style.width = w.to + '%'; }));
    const big = !!(w.up || f);
    if (big) burst($('#fb .big'), true);
    chime(big);
    const nb = $('#fb .act button') || $('#fb [data-close]'); if (nb) nb.focus({ preventScroll: true });
  }
  function openFocus(id) {
    if (!M || !M.move(id)) return;
    if (O.open) O.close();
    if (N.open) N.close();
    cur = id; fmode = 'task'; last = null;
    paintFocus();
    if (!F.open) F.showModal();
  }

  /* ---- the night dialog: today's candle in words, and tomorrow ---- */
  function paintNight() {
    const x = closeNow(), close = '<button type="button" data-close>Close</button>';
    let h = `<div class="x"><span>${esc(util.nice(M.today))}</span>${close}</div><h2 id="nh">Close the day</h2>`;
    if (!x) { html($('#nb'), h + `<p class="w">Trading has not opened yet, so there is no day to close. It opens ${esc(util.nice(M.open))}.</p><div class="act one"><button type="button" class="no" data-close>Close</button></div>`); return; }
    const c = x.candle, st = x.state, doc = M.doc, L = M.live;
    if (M.status === 'rest') h += `<p class="w">${doc && doc.rest === 'sick' ? 'Sick day' : 'Rest day'}. Today closes flat at <b>${fmt(c.c)}</b>.</p>`;
    else {
      const nd = doc ? doc.deal.filter(d => doc.done[d.id]).length : 0;
      const dir = c.chg > 0 ? `up ${fmt(c.chg)} from` : c.chg < 0 ? `down ${fmt(-c.chg)} from` : 'level with';
      const shape = c.kind === 'halt' ? 'A flat grey bar: trading is halted.' : `${c.chg > 0 ? 'A green candle' : c.chg < 0 ? 'A red candle' : 'A flat candle'}, with ${nd === c.of && c.of ? (c.of === 1 ? 'the one move' : c.of === 2 ? 'both moves' : `all ${num(c.of)} moves`) : `${num(nd)} of ${num(c.of)} dealt moves`} done${c.n > nd ? ` and ${num(c.n - nd)} more besides` : ''}.`;
      h += `<p class="w">Stop here and today closes at <b>${fmt(c.c)}</b>, ${dir} the open at ${fmt(c.o)}. ${shape}</p>`;
      h += `<p class="sm">The day closes by itself at ${$('#closes').textContent}. Anything you finish before then still counts.</p>`;
      const rows = [], notes = [], ev = t => c.ev.filter(e => e.type === t);
      if (doc) {
        doc.deal.forEach(d => { if (doc.done[d.id]) { const m = M.move(d.id) || { t: d.id }; rows.push([`${esc(title(m))}${d.cat ? ', the catalyst' : ''}`, d.v + (d.cat ? CAT : 0)]); } });
        Object.entries(doc.extra).forEach(([id, e]) => { const m = M.move(id) || { t: id }; rows.push([`${esc(title(m))}, one more`, e.v]); });
      }
      ev('dip').forEach(e => rows.push(['Buy the dip', e.amt]));
      ev('sweep').forEach(() => rows.push(['Clean sweep', SWEEP]));
      ev('paid').forEach(e => rows.push(['Held back earlier, paid today', e.amt]));
      if (c.kind !== 'halt' && L) {
        if (L.shortP) rows.push([`${cap(num(L.shortP))} project ${L.shortP === 1 ? 'move' : 'moves'} short of the daily three`, -SHORT * L.shortP]);
        if (L.shortM) rows.push([`${cap(num(L.shortM))} Me ${L.shortM === 1 ? 'move' : 'moves'} short of the daily three`, -SHORT * L.shortM]);
      }
      ev('rejected').forEach(e => notes.push(`Rejected at ${fmt(e.level)}, because ${e.weak === 'M' ? 'Me' : 'Projects'} closed red.${e.held ? ` ${fmt(e.held)} is held back and paid the first day both lines close flat or green.` : ''}`));
      ev('supportHeld').forEach(e => notes.push(`Support at ${fmt(e.level)} held. The wick shows the fall would have reached ${fmt(c.l)}.`));
      ev('supportBroke').forEach(e => notes.push(`Support at ${fmt(e.level)} broke.`));
      ev('breakout').forEach(e => notes.push(`Breakout above ${fmt(e.level)}. That line is support now.`));
      ev('newHigh').forEach(() => notes.push('A new all-time high.'));
      ev('halt').forEach(() => notes.push('A third day in a row with nothing done halts trading. The price freezes, and one move starts it again.'));
      ev('resume').forEach(() => notes.push('Trading resumed today.'));
      if (c.kind === 'halt' && !ev('halt').length) notes.push('Trading stays halted, so nothing is charged. One move starts it again.');
      h += '<h3>What moved the price</h3><ul class="led">' + (rows.length || notes.length ? '' : '<li class="n">Nothing has moved it yet.</li>')
        + rows.map(r => `<li><span>${r[0]}</span><b class="${r[1] < 0 ? 'dn' : 'up'}">${signed(r[1])}</b></li>`).join('') + notes.map(n => `<li class="n">${n}</li>`).join('') + '</ul>';
    }
    const o2 = st.P + st.M, res = st.res.filter(v => v >= o2).sort(asc).slice(0, 2), sup = st.sup.filter(v => v < o2).sort(asc).slice(-1), dip = engine.live(st, ONE).earned, bank = st.bank.P + st.bank.M;
    const plan = M.settings.plan[M.tomorrow] || {}, resting = plan.rest === 'planned', size = SIZE[plan.size] ? plan.size : deal.defaultSize(M.tomorrow, M.settings), left = M.restLeftFor(M.tomorrow);
    const wk = util.weekStart(M.tomorrow) === util.weekStart(M.today) ? 'this week' : 'next week';
    h += `<h3>Tomorrow</h3><p class="w">${resting ? 'Tomorrow is a rest day, so the price holds at' : 'Tomorrow opens at'} <b>${fmt(o2)}</b>.${res.length ? ` Resistance is at ${res.map(fmt).join(' and ')}.` : ''}${sup.length ? ` Support is at ${fmt(sup[0])}.` : ''}${dip ? ` After a red close, the next first move wins back ${fmt(dip)}.` : ''}${bank ? ` ${fmt(bank)} is held back for the first day both lines close flat or green.` : ''}</p>`;
    h += `<div class="pick" role="group" aria-label="How big tomorrow is">${Object.keys(SIZE).map(k => `<button type="button" data-plan="${k}" aria-pressed="${!resting && k === size}"${resting ? ' disabled' : ''}>${SIZE[k]}</button>`).join('')}</div>`;
    h += `<div class="restrow"><button type="button" class="restbtn" data-rest="${resting ? 'off' : 'on'}" aria-pressed="${resting}"${!resting && !left ? ' disabled' : ''}>${resting ? 'Tomorrow is a rest day. Change it back' : 'Make tomorrow a rest day'}</button><p class="sm">Rest days left ${wk}: ${left}.</p></div>`;
    h += '<div class="act one"><button type="button" class="ok" data-close>Good night</button></div>';
    html($('#nb'), h);
  }
  function openNight() { if (!M) return; [F, O].forEach(x => { if (x.open) x.close(); }); paintNight(); if (!N.open) N.showModal(); N.scrollTop = 0; }

  /* ---- one more: every open move that is not on today's list ---- */
  function paintMore() {
    const D = M.src.D, g = D.game || {}, dealt = new Set(todayList().map(x => x.id)), moved = g.moved || {}, pre = M.preMarket;
    const lock = pre ? 'Me moves count from opening day.' : M.meExtraUsed ? 'One extra Me move a day, and today’s is used.' : '';
    const me = (D.me.areas || []).flatMap(a => a.moves).filter(m => !dealt.has(m.id)).map(m => ({ ...M.move(m.id), done: M.doneToday(m.id) }));
    const tasks = D.tasks.filter(t => !dealt.has(t.id) && !(t.id in moved) && (!M.isDone(t.id) || M.doneToday(t.id))).map(t => ({ ...M.move(t.id), done: M.isDone(t.id) }));
    const groups = [...new Set(tasks.map(t => t.p))], tagOf = p => ((g.paused || []).includes(p) ? ', paused' : (g.parked || []).includes(p) ? ', parked' : '');
    let h = '<div class="x"><span>Not on today’s list</span><button type="button" data-close>Close</button></div><h2 id="oh">One more</h2>';
    const pool = [...tasks.filter(t => !t.done && !(g.paused || []).includes(t.p) && !(g.parked || []).includes(t.p)), ...(lock ? [] : me.filter(m => !m.done))];
    surprise = pool.map(x => x.id);
    h += `<p class="sm">${pre ? 'Before opening day a tick here grows your skills and your run.' : M.status === 'rest' ? 'The price holds today. A tick here still grows your skills.' : 'Anything here pays its own price today and counts toward the daily three.'}</p>`;
    if (surprise.length > 1) h += '<p><button type="button" class="pill" id="surprise">Surprise me</button></p>';
    if (me.length) h += `<h3>Me</h3>${lock ? `<p class="sm">${lock}</p>` : ''}<ol class="list">${me.map(m => rowHTML(m, { plain: true, locked: !!lock })).join('')}</ol>`;
    groups.forEach(p => { h += `<h3>${esc(p)}${tagOf(p)}</h3><ol class="list">${tasks.filter(t => t.p === p).map(t => rowHTML(t, { plain: true })).join('')}</ol>`; });
    if (!me.length && !tasks.length) h += '<p class="w">Nothing else is open.</p>';
    html($('#ob'), h);
  }
  function openMore() { if (!M) return; paintMore(); if (!O.open) O.showModal(); O.scrollTop = 0; }

  /* ---- clicks: only inside this file's own regions. The drawers handle their own. ---- */
  document.addEventListener('click', e => { const t = e.target.closest && e.target.closest('#tape'); if (t) t.classList.toggle('stop'); });
  document.addEventListener('click', async e => {
    const zone = e.target.closest && e.target.closest('.top,.foot,#focus,#night,#more');
    if (!zone || !M) return;
    if (e.target === F || e.target === N || e.target === O) { e.target.close(); return; }   /* a tap on the dark around a dialog */
    const jump = e.target.closest('a[data-jump]');
    if (jump) { [F, N, O].forEach(x => { if (x.open) x.close(); }); const d = $('#drawer-projects'); if (d) d.open = true; return; }
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.tick) tick(d.tick, b.querySelector('i'));
    else if (d.focus) openFocus(d.focus);
    else if (d.size) { if (M.preMarket) { previewSize = d.size; render(); } else act('setSize', d.size); }
    else if (d.range) { range = d.range; put('map-range', range); paintChart(); }
    else if (d.open === 'ask') { openAsk = true; paintMoves(); const y = $('#banner [data-open="yes"]'); if (y) y.focus(); }
    else if (d.open === 'no') { openAsk = false; paintMoves(); }
    else if (d.open === 'yes') openTrading();
    else if ('night' in d) openNight();
    else if (d.drawer) openDrawer(d.drawer);
    else if (b.id === 'one') openMore();
    else if (b.id === 'surprise') { const id = surprise[Math.floor(Math.random() * surprise.length)]; if (id) openFocus(id); }
    else if (b.id === 'sick') { sickAsk = true; paintMoves(); const y = $('#after .yes'); if (y) y.focus(); }
    else if (d.sick) { sickAsk = false; if (d.sick === 'yes') { if (!act('sickDay')) paintMoves(); } else paintMoves(); }
    else if (b.id === 'snd') { setSound(!sound); chime(true); }
    else if ('close' in d) b.closest('dialog').close();
    else if (d.did) {
      fmode = 'reward';
      const w = toggle(d.did);
      if (w && w.on) { last = null; paintReward(d.did, w); } else { fmode = 'task'; paintFocus(); }
    }
    else if ('next' in d) { const q = queue(cur)[0]; cur = q ? q.id : null; fmode = 'task'; last = null; paintFocus(); }
    else if (d.skip) {
      skip = [...skip.filter(x => x !== d.skip), d.skip]; put('map-day', { d: M.today, skip });
      const q = queue(d.skip)[0];
      if (q) { cur = q.id; last = null; paintFocus(); } else F.close();
    }
    else if (d.undo) { fmode = 'task'; cur = d.undo; last = null; if (isOn(d.undo)) toggle(d.undo); paintFocus(); }
    else if (d.swap) {
      const i = M.doc ? M.doc.deal.findIndex(x => x.id === d.swap) : -1;
      if (i >= 0 && act('swap', d.swap)) { cur = M.doc.deal[i].id; paintFocus(); say('Swapped. That was today’s one swap.'); }
      else say('Nothing the same size or bigger is open to swap in.');
    }
    else if (d.plan) { if (!act('planTomorrow', { size: d.plan })) paintNight(); }
    else if (d.rest) { if (!act('planTomorrow', { rest: d.rest === 'on' ? 'planned' : false })) say(d.rest === 'on' ? 'No rest days are left for that week.' : 'Nothing changed.'); }
    else if (d.send) {
      const t = M.move(d.send); b.disabled = true;
      try { room.sendToClaudeSession({ task: d.send, message: t.say }, { deliver: 'userActivation' in MessageEvent.prototype ? 'send' : 'stage' }).then(() => say('Check the channel.')).catch(() => say('This may not have reached Claude.')).finally(() => { b.disabled = false; }); }
      catch (err) { b.disabled = false; say('This may not have reached Claude.'); }
    }
    else if (d.copy) { try { await navigator.clipboard.writeText(M.move(d.copy).say); say('Copied'); } catch (err) { say('Press and hold the words to copy them'); } }
  });
  F.addEventListener('close', () => {
    const id = cur; cur = null; last = null; fmode = 'task';
    /* the row that opened the dialog was redrawn, so hand the keyboard back to it by hand */
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      if ([N, O].some(x => x.open)) return;
      let r = null; try { r = id && document.querySelector(`[data-focus="${CSS.escape(id)}"]`); } catch (e) { r = null; }
      r = r || $('#one'); if (r) r.focus({ preventScroll: true });
    });
  });
  document.addEventListener('toggle', e => { const t = e.target; if (t && t.classList && t.classList.contains('drawer') && t.open) drawSpaces(); }, true);

  /* ---- what the drawers may call ---- */
  LOM.app = {
    get M() { return M; },
    do: act, tick, openFocus, openDrawer, say, burst, chime,
    get sound() { return sound; }, setSound,
    get canSend() { return canSend; },
  };

  /* ---- an edit of this page by Claude reloads it: keep what was open ---- */
  const snapshot = () => {
    let spaces; try { spaces = LOM.spaces && LOM.spaces.snapshot ? LOM.spaces.snapshot() : undefined; } catch (e) { spaces = undefined; }
    return { focus: F.open && fmode === 'task' ? cur : null, night: N.open, more: O.open, drawers: [...document.querySelectorAll('.drawers>.drawer[open]')].map(d => d.id), y: root.scrollY, spaces };
  };
  const restore = s => {
    if (!s || typeof s !== 'object') return;
    (Array.isArray(s.drawers) ? s.drawers : []).forEach(id => { const d = document.getElementById(id); if (d && d.classList.contains('drawer')) d.open = true; });
    try { if (s.spaces !== undefined && LOM.spaces && LOM.spaces.restore) LOM.spaces.restore(s.spaces); } catch (e) { console.error(e); }
    if (typeof s.y === 'number') root.scrollTo(0, s.y);
    if (s.focus) openFocus(s.focus); else if (s.night) openNight(); else if (s.more) openMore();
  };
  const hot = root.claude && root.claude.hot;
  try { if (hot && hot.snapshot) hot.snapshot(snapshot); if (hot && hot.ready) hot.ready(s => { if (ready) restore(s); else hotState = s; }); } catch (e) { /* no hot reload here */ }

  /* ---- boot: read, wait for the saved copy, build, open the day, draw ---- */
  (async () => {
    /* a slow saved copy: show what this device has meanwhile. Nothing can be ticked and no day is opened until it answers. */
    const early = setTimeout(() => { if (!ready) sync(true); }, 700);
    try { await store.init(); } catch (e) { console.error(e); }
    clearTimeout(early);
    ready = true;
    store.onChange(() => { if (!muted) sync(); });
    sync();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
    /* once a minute: a fresh clock, and a new list when the game day turns over */
    setInterval(() => { const was = M.today; sync(true); if (M.today !== was) { sickAsk = false; previewSize = null; drawSpaces(); } }, 60000);
    if (hotState) { restore(hotState); hotState = null; }
    document.body.dataset.ready = '1';
  })();
  (async () => {
    try { room = (root.claude && root.claude.use && await root.claude.use('room')) || null; canSend = !!room && !!room.canSendToClaudeSession && await room.canSendToClaudeSession() === 'available'; if (canSend && F.open && fmode === 'task') paintFocus(); } catch (e) { /* no room here */ }
  })();
})(typeof globalThis !== 'undefined' ? globalThis : this);
