/* Ace Varsity verified blue tick.
   Who is verified is decided ONLY by the database (verified_lookup -> av_is_verified, which reads the paid Premium
   period). This file just asks "which of these people are verified right now?" and draws the tick. It never stores or
   trusts a verified flag from the browser, and the answers are cached for a few minutes purely to save requests.

   Mark a name with   data-av-uid="<profile uuid>"   or   data-av-user="<username>"   and the tick is added after it.
   Pages that build HTML themselves can use  AVBadge.html()  for a fixed spot. */
(function () {
  'use strict';
  if (window.AVBadge) return;
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var TTL = 5 * 60 * 1000;
  var cache = {};           // key -> { v: boolean, t: ms }
  var timer = null, running = false, again = false;

  var SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="vb-seal" d="M12 1.6l2.5 1.9 3.1-.2 1.2 2.9 2.7 1.6-.5 3.1 1.5 2.7-1.9 2.5.1 3.1-3 1-1.7 2.6-3-.9-3 .9-1.7-2.6-3-1 .1-3.1-1.9-2.5 1.5-2.7-.5-3.1 2.7-1.6 1.2-2.9 3.1.2z"/><path class="vb-check" d="M7.6 12.4l3 3 5.8-6.2"/></svg>';

  function html(large) {
    return '<span class="av-vbadge' + (large ? ' av-vbadge--lg' : '') + '" role="img" aria-label="Verified Premium member" title="Verified Premium member">' + SVG + '</span>';
  }
  function fresh(k) { var c = cache[k]; return c && Date.now() - c.t < TTL; }

  function css() {
    if (document.getElementById('av-badge-css')) return;
    var l = document.createElement('link'); l.id = 'av-badge-css'; l.rel = 'stylesheet'; l.href = '/css/components/badge.css';
    document.head.appendChild(l);
  }

  async function lookup(ids, names) {
    await window.supabaseReady;
    var r = await window.supabase.rpc('verified_lookup', { p_ids: ids, p_usernames: names });
    if (r.error) throw r.error;
    var yes = {};
    (r.data || []).forEach(function (row) { yes['id:' + row.id] = true; if (row.username) yes['u:' + String(row.username).toLowerCase()] = true; });
    ids.forEach(function (i) { cache['id:' + i] = { v: !!yes['id:' + i], t: Date.now() }; });
    names.forEach(function (n) { cache['u:' + n] = { v: !!yes['u:' + n], t: Date.now() }; });
  }

  function keyOf(el) {
    var id = el.getAttribute('data-av-uid'), u = el.getAttribute('data-av-user');
    if (id && UUID.test(id)) return 'id:' + id.toLowerCase();
    if (u) return 'u:' + u.toLowerCase();
    return null;
  }

  async function decorate(root) {
    if (running) { again = true; return; }
    running = true;
    try {
      var els = Array.prototype.slice.call((root || document).querySelectorAll('[data-av-uid]:not([data-av-done]),[data-av-user]:not([data-av-done])'));
      if (!els.length) return;
      var needIds = {}, needNames = {};
      els.forEach(function (el) {
        var k = keyOf(el); if (!k || fresh(k)) return;
        if (k.indexOf('id:') === 0) needIds[k.slice(3)] = 1; else needNames[k.slice(2)] = 1;
      });
      var ids = Object.keys(needIds).slice(0, 200), names = Object.keys(needNames).slice(0, 200);
      if (ids.length || names.length) { try { await lookup(ids, names); } catch (e) { return; } }   // on failure: no tick (never guess)
      css();
      els.forEach(function (el) {
        var k = keyOf(el);
        if (!k) { el.setAttribute('data-av-done', '1'); return; }
        if (!fresh(k)) return;                                    // beyond the 200 limit: picked up on the next pass
        el.setAttribute('data-av-done', '1');
        if (cache[k].v && !el.nextElementSibling?.classList?.contains('av-vbadge')) el.insertAdjacentHTML('afterend', html(el.hasAttribute('data-av-lg')));
      });
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(function () { decorate(document); }, 150); }

  function start() {
    schedule();
    if (window.MutationObserver) new MutationObserver(function (m) {
      for (var i = 0; i < m.length; i++) if (m[i].addedNodes && m[i].addedNodes.length) { schedule(); return; }
    }).observe(document.body, { childList: true, subtree: true });
  }

  // Ask the database whether ONE user is verified right now (used for text chips, e.g. "Verified Premium").
  async function isVerified(id) {
    if (!id || !UUID.test(id)) return false;
    var k = 'id:' + id.toLowerCase();
    if (!fresh(k)) { try { await lookup([id.toLowerCase()], []); } catch (e) { return false; } }
    return !!(cache[k] && cache[k].v);
  }

  window.AVBadge = { isVerified: isVerified, html: html, decorate: decorate, refresh: function () { cache = {}; document.querySelectorAll('[data-av-done]').forEach(function (e) { e.removeAttribute('data-av-done'); }); document.querySelectorAll('.av-vbadge').forEach(function (b) { b.remove(); }); schedule(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
