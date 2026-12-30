/* Long on Me: saving. As a Claude artifact the page saves to the artifact's database, so the phone and the
   computer match. Anywhere else (GitHub Pages) it saves on this device only. Either way every doc is also
   mirrored in localStorage, in the old page's shapes, so nothing already saved on a device is lost.
     map-ticks    {[task or milestone id]: {done, day, at}}
     map-goals    {[goal id]: {t, by, y?, gone}}
     map-days     {[YYYY-MM-DD]: day doc}
     map-settings {game: settings doc}
     map-outbox   writes that have not reached the database yet (only used with the database) */
(function (root) {
  'use strict';
  const COLS = ['ticks', 'goals', 'days', 'settings'];
  const KEY = { ticks: 'map-ticks', goals: 'map-goals', days: 'map-days', settings: 'map-settings' };
  const OUTBOX = 'map-outbox';
  const WAIT = 10000;   /* how long init waits for the database before the page goes on with what this device has */
  const GRACE = 5000;   /* how long after a write lands an older snapshot may not undo it */
  const KEEP = 14 * 864e5; /* an unsent write older than this is dropped instead of sent */

  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const clone = o => JSON.parse(JSON.stringify(o));
  const same = (a, b) => {
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]));
  };
  const get = k => { try { const v = JSON.parse(root.localStorage.getItem(k)); return isObj(v) ? v : {}; } catch (e) { return {}; } };
  const put = (k, v) => { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode or full: memory still holds it */ } };

  const mem = { ticks: {}, goals: {}, days: {}, settings: {} };
  const raw = {};                 /* the last snapshot of each collection, as the database sent it */
  const pending = new Map();      /* 'col/id' -> {col, id, doc, t, state: 'queued'|'sending'|'sent'|'failed', until} */
  const listeners = new Set();
  const fresh = {};               /* collections the database itself (not its cache) has answered for */
  let db = null, started = null, loaded = false, sending = null, seen = null, expect = false;

  /* Two devices changed the same doc. `o` is this device's doc, `b` what the doc was when this device
     changed it, `t` what the database holds now. Every change either side made is kept; where both
     changed the same field, this device's wins, except in a doc both made from nothing (the first one
     saved keeps its list, and the ticks of both are kept). */
  const merge3 = (o, b, t) => {
    if (same(o, t)) return o;
    if (same(o, b)) return t;
    if (same(t, b)) return o;
    if (isObj(o) && isObj(t)) {
      const bb = isObj(b) ? b : {}, out = {};
      new Set([...Object.keys(o), ...Object.keys(t)]).forEach(k => { const v = merge3(o[k], bb[k], t[k]); if (v !== undefined) out[k] = v; });
      return out;
    }
    return b === undefined ? t : o;
  };

  const emit = () => listeners.forEach(fn => { try { fn(); } catch (e) { if (root.console) root.console.error(e); } });
  const load = () => { if (loaded) return; loaded = true; COLS.forEach(c => { mem[c] = get(KEY[c]); }); };

  const saveOutbox = () => {
    const out = {};
    pending.forEach((p, key) => { if (p.state !== 'sent') out[key] = { col: p.col, id: p.id, doc: p.doc, t: p.t, ...(p.base === undefined ? {} : { base: p.base }) }; });
    put(OUTBOX, out);
  };
  const loadOutbox = () => {
    const now = Date.now();
    Object.entries(get(OUTBOX)).forEach(([key, p]) => {
      if (!isObj(p) || !COLS.includes(p.col) || typeof p.id !== 'string' || !isObj(p.doc) || !(now - p.t < KEEP)) return;
      pending.set(key, { col: p.col, id: p.id, doc: p.doc, base: isObj(p.base) ? p.base : undefined, t: p.t, state: 'queued', until: 0 });
      mem[p.col] = { ...mem[p.col], [p.id]: p.doc };
    });
  };

  /* What the database says, with this device's own unlanded writes laid over it. */
  function merge(col) {
    if (!raw[col]) return;
    const next = { ...raw[col] }, now = Date.now();
    let moved = false;
    [...pending].forEach(([key, p]) => {
      if (p.col !== col) return;
      if (same(next[p.id], p.doc)) { if (p.state !== 'sending') { pending.delete(key); moved = true; } return; }
      if (p.state === 'sent') {
        if (now > p.until) { pending.delete(key); return; }   /* someone wrote after us: theirs stands */
        next[p.id] = p.doc; return;
      }
      /* not landed yet: lay this device's change over what the database holds now */
      const m = merge3(p.doc, p.base, next[p.id]);
      if (m === undefined) { pending.delete(key); moved = true; return; }
      if (!same(m, p.doc) || !same(p.base, next[p.id])) {
        pending.set(key, { col, id: p.id, doc: m, base: next[p.id] === undefined ? undefined : clone(next[p.id]), t: p.t, state: p.state === 'failed' ? 'failed' : 'queued', until: 0 });
        moved = true;
      }
      next[p.id] = m;
    });
    if (moved) saveOutbox();
    if (!same(mem[col], next)) { mem[col] = next; put(KEY[col], next); emit(); }
    if ([...pending.values()].some(p => p.state === 'queued')) flush().catch(() => {});
  }

  function onSnap(col, s) {
    const docs = (s && s.docs) || [], cached = !!(s && s.metadata && s.metadata.fromCache);
    if (cached && !docs.length) return;   /* an empty cache says nothing about what is saved */
    const next = {};
    docs.forEach(x => { const v = x.data(); if (isObj(v)) next[x.id] = v; });
    raw[col] = next;
    if (!cached) fresh[col] = true;
    merge(col);
    if (!cached && seen) seen(col);
  }

  /* One doc at a time, oldest first. A newer write to the same doc replaces the older one in the queue. */
  function flush() {
    if (!db) return Promise.resolve();
    if (sending) return sending;
    sending = (async () => {
      let failed = 0;
      await null;   /* so `sending` is set before the loop can finish and clear it */
      for (;;) {
        /* nothing is sent for a collection until the database itself has said what it holds */
        const hit = [...pending].find(([, p]) => p.state === 'queued' && fresh[p.col]);
        if (!hit) break;
        const [key, p] = hit;
        p.state = 'sending';
        try {
          await db.doc(p.col + '/' + p.id).set(p.doc);
          if (pending.get(key) === p) {
            p.state = 'sent'; p.until = Date.now() + GRACE;
            root.setTimeout(() => merge(p.col), GRACE + 50);
          }
        } catch (e) {
          failed++;
          if (pending.get(key) === p) p.state = 'failed';
        }
        saveOutbox();
      }
      sending = null;
      if (failed) throw new Error('Saved on this device only');
    })();
    return sending;
  }
  const retry = () => {
    let any = false;
    pending.forEach(p => { if (p.state === 'failed') { p.state = 'queued'; any = true; } });
    if (any) flush().catch(() => {});
  };

  const store = {
    cloud: false,     /* true when the artifact's database is in use */
    offline: false,   /* true when the database did not answer in time; this device's copy is shown meanwhile */

    /* Resolves after the first real read of all four collections, or at once when there is no database, or after 10 s. */
    init() {
      if (started) return started;
      load();
      started = new Promise(resolve => {
        let done = false, timer = 0;
        const finish = offline => { if (done) return; done = true; store.offline = offline; root.clearTimeout(timer); resolve(); };
        const claude = root.claude;
        if (!claude || typeof claude.use !== 'function') return finish(false);
        expect = true; loadOutbox();   /* a change made before the database answers waits in the outbox */
        timer = root.setTimeout(() => finish(true), WAIT);
        Promise.resolve().then(() => claude.use('db')).then(d => {
          if (!d) return finish(false);
          db = d; store.cloud = true;
          const got = new Set();
          seen = col => {
            got.add(col);
            if (got.size < COLS.length) return;
            if (!done) finish(false);
            else if (store.offline) { store.offline = false; emit(); }
          };
          COLS.forEach(col => { try { db.collection(col).onSnapshot(s => onSnap(col, s), () => {}); } catch (e) { /* this collection stays local */ } });
          flush().catch(() => {});
          if (root.addEventListener) root.addEventListener('online', retry);
        }, () => finish(false));
      });
      return started;
    },

    /* current docs by id. Copies of the top level: callers may not change the docs themselves. */
    all() { load(); return { ticks: { ...mem.ticks }, goals: { ...mem.goals }, days: { ...mem.days }, settings: { ...mem.settings } }; },

    /* [{col, id, doc}] -> memory and localStorage at once, then the database. Rejects when a doc could not be sent. */
    write(writes) {
      load();
      const list = (Array.isArray(writes) ? writes : []).filter(w => w && COLS.includes(w.col) && typeof w.id === 'string' && w.id && isObj(w.doc));
      if (!list.length) return Promise.resolve();
      const touched = new Set(), now = Date.now();
      list.forEach(w => {
        const doc = clone(w.doc), key = w.col + '/' + w.id, was = pending.get(key);
        /* what the doc was before this device touched it: the database's copy, or else this device's last one */
        const base = was && was.state !== 'sent' ? was.base : raw[w.col] ? raw[w.col][w.id] : mem[w.col][w.id];
        mem[w.col] = { ...mem[w.col], [w.id]: doc };
        touched.add(w.col);
        if (expect) pending.set(key, { col: w.col, id: w.id, doc, base: base === undefined ? undefined : clone(base), t: now, state: 'queued', until: 0 });
      });
      touched.forEach(c => put(KEY[c], mem[c]));
      if (expect) saveOutbox();
      emit();
      if (!db) return Promise.resolve();
      pending.forEach(p => { if (p.state === 'failed') p.state = 'queued'; });
      return flush();   /* a send already under way picks these up too */
    },

    /* fn() after any change, made here or arriving from another device or tab. Returns a function that stops it. */
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };

  /* without the database, another tab of the same browser is the only other writer */
  if (root.addEventListener) root.addEventListener('storage', e => {
    if (db || !loaded) return;
    const col = COLS.find(c => KEY[c] === e.key);
    if (!col) return;
    const next = get(KEY[col]);
    if (same(next, mem[col])) return;
    mem[col] = next; emit();
  });

  root.LOM = root.LOM || {}; root.LOM.store = store;
  if (typeof module !== 'undefined' && module.exports) module.exports = store;
})(typeof globalThis !== 'undefined' ? globalThis : this);
