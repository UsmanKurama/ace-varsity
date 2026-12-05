/* Ace Varsity — shared bottom navigation (signed-in, phone/tablet).
 *
 * Add it to any page with ONE line before </body>:
 *     <script src="/js/components/bottom-nav.js" defer></script>
 * It loads its own stylesheet, fetches /components/bottom-nav.html into
 * <div id="bottom-nav"> (created if the page doesn't have one) and only shows
 * itself for signed-in visitors. Opt a page out with <body data-bottom-nav="off">
 * (used for focused screens such as live exams).
 */
(function () {
  'use strict';
  if (window.__avBottomNav) return;
  window.__avBottomNav = true;
  if (document.body && document.body.getAttribute('data-bottom-nav') === 'off') return;

  var HTML_URL = '/components/bottom-nav.html';
  var CSS_URL = '/css/components/bottom-nav.css';
  var AUTH_HINT_KEY = 'acevarsityAuthHint';
  var UNREAD_KEY = 'avUnreadCount';
  var MOBILE_MAX = 1024;

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } }
  };

  // Stylesheet: link it if the page didn't already.
  if (!document.querySelector('link[href*="bottom-nav.css"]')) {
    var l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = CSS_URL;
    document.head.appendChild(l);
  }

  var mount = document.getElementById('bottom-nav');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'bottom-nav';
    document.body.appendChild(mount);
  }

  fetch(HTML_URL, { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
    .then(function (html) { mount.innerHTML = html; init(); })
    .catch(function (err) { console.error('Bottom nav failed to load:', err); });

  function init() {
    var $ = function (id) { return document.getElementById(id); };
    var bar = $('bottomNav'), sheet = $('bnSheet'), scrim = $('bnScrim');
    var moreBtn = $('bnMore'), closeBtn = $('bnClose'), logoutBtn = $('bnLogout'), badge = $('bnBadge');
    if (!bar) return;
    var lastFocus = null;

    // ---------- auth state ----------
    function setAuth(state) {
      bar.setAttribute('data-auth', state);
      document.body.classList.toggle('has-bottom-nav', state === 'user');
      if (state !== 'user') closeSheet(true);
      markActive();
    }
    setAuth(store.get(AUTH_HINT_KEY) === '1' ? 'user' : 'guest');

    if (typeof window.getCurrentUser === 'function') {
      Promise.resolve(window.getCurrentUser()).then(function (res) {
        var ok = !!(res && res.success && res.user);
        if (!ok) store.del(AUTH_HINT_KEY);
        setAuth(ok ? 'user' : 'guest');
      }).catch(function () { /* keep the hinted state */ });
    }

    // ---------- active tab (path + optional #section) ----------
    function norm(p) {
      p = (p || '').toLowerCase().replace(/\/index\.html$/, '/').replace(/\.html$/, '');
      return p.length > 1 ? p.replace(/\/$/, '') : p;
    }
    function matches(el) {
      var here = norm(location.pathname), hash = location.hash || '';
      var paths = (el.getAttribute('data-match') || norm((el.getAttribute('href') || '').split(/[?#]/)[0])).split(',');
      if (paths.map(norm).indexOf(here) === -1) return false;
      if (!el.hasAttribute('data-hash')) return true;
      var want = el.getAttribute('data-hash');
      if (want) return want === hash;
      // empty data-hash = the page's "top" tab: active unless another tab or tile claims this hash
      return !hash || !mount.querySelector('[data-hash="' + hash.replace(/[^#\w-]/g, '') + '"]');
    }
    function markActive() {
      var any = false;
      bar.querySelectorAll('.bn-item[data-match], .bn-item[href]').forEach(function (a) {
        var on = matches(a);
        if (on) { a.setAttribute('aria-current', 'page'); any = true; } else a.removeAttribute('aria-current');
      });
      var inSheet = false;
      sheet.querySelectorAll('.bn-tile').forEach(function (a) {
        var on = matches(a);
        if (on) { a.setAttribute('aria-current', 'page'); inSheet = true; } else a.removeAttribute('aria-current');
      });
      moreBtn.classList.toggle('is-open', !any && inSheet);
    }
    window.addEventListener('hashchange', markActive);

    // ---------- unread badge (count announced by navbar.js / dashboard) ----------
    function paintUnread(n) {
      badge.textContent = n > 99 ? '99+' : String(n);
      badge.hidden = !(n > 0);
      var alerts = bar.querySelector('[data-bn="alerts"]');
      if (alerts) alerts.setAttribute('aria-label', n > 0 ? 'Alerts, ' + n + ' unread' : 'Alerts');
    }
    document.addEventListener('av:unread', function (e) {
      paintUnread(Math.max(0, parseInt(e.detail && e.detail.count, 10) || 0));
    });
    var seed = window.__avUnread;
    if (seed == null) { try { seed = parseInt(sessionStorage.getItem(UNREAD_KEY), 10); } catch (e) { seed = 0; } }
    paintUnread(seed > 0 ? seed : 0);

    // ---------- More sheet ----------
    function focusables() {
      return Array.prototype.slice.call(sheet.querySelectorAll('a[href], button')).filter(function (n) { return n.offsetParent !== null; });
    }
    function openSheet() {
      lastFocus = document.activeElement;
      sheet.hidden = false; scrim.hidden = false;
      moreBtn.setAttribute('aria-expanded', 'true');
      document.body.style.overflow = 'hidden';
      closeBtn.focus();
    }
    function closeSheet(silent) {
      if (sheet.hidden) return;
      sheet.hidden = true; scrim.hidden = true;
      moreBtn.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
      if (!silent && lastFocus && lastFocus.focus) lastFocus.focus();
    }
    moreBtn.addEventListener('click', function () { sheet.hidden ? openSheet() : closeSheet(); });
    closeBtn.addEventListener('click', function () { closeSheet(); });
    scrim.addEventListener('click', function () { closeSheet(); });
    sheet.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      closeSheet(true);                                   // same-page #links keep the user on the page
      setTimeout(markActive, 0);
    });
    bar.addEventListener('click', function () { setTimeout(markActive, 0); });
    document.addEventListener('keydown', function (e) {
      if (sheet.hidden) return;
      if (e.key === 'Escape') { closeSheet(); return; }
      if (e.key !== 'Tab') return;
      var f = focusables(); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    window.addEventListener('resize', function () { if (window.innerWidth > MOBILE_MAX) closeSheet(true); });

    logoutBtn.addEventListener('click', function () {
      closeSheet(true);
      try {
        if (typeof window.logoutAndRedirect === 'function') return window.logoutAndRedirect('/index.html');
        if (typeof window.signOut === 'function') {
          return Promise.resolve(window.signOut()).then(function () { store.del(AUTH_HINT_KEY); location.href = '/index.html'; });
        }
        store.del(AUTH_HINT_KEY); location.href = '/index.html';
      } catch (err) { console.error('Logout failed:', err); }
    });
  }
})();
