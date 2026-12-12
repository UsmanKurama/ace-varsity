/* Ace Varsity — ACE POINTS client.
   This file never calculates, stores or sends a points amount. It only reports WHAT the user did
   (an activity key and what it was done to); the database decides whether it earns anything and how much
   (docs/rewards/README.md). Values shown here always come back from the server.

   Public API (window.AVRewards):
     track(activityKey, { refType, refId })   report a client-claimed activity (e.g. 'use_cgpa_calculator')
     startReading({ activity, refType, refId, scrollEl })   prove genuine reading of a page / article
     refresh()    re-read balance and show any new "+N ACE POINTS" toasts
     summary()    the signed-in user's totals (null when signed out)
   Static pages need nothing: if an enabled activity in the registry has a page_pattern matching the URL,
   reading is tracked automatically. */
(function () {
  'use strict';
  if (window.AVRewards) return;

  var BEAT_MS = 10000, ACTIVE_WINDOW_MS = 30000, PULL_GAP_MS = 20000;
  var uid = null, sb = null, ready = null, lastPull = 0, pulling = false, summaryCache = null, chip = null;

  function sbc() { return window.supabaseReady.then(function () { return window.supabase; }); }
  function fmt(n) { return Number(n || 0).toLocaleString('en-NG'); }
  function store(op, k, v) { try { return op === 'get' ? sessionStorage.getItem(k) : sessionStorage.setItem(k, v); } catch (e) { return null; } }

  async function init() {
    if (ready) return ready;
    ready = (async function () {
      try {
        sb = await sbc();
        var s = await sb.auth.getSession();
        uid = s && s.data && s.data.session ? s.data.session.user.id : null;
        if (!uid) return null;
        css(); mountChip(); realtime(); refresh(true);
        autoPage();
        document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - lastPull > PULL_GAP_MS) refresh(); });
        return uid;
      } catch (e) { return null; }
    })();
    return ready;
  }

  function css() {
    if (document.getElementById('av-rw-css')) return;
    var l = document.createElement('link'); l.id = 'av-rw-css'; l.rel = 'stylesheet'; l.href = '/css/components/rewards.css';
    document.head.appendChild(l);
  }

  /* ---------------- rpc helper ---------------- */
  async function rpc(name, args) {
    var r = await sb.rpc(name, args || {});
    if (r.error) throw r.error;
    return r.data;
  }

  /* ---------------- toasts ---------------- */
  function box() {
    var b = document.getElementById('avRwToasts');
    if (!b) {
      b = document.createElement('div'); b.id = 'avRwToasts'; b.className = 'av-rw-toasts';
      b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite'); b.setAttribute('aria-atomic', 'false');
      document.body.appendChild(b);
    }
    return b;
  }
  function toast(kind, big, small, icon) {
    var b = box();
    while (b.children.length >= 3) b.removeChild(b.firstChild);
    var t = document.createElement('div'); t.className = 'av-rw-toast av-rw-toast--' + kind;
    var i = document.createElement('i'); i.className = icon; i.setAttribute('aria-hidden', 'true');
    var w = document.createElement('div'); w.className = 'av-rw-toast__t';
    var s1 = document.createElement('strong'); s1.textContent = big; w.appendChild(s1);
    if (small) { var s2 = document.createElement('span'); s2.textContent = small; w.appendChild(s2); }
    t.appendChild(i); t.appendChild(w); b.appendChild(t);
    setTimeout(function () { t.classList.add('is-out'); setTimeout(function () { t.remove(); }, 350); }, kind === 'ach' ? 6500 : 4200);
  }
  function showTx(t) {
    var amt = Number(t.amount);
    if (t.tx_type === 'achievement') {
      toast('ach', 'ACHIEVEMENT UNLOCKED: ' + String(t.title || '').replace(/^Achievement unlocked:\s*/i, '').toUpperCase(), '+' + fmt(amt) + ' ACE POINTS', 'fas fa-trophy');
    } else if (amt > 0 && Number(t.multiplier) > 1 && t.verified) {
      toast('mult', '+' + fmt(amt) + ' ACE POINTS | ' + Number(t.multiplier) + 'x VERIFIED REWARD', t.title, 'fas fa-bolt');
    } else if (amt > 0) {
      toast('pts', '+' + fmt(amt) + ' ACE POINTS EARNED', t.title, 'fas fa-coins');
    } else if (amt < 0 && (t.tx_type === 'reversal' || t.tx_type === 'admin_deduct')) {
      toast('adj', amt.toLocaleString('en-NG') + ' ACE POINTS ADJUSTMENT', t.title, 'fas fa-scale-balanced');
    }
  }

  /* ---------------- balance chip in the navbar ---------------- */
  function mountChip() {
    var tries = 0;
    (function look() {
      var menu = document.getElementById('userMenu');
      if (!menu) { if (tries++ < 60) setTimeout(look, 250); return; }
      if (document.getElementById('avApChip')) return;
      chip = document.createElement('a'); chip.id = 'avApChip'; chip.className = 'av-ap-chip'; chip.href = '/pages/auth/rewards.html';
      chip.setAttribute('aria-label', 'Your Ace Points');
      chip.innerHTML = '<i class="fas fa-coins" aria-hidden="true"></i><b>AP</b> <span id="avApNum">–</span>';
      menu.parentNode.insertBefore(chip, menu);
      if (summaryCache) paintChip();
    })();
  }
  function paintChip() {
    var n = document.getElementById('avApNum');
    if (n && summaryCache) n.textContent = fmt(summaryCache.available);
  }

  /* ---------------- pull new transactions (the single path that produces toasts) ---------------- */
  async function refresh(quiet) {
    if (!uid || pulling) return;
    pulling = true; lastPull = Date.now();
    try {
      var rows = await rpc('rewards_pull_new');
      (rows || []).forEach(showTx);   // also shows anything earned elsewhere (other device/tab) in the last 10 minutes
      summaryCache = await rpc('rewards_my_summary');
      paintChip();
      document.dispatchEvent(new CustomEvent('av:rewards', { detail: summaryCache }));
    } catch (e) { /* rewards are optional: never disturb the page */ }
    pulling = false;
  }

  function realtime() {
    try {
      if (!sb.channel) return;
      sb.channel('av-rw-' + uid)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'points_transactions', filter: 'user_id=eq.' + uid }, function () { refresh(); })
        .subscribe();
    } catch (e) { /* falls back to refresh after actions and on tab focus */ }
  }

  /* ---------------- client-claimed activities ---------------- */
  async function track(activity, opts) {
    await init(); if (!uid) return { status: 'auth_required' };
    opts = opts || {};
    try {
      var r = await rpc('rewards_track', { p_activity: activity, p_ref_type: opts.refType || null, p_ref_id: opts.refId == null ? null : String(opts.refId), p_meta: {} });
      if (r && r.status === 'awarded') setTimeout(refresh, 400);
      return r || { status: 'error' };
    } catch (e) { return { status: 'error' }; }
  }

  /* ---------------- genuine reading ---------------- */
  var active = null;
  function startReading(o) {
    return init().then(async function () {
      if (!uid || active) return null;
      var st;
      try { st = await rpc('rewards_read_start', { p_activity: o.activity, p_ref_type: o.refType || null, p_ref_id: String(o.refId) }); } catch (e) { return null; }
      if (!st || st.status !== 'started') return st;
      var sid = st.session, need = st.required_seconds, minScroll = st.min_scroll_pct || 0;
      var lastBeat = Date.now(), lastAct = Date.now(), activeAcc = 0, activeTick = Date.now(), maxScroll = 0, done = false, timer = null;
      active = { stop: stop };

      function onAct() { lastAct = Date.now(); }
      ['scroll', 'mousemove', 'keydown', 'touchstart', 'click', 'wheel'].forEach(function (ev) { window.addEventListener(ev, onAct, { passive: true }); });
      function scrollPct() {
        var el = o.scrollEl ? document.querySelector(o.scrollEl) : null, vh = window.innerHeight || 1;
        if (el) { var r = el.getBoundingClientRect(); return Math.max(0, Math.min(100, ((vh - r.top) / Math.max(r.height, 1)) * 100)); }
        var de = document.documentElement, h = Math.max(de.scrollHeight - vh, 1);
        return Math.max(0, Math.min(100, ((window.pageYOffset || de.scrollTop) / h) * 100));
      }
      // "engaged" = tab visible AND the person did something in the last 30 seconds
      function engaged() { return !document.hidden && Date.now() - lastAct < ACTIVE_WINDOW_MS; }
      function sample() {
        var now = Date.now();
        if (engaged()) activeAcc += Math.min(now - activeTick, 2500) / 1000;
        activeTick = now;
        maxScroll = Math.max(maxScroll, scrollPct());
      }
      var sampler = setInterval(sample, 1000);

      async function beat() {
        sample();
        var delta = Math.round(activeAcc); activeAcc = 0; lastBeat = Date.now();
        if (delta < 1) return;
        try {
          var hb = await rpc('rewards_read_heartbeat', { p_session: sid, p_active_delta: delta, p_scroll: Math.round(maxScroll) });
          if (!hb || ['rejected', 'unknown_session', 'completed', 'auth_required'].indexOf(hb.status) > -1) return stop();
          if (hb.status === 'ok' && hb.active_seconds >= need && maxScroll >= minScroll) complete();
        } catch (e) { /* try again next beat */ }
      }
      async function complete() {
        if (done) return; done = true;
        try {
          var r = await rpc('rewards_read_complete', { p_session: sid, p_scroll: Math.round(maxScroll) });
          if (r && r.status === 'not_ready') { done = false; return; }
          if (r && r.status === 'awarded') setTimeout(refresh, 300);
        } catch (e) { done = false; return; }
        stop();
      }
      function stop() {
        clearInterval(timer); clearInterval(sampler); active = null;
        ['scroll', 'mousemove', 'keydown', 'touchstart', 'click', 'wheel'].forEach(function (ev) { window.removeEventListener(ev, onAct); });
      }
      timer = setInterval(beat, BEAT_MS);
      return { status: 'tracking' };
    });
  }

  /* ---------------- static pages: registry decides which pages pay for reading ---------------- */
  async function autoPage() {
    var path = location.pathname.toLowerCase().replace(/\.html$/, '').replace(/\/+$/, '') || '/';
    var ck = 'av-rw-page:' + path, hit = store('get', ck), cfg = null;
    try {
      if (hit) cfg = JSON.parse(hit);
      else {
        var rows = await rpc('rewards_resolve_page', { p_path: location.pathname });
        cfg = rows && rows[0] ? rows[0] : { none: true };
        store('set', ck, JSON.stringify(cfg));
      }
    } catch (e) { return; }
    if (!cfg || cfg.none || !cfg.activity_key) return;
    if (document.body && document.body.getAttribute('data-rw-manual') != null) return;   // page (e.g. article reader) starts its own tracking
    var ref = path;
    if (cfg.ref_type === 'resource') { var f = new URLSearchParams(location.search).get('file'); if (!f) return; ref = f; }
    startReading({ activity: cfg.activity_key, refType: cfg.ref_type, refId: ref.slice(0, 200) });
  }

  window.AVRewards = { track: track, startReading: startReading, refresh: function () { return init().then(function () { return refresh(); }); },
                       summary: function () { return init().then(function () { return summaryCache; }); }, init: init };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  Promise.resolve(window.supabaseReady).then(function () {
    window.supabase.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN' && !uid) { ready = null; init(); } });
  }).catch(function () {});
})();
