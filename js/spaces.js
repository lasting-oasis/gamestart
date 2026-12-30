/* Long on Me: the four drawers under the top screen. Projects, Me, Skills, Finished.
   LOM.spaces.render(M) fills #space-projects, #space-me, #space-skills and #space-done.
   It writes nothing itself: every change goes through LOM.app (do, openFocus, say, setSound, burst, chime).
   Rendering is piece by piece: a piece of the page is only replaced when its own HTML changed,
   so open lists, the chosen filter, the scroll position and anything being typed stay as they are. */
(function (root) {
  const LOM = (root.LOM = root.LOM || {});
  const CK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13l5 5L20 6"/></svg>';
  const WHO = { you: 'You', marcia: 'Marcia', claude: 'Claude', off: 'Parked' };
  const FILTERS = [['all', 'All'], ['you', 'Needs you'], ['claude', 'With Claude'], ['off', 'Paused']];
  const NAMES = ['projects', 'me', 'skills', 'done'];
  const TOP_LINE = 'These are starting moves, so change any of them. A day off for pain or illness is flat, never a miss.';

  /* what the player chose on this screen. None of it is saved. */
  const st = { M: null, filter: 'all', open: new Set(), secs: {}, bound: null, dlg: {}, form: null, restore: null, hot: false };

  const esc = s => LOM.util.esc(s);
  const app = () => LOM.app || {};
  const call = (name, ...a) => { const o = app(), f = o[name]; return typeof f === 'function' ? f.apply(o, a) : undefined; };
  const act = (...a) => !!call('do', ...a);
  const say = t => { call('say', t); };
  const monthDay = s => LOM.util.at(s).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const weekdayOf = s => LOM.util.at(s).toLocaleDateString('en-US', { weekday: 'long' });
  const monthOf = s => LOM.util.at(s).toLocaleDateString('en-US', { month: 'long' });
  const clock = hm => { const [h, m] = hm.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const still = () => !!root.matchMedia && root.matchMedia('(prefers-reduced-motion:reduce)').matches;
  const sel = k => `[data-k="${String(k).replace(/["\\]/g, '\\$&')}"]`;

  /* Replace a piece only when it changed. Keeps open lists open and the focused button focused. */
  function put(el, html) {
    if (!el || el._h === html) return false;
    const a = root.document.activeElement, k = a && a !== el && el.contains(a) ? a.getAttribute('data-k') : null;
    el.innerHTML = html; el._h = html;
    el.querySelectorAll('details[data-d]').forEach(d => { if (st.open.has(d.getAttribute('data-d'))) d.open = true; });
    if (k) { const n = el.querySelector(sel(k)); if (n) n.focus({ preventScroll: true }); }
    return true;
  }
  const text = (el, t) => { if (el && el._t !== t) { el.textContent = t; el._t = t; } };
  const attr = (el, k, v) => { if (el && el.getAttribute(k) !== String(v)) el.setAttribute(k, v); };

  /* ---------- the skeleton of each drawer, built once ---------- */

  const BUILD = {
    projects(sec) {
      sec.innerHTML =
        `<div class="sp-peak"><div class="sp-sky"><p class="sp-find"></p><svg class="sp-range" role="group" aria-label="Mountain range. Each peak is one group of projects and each dot is a project. Higher means closer to done."></svg></div>` +
        `<div class="sp-key"><span><i style="background:#cf2e20"></i>Next step is yours</span><span><i style="background:#ffce3a"></i>Next step is someone else’s</span><span><i style="background:#0a2f3b"></i>Paused or parked</span><span>Tap a peak to jump to it</span></div></div>` +
        `<div class="sp-band sp-goals"><h3>Goals for the new year</h3><p class="sp-lead">These are my suggestions, and they’re hard on purpose. Change or drop any of them. Every task below feeds one.</p><div class="sp-gl"></div><p class="sp-gone"></p></div>` +
        `<div class="sp-map"><h3>The whole map</h3><div class="sp-seg" role="group" aria-label="Which projects">${FILTERS.map(f => `<button type="button" data-f="${f[0]}" data-k="f:${f[0]}">${f[1]}</button>`).join('')}</div><div class="sp-fams"></div><p class="sp-note"></p></div>`;
      const q = s => sec.querySelector(s);
      const r = { sec, root: sec.firstElementChild, find: q('.sp-find'), svg: q('.sp-range'), gl: q('.sp-gl'), gone: q('.sp-gone'), seg: q('.sp-seg'), fams: q('.sp-fams'), note: q('.sp-note'), famEls: [], famIds: null };
      if (root.ResizeObserver) new root.ResizeObserver(() => { if (st.M) drawRange(r, st.M.src.D); }).observe(r.svg);
      return r;
    },
    me(sec) {
      sec.innerHTML =
        `<p class="sp-lead sp-first">${TOP_LINE}</p><p class="sp-notice" role="status" hidden></p>` +
        `<div class="sp-set"><div class="sp-field"><label for="sp-lights">Lights out by</label><input type="time" id="sp-lights"><p class="sp-hint sp-lights-hint"></p></div>` +
        `<div class="sp-field"><button type="button" class="sp-switch" role="switch" aria-checked="false" data-switch="workdaysTen" data-k="sw:workdaysTen"><i></i><span>Workdays are ten-minute days</span></button><p class="sp-hint">Monday to Friday start as ten-minute days. Weekends stay normal.</p></div></div>` +
        `<div class="sp-areas"></div>`;
      const q = s => sec.querySelector(s);
      const r = { sec, root: sec.firstElementChild, notice: q('.sp-notice'), time: q('#sp-lights'), hint: q('.sp-lights-hint'), sw: q('.sp-switch'), areas: q('.sp-areas'), areaEls: [], areaIds: null, dirty: false };
      const save = () => {
        const t = r.time;
        if (t.validity && t.validity.badInput) return;           /* half typed: leave it alone */
        r.dirty = false;
        if (!st.M || t.value === st.M.settings.lightsOut) return;
        if (act('setSetting', 'lightsOut', t.value)) say(t.value ? `Lights out by ${clock(t.value)}. Saved.` : 'Lights-out time cleared.');
      };
      r.time.addEventListener('input', () => { r.dirty = true; });
      r.time.addEventListener('change', save);
      r.time.addEventListener('blur', () => { if (r.dirty) save(); });
      return r;
    },
    skills(sec) {
      const SK = LOM.model.SK;
      sec.innerHTML =
        `<div class="sp-band sp-sky sp-climb"><h3>What you’re getting good at</h3><p class="sp-lead">Every finished move grows one skill. Only what really got done counts. <span class="sp-all"></span></p>` +
        `<div class="sp-two"><div class="sp-sk">${Object.keys(SK).map(k => `<div class="sp-s" data-skill="${k}"><div class="sp-pk"></div><div><div class="sp-l"><h4>${esc(SK[k][0])}</h4><span></span></div><div class="sp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div><p></p></div></div>`).join('')}</div>` +
        `<div><div class="sp-run"><b></b><div><h4></h4><p></p></div></div><div class="sp-week"></div><h4 class="sp-sub"></h4><ul class="sp-bd"></ul>` +
        `<div class="sp-btns"><button type="button" data-wins data-k="wins">See everything you finished</button><button type="button" class="sp-snd" data-snd data-k="snd"></button></div></div></div></div>`;
      const q = s => sec.querySelector(s);
      return {
        sec, root: sec.firstElementChild, all: q('.sp-all'), rn: q('.sp-run b'), rh: q('.sp-run h4'), rp: q('.sp-run p'), week: q('.sp-week'), bh: q('.sp-sub'), bd: q('.sp-bd'), wins: q('[data-wins]'), snd: q('.sp-snd'),
        sk: [...sec.querySelectorAll('.sp-s')].map(el => ({ k: el.getAttribute('data-skill'), pk: el.querySelector('.sp-pk'), lv: el.querySelector('.sp-l span'), bar: el.querySelector('.sp-bar'), fill: el.querySelector('.sp-bar i'), p: el.querySelector('p') })),
      };
    },
    done(sec) {
      sec.innerHTML = `<div class="sp-band sp-sky"><ul class="sp-ends"></ul></div>`;
      return { sec, root: sec.firstElementChild, ends: sec.querySelector('.sp-ends') };
    },
  };

  const closed = sec => { const d = sec.closest('details'); return !!d && !d.open; };

  function mount(name) {
    const d = root.document, sec = d && d.getElementById('space-' + name);
    if (!sec) return null;
    let r = st.secs[name];
    if (r && r.sec === sec && r.root && r.root.parentNode === sec) return r;
    r = st.secs[name] = BUILD[name](sec);
    st.bound = st.bound || new WeakSet();
    if (!st.bound.has(sec)) {
      st.bound.add(sec);
      sec.addEventListener('click', onClick);
      /* lists opened or closed inside the drawer: remember them (toggle does not bubble, so catch it on the way down) */
      sec.addEventListener('toggle', e => { const k = e.target.getAttribute && e.target.getAttribute('data-d'); if (k) { if (e.target.open) st.open.add(k); else st.open.delete(k); } }, true);
      /* the drawer itself: nothing is drawn while it is closed, so draw when it opens */
      const dr = sec.closest('details');
      if (dr) dr.addEventListener('toggle', () => { if (dr.open && st.M) RENDER[name](st.M); });
    }
    return r;
  }

  /* ---------- Projects ---------- */

  const isDealt = (M, id) => !!M.doc && M.doc.deal.some(x => x.id === id);
  const offSet = D => { const g = D.game || {}; return { paused: new Set(g.paused || []), parked: new Set(g.parked || []), moved: g.moved || {} }; };

  /* the mountain range, as on the old page: one peak per group, one dot per project, higher is closer to done */
  function drawRange(r, D) {
    const svg = r.svg, W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    const sig = W + 'x' + H + '|' + D.fams.map(f => f.id + ':' + f.s + ':' + f.t + ':' + f.ps.map(p => p.pc + p.who + p.name).join(',')).join('|');
    if (r.rangeSig === sig) return;
    r.rangeSig = sig;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const col = p => (p.who === 'off' ? '#0a2f3b' : p.who === 'you' ? '#cf2e20' : '#ffce3a');
    const n = D.fams.length, side = Math.max(8, (W - 1160) / 2), cw = (W - side * 2) / n, base = H - 34, top = 50, rise = base - 26 - top, small = W < 700, rad = small ? 5.6 : 8, gap = rad * 2 + (small ? 1.5 : 3);
    const y = v => base - 20 - v / 100 * rise;
    let o = '';
    D.fams.forEach((f, i) => { if (i % 2) return; const x = side + cw * (i + 1); o += `<path fill="var(--back)" d="M${x - cw * 1.1} ${H}L${x - cw * .35} ${top + rise * .42}L${x} ${top + rise * .3}L${x + cw * .3} ${top + rise * .5}L${x + cw * 1.1} ${H}Z"/>`; });
    o += `<g stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="2 6" opacity=".6"><path d="M0 ${y(100)}H${W}M0 ${y(50)}H${W}"/></g>`;
    let hills = '', dots = '', names = '';
    D.fams.forEach((f, i) => {
      const x = side + cw * (i + .5), m = Math.max(...f.ps.map(p => p.pc)), t = y(Math.max(m, 14)) - rad - (small ? 12 : 18), hw = cw * .66, h = H - t, q = k => t + h * k;
      hills += `<a href="#${esc(f.id)}" aria-label="${esc(f.t)}, ${f.ps.length} projects"><path fill="var(--front)" stroke="var(--sky)" stroke-width="2" d="M${x - hw} ${H}L${x - hw * .62} ${q(.52)}L${x - hw * .5} ${q(.5)}L${x - hw * .16} ${q(.07)}L${x} ${t}L${x + hw * .2} ${q(.09)}L${x + hw * .44} ${q(.42)}L${x + hw * .6} ${q(.5)}L${x + hw} ${H}Z"/>` +
        (m > 60 ? `<path fill="var(--snow)" d="M${x - hw * .16} ${q(.07)}L${x} ${t}L${x + hw * .2} ${q(.09)}L${x + hw * .3} ${q(.225)}L${x + hw * .16} ${q(.17)}L${x + hw * .05} ${q(.25)}L${x - hw * .1} ${q(.165)}L${x - hw * .28} ${q(.225)}Z"/>` : '') + '</a>';
      names += `<text class="on" x="${x}" y="${H - 12}" text-anchor="middle" font-size="${cw < 50 ? 11.5 : cw < 54 ? 12.5 : small ? 13 : 17}">${esc(f.s)}</text>`;
      const b = {}; f.ps.forEach(p => (b[Math.round(p.pc / 7)] = b[Math.round(p.pc / 7)] || []).push(p));
      for (const k in b) {
        const per = Math.max(1, Math.floor(cw * .96 / gap)), L = b[k];
        L.forEach((p, j) => { const row = Math.floor(j / per), c = Math.min(per, L.length - row * per); dots += `<circle cx="${x + (j % per - (c - 1) / 2) * gap}" cy="${y(Math.min(100, k * 7.15)) - row * gap}" r="${rad}" fill="${col(p)}" stroke="#fff" stroke-width="${small ? 1.6 : 2.2}"><title>${esc(p.name)}, ${p.pc}%</title></circle>`; });
      }
    });
    o += hills + `<g pointer-events="none">${names}${dots}</g><text x="${side + 4}" y="${y(100) - 22}" font-size="${small ? 13 : 16}">Built</text>`;
    svg.innerHTML = o;
  }

  /* the open task to do next for one goal: today's list first, then deadlines, then the page's order, long ones last */
  function nextTask(M, gid) {
    const D = M.src.D, off = offSet(D);
    const rank = t => (off.paused.has(t.p) || off.parked.has(t.p) || t.id in off.moved ? 10 : 0) + (isDealt(M, t.id) ? 0 : t.due ? 1 : t.lv === 'hard' ? 3 : 2);
    return D.tasks.filter(t => t.g === gid && !M.isDone(t.id)).map((t, i) => ({ t, i, r: rank(t) }))
      .sort((a, b) => a.r - b.r || (a.t.due && b.t.due && a.t.due !== b.t.due ? (a.t.due < b.t.due ? -1 : 1) : a.i - b.i))
      .map(x => x.t)[0] || null;
  }

  function goalsHTML(M) {
    return M.goals().filter(g => !g.gone).map(g => {
      const n = g.ms.filter(m => M.isDone(m[0])).length, q = nextTask(M, g.id), id = esc(g.id);
      return `<article class="sp-g"><h4>${esc(g.t)}</h4><p class="sp-by">${esc(g.by)}</p>${g.y ? `<p class="sp-yr"><b>For the year:</b> ${esc(g.y)}</p>` : ''}` +
        `<div class="sp-steps" role="img" aria-label="${n} of ${g.ms.length} milestones">${g.ms.map((m, i) => `<i class="${i < n ? 'y' : ''}"></i>`).join('')}</div>` +
        `<details data-d="g:${id}"><summary>${n} of ${g.ms.length} milestones</summary><ul>${g.ms.map(m => `<li><button type="button" data-tick="${esc(m[0])}" data-k="ms:${id}:${esc(m[0])}" aria-pressed="${M.isDone(m[0])}"><i></i><span>${esc(m[1])}</span></button></li>`).join('')}</ul></details>` +
        `<div class="sp-row">${q ? `<button type="button" data-focus="${esc(q.id)}" data-k="go:${id}">Do its next task</button>` : ''}<button type="button" class="sp-lt" data-edit="${id}" data-k="edit:${id}">Change it</button></div></article>`;
    }).join('');
  }
  function goneHTML(M) {
    const off = M.goals().filter(g => g.gone);
    return off.length ? 'Dropped: ' + off.map(g => `<button type="button" data-back="${esc(g.id)}" data-k="back:${esc(g.id)}">Bring back “${esc(g.t)}”</button>`).join('') : '';
  }

  function projectHTML(p, key) {
    return `<article class="sp-p"><div class="sp-a"><h5>${esc(p.name)}</h5><b>${p.pc}%</b></div>` +
      `<div class="sp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.pc}" aria-label="${esc(p.name)}"><i class="${p.est ? 'sp-est' : ''}" style="width:${p.pc}%"></i></div>` +
      `<p class="sp-c">${esc(p.c)}</p><p class="sp-n"><span class="sp-tag sp-${esc(p.who)}">${esc(WHO[p.who] || p.who)}</span>${esc(p.n)}</p>` +
      `<details data-d="p:${esc(key)}"><summary>What’s left</summary><div class="sp-d"><p>${esc(p.l)}</p><p class="sp-c">Last moved ${esc(p.m)}.${p.u ? ` <a href="${esc(p.u)}" target="_blank" rel="noopener">Open it</a>` : ''}</p></div></details></article>`;
  }

  function taskHTML(M, t) {
    const U = LOM.util, D = M.src.D, done = M.isDone(t.id), saved = M.src.ticks[t.id], own = saved ? !!saved.done : !!t.done;
    const mv = M.move(t.id), today = M.today, when = M.when(t.id), id = esc(t.id), moved = (D.game && D.game.moved || {})[t.id];
    let meta = `${U.len(t.min)}, pays ${U.fmt(mv ? mv.v : U.value(t.min))}.`;
    if (done) {
      const cover = !own && t.in ? D.tasks.find(x => x.id === t.in) : null;
      meta = cover ? `Covered by “${esc(cover.t)}”${isDate(when) ? ', done ' + monthDay(when) : ''}.` : `Done${isDate(when) ? ' ' + monthDay(when) : ''}.`;
    } else if (t.due) meta += ` <span class="sp-due">${t.due < today ? 'Planned for ' + U.nice(t.due).split(', ')[1] : t.due === today ? 'Due today' : 'By ' + U.nice(t.due)}.</span>`;
    else meta = esc(meta);
    const tags = (!done && isDealt(M, t.id) ? '<span class="sp-tag sp-in">In today’s list</span>' : '') + (!done && t.lv === 'hard' ? '<span class="sp-tag">A long one</span>' : '');
    const to = moved && M.move(moved);
    const note = to && !done ? `<span class="sp-tn">This is now a Me move under ${esc(to.p)}. Ticking it there ticks this too.</span>` : '';
    const body = `<span class="sp-tt">${esc(t.t)}</span><span class="sp-tm">${meta}</span>${tags ? `<span class="sp-tags">${tags}</span>` : ''}${note}`;
    return `<li class="sp-t${done ? ' sp-done' : ''}"><button type="button" class="sp-tick" data-tick="${id}" data-k="t:${id}" aria-pressed="${done}" aria-label="${done ? 'Undo' : 'Mark done'}: ${esc(t.t)}">${CK}</button>` +
      (done ? `<div class="sp-tb">${body}</div>` : `<button type="button" class="sp-tb" data-focus="${id}" data-k="o:${id}">${body}</button>`) + `</li>`;
  }

  function tasksHTML(M, key, T) {
    if (!T.length) return '';
    const open = T.filter(t => !M.isDone(t.id)).length, done = T.length - open;
    const sum = open ? `${open} open ${open === 1 ? 'task' : 'tasks'}${done ? `, ${done} done` : ''}` : T.length === 1 ? 'Its one task is done' : `All ${T.length} tasks done`;
    return `<details class="sp-tasks" data-d="t:${esc(key)}"><summary>${sum}</summary><ul>${T.map(t => taskHTML(M, t)).join('')}</ul></details>`;
  }

  function famHTML(M, f) {
    const D = M.src.D, off = offSet(D), ok = p => st.filter === 'all' || p.who === st.filter;
    const L = f.ps.map((p, i) => [p, i]).filter(x => ok(x[0]));
    if (!L.length) return '';
    const state = off.paused.has(f.t) ? 'Paused' : off.parked.has(f.t) ? 'Parked' : '';
    const T = st.filter === 'all' || st.filter === 'you' ? D.tasks.filter(t => t.p === f.t) : [];
    return `<div class="sp-fh"><h4>${esc(f.t)}${state ? ` <span class="sp-tag sp-state">${state}</span>` : ''}</h4><span>${L.length} ${L.length === 1 ? 'project' : 'projects'}</span></div>` +
      (state ? `<p class="sp-c sp-why">${state}. Its tasks are not dealt into today’s moves.</p>` : '') +
      `<div class="sp-grid">${L.map(x => projectHTML(x[0], f.id + '/' + x[1])).join('')}</div>` + tasksHTML(M, f.id, T);
  }

  function renderProjects(M) {
    const r = mount('projects'); if (!r || closed(r.sec)) return;
    const D = M.src.D, all = D.fams.flatMap(f => f.ps), near = all.filter(p => p.pc >= 80), nearYou = near.filter(p => p.who === 'you');
    text(r.find, `${all.length} projects and ideas. ${near.length} are 80% built or more, and ${nearYou.length} of those wait on a look or a yes from you.`);
    drawRange(r, D);
    put(r.gl, goalsHTML(M)); put(r.gone, goneHTML(M));
    r.seg.querySelectorAll('[data-f]').forEach(b => attr(b, 'aria-pressed', b.getAttribute('data-f') === st.filter));
    const ids = D.fams.map(f => f.id).join('|');
    if (r.famIds !== ids) {
      r.fams.innerHTML = D.fams.map(f => `<section class="sp-fam" id="${esc(f.id)}"></section>`).join('') + '<section class="sp-fam"></section>';
      r.famEls = [...r.fams.children]; r.famIds = ids;
    }
    D.fams.forEach((f, i) => { const el = r.famEls[i], h = famHTML(M, f); put(el, h); el.hidden = !h; });
    /* tasks whose group is not on the map (none today): still listed, so nothing can go missing */
    const titles = new Set(D.fams.map(f => f.t)), loose = D.tasks.filter(t => !titles.has(t.p)), le = r.famEls[D.fams.length];
    const lh = loose.length && (st.filter === 'all' || st.filter === 'you') ? `<div class="sp-fh"><h4>Other tasks</h4><span></span></div>` + tasksHTML(M, '_loose', loose) : '';
    put(le, lh); le.hidden = !lh;
    text(r.note, `Last updated ${D.updated}. A solid bar is a real count, and the line under it says of what. A striped bar is Claude’s estimate, because there was nothing to count. A full bar means it’s built, not that people have seen it.`);
  }

  /* ---------- Me ---------- */

  /* why a Me move cannot be ticked right now, or '' when it can */
  function meBlocked(M, id) {
    if (M.preMarket) return `Me moves start counting on ${LOM.util.nice(M.open)}, when trading opens.`;
    if (M.status === 'rest') {
      const plan = M.settings.plan || {}, more = plan[M.tomorrow] && plan[M.tomorrow].rest === 'planned';
      return `Today is a rest day, so Me moves are not counted. They count again ${more ? 'after your rest days' : 'tomorrow'}.`;
    }
    if (id && !isDealt(M, id) && !M.doneToday(id) && M.meExtraUsed) return 'One extra Me move a day, and today’s is used.';
    return '';
  }

  function moveHTML(M, m, counts) {
    const U = LOM.util, id = esc(m.id), dealt = isDealt(M, m.id), done = M.doneToday(m.id), why = meBlocked(M, m.id), dayOff = M.preMarket || M.status === 'rest';
    let status = '';
    if (dayOff) status = '';
    else if (dealt) status = done ? 'In today’s list. Done today, and a habit pays once a day.' : 'In today’s list.';
    else if (done) status = 'Done today as your one extra. A habit pays once a day.';
    else status = why || 'It can be today’s one extra.';
    const lights = m.id === (M.src.D.me && M.src.D.me.keystone) && m.ask === 'morning';
    const time = lights ? (M.settings.lightsOut ? ` Your time is ${clock(M.settings.lightsOut)}.` : ' Pick your time above.') : '';
    return `<li class="sp-mv${done ? ' sp-done' : ''}${why ? ' sp-off' : ''}"><button type="button" class="sp-tick" data-tick="${id}" data-k="m:${id}" aria-pressed="${done}"${why ? ' aria-disabled="true"' : ''} aria-label="${done ? 'Undo' : 'Mark done'}: ${esc(m.t)}">${CK}</button>` +
      `<div><p class="sp-mt">${esc(m.t)}</p><p class="sp-mm">${m.min ? U.len(m.min) + ', pays ' : 'Pays '}${U.fmt(m.v)}.${counts ? ' Counts toward the month’s target.' : ''}${esc(time)}</p><p class="sp-mw">${esc(m.w)}</p>` +
      (m.u ? `<p><a href="${esc(m.u)}" target="_blank" rel="noopener">${esc(m.ul || 'Open it')}</a></p>` : '') +
      (status ? `<p class="sp-ms">${esc(status)}</p>` : '') + `</div></li>`;
  }

  function areaHTML(M, a) {
    const c = M.meCount(a.id), g = a.goal || {}, pct = c.target ? Math.min(100, Math.round(c.n / c.target * 100)) : 0, id = esc(a.id);
    const label = `${monthOf(M.preMarket ? M.open : M.today)}: ${c.n} of ${c.target} ${c.unit}`.trim();
    return `<div class="sp-ah"><h4>${esc(a.t)}</h4><button type="button" data-change="${id}" data-k="chg:${id}">Change</button></div>` +
      `<p class="sp-gt">${esc(g.t)}</p><div class="sp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(a.t)}: ${esc(label)}"><i style="width:${pct}%"></i></div>` +
      `<p class="sp-gc">${esc(label)}</p>${g.y ? `<p class="sp-yr"><b>For the year:</b> ${esc(g.y)}</p>` : ''}` +
      `<ul class="sp-moves">${(a.moves || []).map(m => moveHTML(M, m, !!m.n)).join('')}</ul>`;
  }

  function renderMe(M) {
    const r = mount('me'); if (!r || closed(r.sec)) return;
    const me = M.src.D.me || {}, areas = me.areas || [], d = root.document;
    const why = M.preMarket || M.status === 'rest' ? meBlocked(M) : '';
    text(r.notice, why); r.notice.hidden = !why;
    /* the time field is never rebuilt, and never touched while the player is in it */
    const saved = M.settings.lightsOut || '';
    if (d.activeElement !== r.time && !r.dirty && r.time.value !== saved) r.time.value = saved;
    text(r.hint, saved ? `Saved: lights out by ${clock(saved)}.` : 'No time picked yet. The lights-out move uses the time you pick here.');
    attr(r.sw, 'aria-checked', !!M.settings.workdaysTen);
    const ids = areas.map(a => a.id).join('|');
    if (r.areaIds !== ids) {
      r.areas.innerHTML = areas.map(a => `<article class="sp-area" data-area="${esc(a.id)}"></article>`).join('');
      r.areaEls = [...r.areas.children]; r.areaIds = ids;
    }
    areas.forEach((a, i) => put(r.areaEls[i], areaHTML(M, a)));
  }

  /* ---------- Skills ---------- */

  const peak = n => {
    const h = Math.min(54, n ? 20 + n * 7 : 10), y = 62 - h, w = 16 + Math.min(20, n * 4), x = 37;
    return `<svg viewBox="0 0 74 66" aria-hidden="true"><path fill="var(--front)" d="M${x - w} 62L${x - w * .4} ${y + h * .42}L${x} ${y}L${x + w * .34} ${y + h * .36}L${x + w} 62Z"/>${n > 2 ? `<path fill="var(--snow)" d="M${x - w * .2} ${y + h * .21}L${x} ${y}L${x + w * .2} ${y + h * .21}L${x + w * .08} ${y + h * .17}L${x} ${y + h * .29}L${x - w * .09} ${y + h * .16}Z"/>` : ''}${n ? `<path stroke="var(--red)" stroke-width="2.5" fill="none" d="M${x} ${y + 1}V${y - 9 < 1 ? 1 : y - 9}"/><path fill="var(--red)" d="M${x} ${Math.max(1, y - 9)}l11 3.5l-11 3.5z"/>` : ''}<path stroke="var(--ink)" stroke-width="2" d="M2 63H72"/></svg>`;
  };

  /* the last day on which one finished move still continues the run (rest and sick days do not use it up) */
  function keepsUntil(M, last) {
    const days = M.src.days || {}, plan = M.settings.plan || {};
    const rest = d => (days[d] ? days[d].rest === 'planned' || days[d].rest === 'sick' : !!plan[d] && plan[d].rest === 'planned');
    let out = last, between = 0;
    for (let k = 1; k <= 60; k++) {
      const d = LOM.util.shift(last, k);
      if (k - between > 3) break;
      out = d; if (rest(d)) between++;
    }
    return out;
  }

  const winName = (M, id) => {
    const mv = M.move(id); if (mv && mv.t) return mv.t;
    for (const g of M.src.D.goals) for (const m of g.ms) if (m[0] === id) return m[1];
    return id;
  };
  function winsHTML(M) {
    const W = M.stat().W.slice().sort((a, b) => (isDate(a.d) ? a.d : '') < (isDate(b.d) ? b.d : '') ? 1 : -1), by = new Map();
    W.forEach(w => { const k = isDate(w.d) ? w.d : ''; if (!by.has(k)) by.set(k, []); by.get(k).push(w.i); });
    return `<p class="sp-c">${W.length} finished in all.</p>` + [...by].map(([d, L]) => `<h3>${d ? esc(LOM.util.nice(d)) : 'Earlier'}</h3><ul>${L.map(i => `<li>${esc(winName(M, i))}</li>`).join('')}</ul>`).join('');
  }

  function renderSkills(M) {
    const r = mount('skills'); if (!r || closed(r.sec)) return;
    const U = LOM.util, { SK, need, lvl } = LOM.model, s = M.stat(), t = M.today, did = s.per[t] || 0, Y = n => (n === 1 ? 'day' : 'days');
    text(r.all, `${s.all} skill ${s.all === 1 ? 'level' : 'levels'} so far.`);
    r.sk.forEach(x => {
      const v = SK[x.k], xp = s.xp[x.k] || 0, n = lvl(xp), f = xp / need(n + 1) * 100;
      put(x.pk, peak(n)); text(x.lv, `Level ${n}`);
      attr(x.bar, 'aria-label', `${v[0]}, toward level ${n + 1}`); attr(x.bar, 'aria-valuenow', Math.round(f));
      if (x.fill._w !== f) { x.fill.style.width = f + '%'; x.fill._w = f; }
      text(x.p, `${v[1]}. ${need(n + 1) - xp} points to level ${n + 1}.`);
    });
    text(r.rn, String(s.run));
    text(r.rh, s.run ? (did ? `${Y(s.run)} in your run` : `${Y(s.run)}, and it’s still going`) : s.best ? 'A fresh start' : 'No run yet');
    let rp;
    if (s.run && did) rp = `${did} finished today. Two days off in a row won’t break it.`;
    else if (s.run) { const k = keepsUntil(M, s.last); rp = k > t ? `It keeps until ${weekdayOf(k)}, so today can be a day off.` : 'One move today keeps it going.'; }
    else rp = s.best ? `Your best is ${s.best} ${Y(s.best)}, and it stays yours.` : 'One task starts it. An easy one counts the same.';
    text(r.rp, rp);
    put(r.week, [...Array(7)].map((_, i) => { const d = U.shift(t, i - 6), n = s.per[d]; return `<div><b class="${n ? 'y' : ''}">${n || ''}</b><span class="${i === 6 ? 'sp-td' : ''}">${U.at(d).toLocaleDateString('en-US', { weekday: 'short' })}</span></div>`; }).join(''));
    text(r.bh, `${s.bd.filter(b => b[1]).length} of ${s.bd.length} badges`);
    put(r.bd, s.bd.map(b => `<li class="${b[1] ? 'y' : ''}"><i>${CK}</i><span>${esc(b[0])}${b[1] ? '' : '<span class="sp-sr">, not yet</span>'}</span></li>`).join(''));
    r.wins.hidden = !s.W.length;
    sound();
  }
  function sound() {
    const r = st.secs.skills, on = !!app().sound;
    if (r) { text(r.snd, on ? 'Sound is on' : 'Turn on sound'); attr(r.snd, 'aria-pressed', on); }
  }

  /* ---------- Finished ---------- */

  function renderDone(M) {
    const r = mount('done'); if (!r || closed(r.sec)) return;
    put(r.ends, (M.src.D.ends || []).map(e => `<li><b>${esc(e[0])}</b>${esc(e[1])}</li>`).join(''));
  }

  const RENDER = { projects: renderProjects, me: renderMe, skills: renderSkills, done: renderDone };

  /* ---------- the dialogs this file owns: goal editor, area editor, everything finished ---------- */

  function dialog(kind) {
    if (st.dlg[kind] && st.dlg[kind].isConnected) return st.dlg[kind];
    const d = root.document.createElement('dialog');
    d.className = 'sp-dlg sp-' + kind; d.setAttribute('aria-labelledby', 'sp-' + kind + '-h');
    const row = extra => `<p class="sp-err" role="alert"></p><div class="sp-row"><button type="button" class="sp-pri" data-save>Save</button>${extra}<button type="button" data-cancel>Cancel</button></div>`;
    if (kind === 'goal') d.innerHTML = `<div class="sp-b"><h2 id="sp-goal-h">Change this goal</h2><label for="sp-goal-t">The goal<textarea id="sp-goal-t" maxlength="120"></textarea></label><label for="sp-goal-by">How you’ll know, and by when<textarea id="sp-goal-by" maxlength="160"></textarea></label><label for="sp-goal-y">The line for the whole year<textarea id="sp-goal-y" maxlength="160"></textarea></label>${row('<button type="button" data-drop>Drop this goal</button>')}</div>`;
    else if (kind === 'area') d.innerHTML = `<div class="sp-b"><h2 id="sp-area-h"></h2><label for="sp-area-t">This month’s target, in words<textarea id="sp-area-t" maxlength="120"></textarea></label><label for="sp-area-n">The number to reach this month<input id="sp-area-n" type="number" inputmode="numeric" min="1" max="9999" step="1"></label><label for="sp-area-y">The line for the whole year<textarea id="sp-area-y" maxlength="160"></textarea></label><div class="sp-mf"></div>${row('')}</div>`;
    else d.innerHTML = `<div class="sp-b"><div class="sp-x"><h2 id="sp-wins-h">Everything you finished</h2><button type="button" data-cancel>Close</button></div><div class="sp-wl"></div></div>`;
    d.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-cancel')) d.close();
      else if (kind === 'goal' && (b.hasAttribute('data-save') || b.hasAttribute('data-drop'))) saveGoal(b.hasAttribute('data-drop'));
      else if (kind === 'area' && b.hasAttribute('data-save')) saveArea();
    });
    d.addEventListener('close', () => { if (st.form && st.form.kind === kind) st.form = null; });
    root.document.body.append(d);
    return (st.dlg[kind] = d);
  }
  const show = d => { if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); } };
  const field = (d, id) => d.querySelector('#' + id);

  function openGoal(id, v) {
    const M = st.M, g = M && M.goals().find(x => x.id === id); if (!g) return;
    const d = dialog('goal'); v = v || {};
    field(d, 'sp-goal-t').value = v.t != null ? v.t : g.t || '';
    field(d, 'sp-goal-by').value = v.by != null ? v.by : g.by || '';
    field(d, 'sp-goal-y').value = v.y != null ? v.y : g.y || '';
    d.querySelector('.sp-err').textContent = '';
    st.form = { kind: 'goal', id };
    show(d);
  }
  function saveGoal(drop) {
    const d = dialog('goal'), id = st.form && st.form.id; if (!id) return d.close();
    const t = field(d, 'sp-goal-t').value.trim(), by = field(d, 'sp-goal-by').value.trim(), y = field(d, 'sp-goal-y').value.trim();
    if (!t) { d.querySelector('.sp-err').textContent = 'Write the goal first.'; field(d, 'sp-goal-t').focus(); return; }
    const ok = act('setGoal', id, { t, by, y, gone: drop });
    d.close();
    if (ok) say(drop ? 'Dropped' : 'Saved');
  }

  function openArea(id, v) {
    const M = st.M, a = M && ((M.src.D.me || {}).areas || []).find(x => x.id === id); if (!a) return;
    const d = dialog('area'), g = a.goal || {}; v = v || {};
    field(d, 'sp-area-h').textContent = `Change ${a.t}`;
    field(d, 'sp-area-t').value = v.t != null ? v.t : g.t || '';
    field(d, 'sp-area-n').value = v.n != null ? v.n : g.n || '';
    field(d, 'sp-area-y').value = v.y != null ? v.y : g.y || '';
    d.querySelector('.sp-mf').innerHTML = (a.moves || []).map((m, i) => `<label for="sp-mv-${i}">Move ${i + 1}<input id="sp-mv-${i}" type="text" maxlength="90" data-move="${esc(m.id)}" value="${esc(v.moves && v.moves[m.id] != null ? v.moves[m.id] : m.t)}"></label>`).join('');
    d.querySelector('.sp-err').textContent = '';
    st.form = { kind: 'area', id };
    show(d);
  }
  function saveArea() {
    const d = dialog('area'), M = st.M, id = st.form && st.form.id, a = M && id && ((M.src.D.me || {}).areas || []).find(x => x.id === id);
    if (!a) return d.close();
    const err = (msg, el) => { d.querySelector('.sp-err').textContent = msg; el.focus(); };
    const tEl = field(d, 'sp-area-t'), nEl = field(d, 'sp-area-n'), t = tEl.value.trim(), n = Number(nEl.value), y = field(d, 'sp-area-y').value.trim();
    if (!t) return err('Write the target first.', tEl);
    if (!Number.isInteger(n) || n < 1 || n > 9999) return err('The number has to be a whole number, 1 or more.', nEl);
    const cur = M.settings.me || {}, moves = { ...(cur.moves || {}) };
    for (const el of d.querySelectorAll('[data-move]')) {
      const mid = el.getAttribute('data-move'), mt = el.value.trim(), m = a.moves.find(x => x.id === mid);
      if (!mt) return err('Every move needs a few words.', el);
      if (m && (mt !== m.t || moves[mid])) moves[mid] = { ...(moves[mid] || {}), t: mt };
    }
    const ok = act('setSetting', 'me', { ...cur, areas: { ...(cur.areas || {}), [id]: { ...((cur.areas || {})[id] || {}), t, n, y } }, moves });
    d.close();
    if (ok) say('Saved');
  }

  function openWins() {
    if (!st.M) return;
    const d = dialog('wins'); put(d.querySelector('.sp-wl'), winsHTML(st.M)); show(d); d.scrollTop = 0;
  }

  /* claude.hot: when the artifact is swapped for a new version, an open form comes back with what was typed */
  /* the shell owns claude.hot and asks for this through LOM.spaces.snapshot / restore */
  function hookHot() {}
  function snapshot() {
    const f = st.form, d = f && st.dlg[f.kind]; if (!f || !d || !d.open) return {};
    if (f.kind === 'goal') return { sp: { kind: 'goal', id: f.id, t: field(d, 'sp-goal-t').value, by: field(d, 'sp-goal-by').value, y: field(d, 'sp-goal-y').value } };
    if (f.kind === 'area') return { sp: { kind: 'area', id: f.id, t: field(d, 'sp-area-t').value, n: field(d, 'sp-area-n').value, y: field(d, 'sp-area-y').value, moves: Object.fromEntries([...d.querySelectorAll('[data-move]')].map(el => [el.getAttribute('data-move'), el.value])) } };
    return {};
  }
  function restore() {
    const s = st.restore; if (!s || !st.M) return;
    st.restore = null;
    if (s.sp && s.sp.kind === 'goal') openGoal(s.sp.id, s.sp);
    else if (s.sp && s.sp.kind === 'area') openArea(s.sp.id, s.sp);
    else if (s.eg) openGoal(s.eg, s);          /* the shape the old page saved */
  }

  /* ---------- clicks ---------- */

  function tick(id, btn) {
    const M = st.M, kind = M && M.kindOf(id); if (!kind) return;
    if (btn.getAttribute('aria-disabled') === 'true' || kind === 'me') { const why = kind === 'me' ? meBlocked(M, id) : ''; if (why) return say(why); }
    const dealt = isDealt(M, id), on = kind === 'me' ? !M.doneToday(id) : dealt ? !M.doc.done[id] : !M.isDone(id);
    if (kind === 'task' && !on) {
      const t = M.src.D.tasks.find(x => x.id === id), saved = M.src.ticks[id], own = saved ? !!saved.done : !!(t && t.done), cover = t && t.in && !own && M.src.D.tasks.find(x => x.id === t.in);
      if (cover) return say(`This one is covered by “${cover.t}”. Undo that one to open it again.`);
    }
    const it = M.item(id), { SK, lvl } = LOM.model;
    let up = false, n1 = 0;
    if (on && it && SK[it.s]) { const x = M.stat().xp[it.s] || 0; n1 = lvl(x + it.p); up = n1 > lvl(x); }
    const sec = btn.closest('.space'), k = btn.getAttribute('data-k');
    if (!act('tick', id)) return;
    const el = (sec && k && sec.querySelector(sel(k))) || btn;
    if (el.isConnected) el.focus({ preventScroll: true });
    if (on && it && SK[it.s]) {
      say(up ? `Level ${n1}: ${SK[it.s][0]}` : `+${it.p} ${SK[it.s][0]}`);
      if (up) call('burst', el, true);          /* confetti is for level-ups only */
      call('chime', up);
    }
  }

  function jump(id) {
    const r = mount('projects'); if (!r) return false;
    const D = st.M && st.M.src.D; if (!D || !D.fams.some(f => f.id === id)) return false;
    const dr = r.sec.closest('details'); if (dr && !dr.open) dr.open = true;
    if (st.filter !== 'all') st.filter = 'all';
    renderProjects(st.M);
    const el = r.famEls[D.fams.findIndex(f => f.id === id)];
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' });
    return true;
  }

  function onClick(e) {
    const M = st.M; if (!M) return;
    const peakLink = e.target.closest('.sp-range a');
    if (peakLink) { e.preventDefault(); jump((peakLink.getAttribute('href') || '').slice(1)); return; }
    const b = e.target.closest('button'); if (!b) return;
    const g = k => b.getAttribute(k);
    if (b.hasAttribute('data-tick')) tick(g('data-tick'), b);
    else if (b.hasAttribute('data-focus')) call('openFocus', g('data-focus'));
    else if (b.hasAttribute('data-f')) { st.filter = g('data-f'); renderProjects(M); }
    else if (b.hasAttribute('data-edit')) openGoal(g('data-edit'));
    else if (b.hasAttribute('data-back')) { if (act('setGoal', g('data-back'), { gone: false })) say('It’s back'); }
    else if (b.hasAttribute('data-change')) openArea(g('data-change'));
    else if (b.hasAttribute('data-switch')) { const on = b.getAttribute('aria-checked') !== 'true'; if (act('setSetting', g('data-switch'), on)) say(on ? 'Workdays start as ten-minute days.' : 'Workdays start as normal days.'); }
    else if (b.hasAttribute('data-wins')) openWins();
    else if (b.hasAttribute('data-snd')) { call('setSound', !app().sound); sound(); call('chime', true); }
  }

  /* ---------- the interface ---------- */

  function render(M) {
    if (!M || !root.document) return;
    if (M === st.M) return sound();             /* the same model twice: only the sound label can have changed */
    st.M = M;
    hookHot();
    NAMES.forEach(n => RENDER[n](M));
    const w = st.dlg.wins; if (w && w.open) put(w.querySelector('.sp-wl'), winsHTML(M));
    restore();
  }

  /* Open one drawer, and scroll to a project group in it when one is named: open('projects', 'ideas'). */
  function open(name, anchor) {
    const r = mount(name); if (!r) return false;
    const dr = r.sec.closest('details'); if (dr && !dr.open) dr.open = true;
    if (st.M) RENDER[name](st.M);
    if (anchor) return jump(anchor);
    if (r.sec.scrollIntoView) r.sec.scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' });
    return true;
  }

  /* a link to a project group from anywhere on the page (the task "Close five ideas" links to #ideas) */
  if (root.addEventListener && root.document) root.addEventListener('hashchange', () => { const id = decodeURIComponent((root.location.hash || '').slice(1)); if (id && st.M) jump(id); });

  const spaces = { render, open, jump };
  spaces.snapshot = snapshot;
  spaces.restore = s => { st.restore = s || null; restore(); };
  LOM.spaces = spaces;
  if (typeof module !== 'undefined') module.exports = spaces;
})(typeof globalThis !== 'undefined' ? globalThis : this);
