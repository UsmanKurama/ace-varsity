/* ============================================================
   ACE VARSITY — CENTRAL ADVERTISING MANAGER (Monetag)
   One file controls every ad on the site.

   • To turn a format on/off:      edit CONFIG.formats (global) or CONFIG.pages.<id>.formats (per page).
   • To add a Monetag zone:        add it to CONFIG.zones, then switch it on in formats.
   • To block ads on a page:       it is blocked automatically unless a rule in PAGES allows it
                                   (default-deny). EXCLUDED is checked first and always wins.
   • Pages include this file once: <script src="/js/core/ads.js" defer></script>
   Premium members never get ads: before ANY ad script loads, the visitor's entitlement is checked against the
   database (RPC my_premium_status, computed server-side). See section 3b and docs/ADS.md.
   Nothing here reads page content, and no user data is passed to ad scripts.
   Full guide: docs/ADS.md
   ============================================================ */
(function () {
  'use strict';
  if (window.AceAds) return;                                   // never initialise twice on one page

  /* ------------------------------------------------------------
     1. CONFIGURATION  (the only part you normally edit)
     ------------------------------------------------------------ */
  var CONFIG = {
    enabled: false,                                             // master switch: false = no ads anywhere

    consent: {
      required: true,                                          // true = ads load only after the visitor accepts
      storageKey: 'av_ads_consent_v1',
      policyUrl: '/pages/legal/Policy.html#advertising'
    },

    // Exact Monetag tags, exactly as supplied. type 'inject' = the (function(s){s.dataset.zone=...}) tags,
    // type 'tag' = the plain <script src ... data-zone ... async data-cfasync="false"> tags.
    zones: {
      inPagePush: { type: 'inject', zone: '12427172', src: 'https://nap5k.com/tag.min.js' },             // A. In-Page Push — Skillful
      vignette:   { type: 'inject', zone: '12453872', src: 'https://n6wxm.com/vignette.min.js' },        // B. Vignette — Profitable
      multitag:   { type: 'tag',    zone: '322687',   src: 'https://quge5.com/88/tag.min.js' },          // C. Multitag — Vigorous
      onclick:    { type: 'inject', zone: '12461430', src: 'https://al5sm.com/tag.min.js' },             // D. Onclick — Glad
      push:       { type: 'tag',    zone: null,       src: 'https://5gvci.com/act/files/tag.min.js?z=12461432' }, // E. Push — Crazy
      // Existing, separate vignette zone that was already installed on the Academic Calendar page.
      // Kept so behaviour there does not change; delete this line (and its page entry) to retire it.
      legacyCalendarVignette: { type: 'inject', zone: '12453890', src: 'https://n6wxm.com/vignette.min.js' }
    },

    // F. Direct Link — Amizing is the SAME tag as E (same script, same zone 12461432), so it is an alias:
    // enabling either loads the script once.
    aliases: { directLink: 'push' },

    // Global defaults. Conservative start: only In-Page Push.
    formats: {
      inPagePush: true,
      vignette: false,
      multitag: false,
      onclick: false,
      push: false,
      directLink: false,
      legacyCalendarVignette: false
    },

    // Formats that overlap. If a page enables the first one, the others are switched off for that page
    // (and a warning is logged) so two formats never fight over the same screen.
    overlaps: [['multitag', ['inPagePush', 'vignette', 'onclick', 'push', 'directLink', 'legacyCalendarVignette']]],

    // Inline (between-content) placements. The supplied Monetag tags are overlay/notification formats, so
    // there is nothing to render inside a slot yet. To enable inline ads, create a Banner/Native zone in the
    // Monetag dashboard, paste its snippet into `snippet`, and set enabled: true. Until then slots stay
    // unmounted, so they take no space and cause no layout shift.
    inline: { enabled: false, snippet: '', maxPerPage: 3 }
  };

  /* ------------------------------------------------------------
     2. PAGE POLICY
     ------------------------------------------------------------ */
  // Matched against the normalised path (lower-case, no ".html", no trailing slash). EXCLUDED wins over everything.
  var EXCLUDED = [
    /^\/pages\/auth(\/|$)/,                       // login, signup, reset, callback, dashboard, profile, settings, notifications, history, achievements
    /^\/pages\/admin(\/|$)/,
    /^\/pages\/premium\/(billing|payment-callback|payment)/,
    /^\/pages\/support\/report$/,
    /^\/pages\/profile(\/|$)/,
    /^\/pages\/marketplace(\/|$)/,
    /^\/pages\/system(\/|$)/,
    /^\/articles\/(write|dashboard|moderation)$/,
    /^(?!\/articles\/).*\/(login|signup|dashboard|profile|settings|billing|payment-callback|reset-password|update-password|callback|admin|article-editor)$/
  ];

  // Allowed pages (default-deny: a page not listed here never gets ads).
  //   formats : per-page overrides of CONFIG.formats
  //   manual  : do not load on page load; the page calls AceAds.activate() when it is safe (CBT results)
  //   slots   : inline placements (used only when CONFIG.inline.enabled)
  var PAGES = {
    'home':            { match: /^\/(index)?$/, formats: { vignette: true },        // vignette was already live on the homepage
                         slots: [{ after: 'section.hm-section:nth-of-type(3)' }] },
    'articles-home':   { match: /^\/articles(\/index)?$/,
                         slots: [{ list: '#exList', items: '.ar-row', every: 6 }, { after: '#hLatest', closest: 'section' }] },
    'article-read':    { match: /^\/articles\/(?!write$|dashboard$|search$|moderation$|topic$|author$|topic\/|author\/|index$)[a-z0-9-]+$/,
                         slots: [{ paragraphs: '#arBody', afterParagraph: 4 }, { end: '#arBody' }, { list: '#arRelGrid', items: '.ar-card', every: 3 }] },
    'article-topic':   { match: /^\/articles\/topic(\/[^/]+)?$/, slots: [{ list: '#arListBody', items: '.ar-row', every: 6 }] },
    'article-search':  { match: /^\/articles\/search$/,      slots: [{ list: '#arListBody', items: '.ar-row', every: 6 }] },
    'article-author':  { match: /^\/articles\/author(\/[^/]+)?$/, slots: [{ list: '#arListBody', items: '.ar-row', every: 6 }] },

    'resources':       { match: /^\/pages\/tools\/resources$/,                       slots: [{ end: 'main' }] },
    'pdf-viewer':      { match: /^\/pages\/tools\/view-pdf$/,                        slots: [] },   // overlays only; nothing is placed in/near the viewer
    'pd-library':      { match: /^\/pages\/tools\/personal-development-library$/,     slots: [{ end: 'main' }] },
    'newspaper':       { match: /^\/pages\/content\/newspaper$/,                     slots: [{ end: 'main' }] },

    'cbt-landing':     { match: /^\/cbt\/cbt-practice$/,                             slots: [{ end: 'main' }] },
    // GST CBT is one page that also runs the exam. Ads are NEVER loaded while it runs: the page calls
    // AceAds.activate() only after the results screen is shown.
    'cbt-exam':        { match: /^\/cbt\/gst-cbt$/, manual: true, slots: [] },

    'gpa':             { match: /^\/pages\/tools\/gpa-calculator$/,                  slots: [{ end: 'main' }] },
    'calendar':        { match: /^\/pages\/tools\/academic-calendar$/, formats: { legacyCalendarVignette: true }, slots: [{ end: 'main' }] },
    'help':            { match: /^\/pages\/support\/help$/,                          slots: [{ end: 'main' }] },
    'company':         { match: /^\/pages\/company\/(about|social|partners|contribute)$/, slots: [{ end: 'main' }] },

    // Legal pages: never show ads, but this lets the visitor change their ad choice.
    'legal':           { match: /^\/pages\/legal\//, formats: {}, noAds: true }
  };

  /* ------------------------------------------------------------
     3. ENGINE
     ------------------------------------------------------------ */
  var loaded = window.__aceAdsLoaded = window.__aceAdsLoaded || {};   // survives even if this file were included twice
  var state = { page: null, formats: [], consent: null, activated: false, log: [] };
  var debug = /[?&]ads-debug=1/.test(location.search);

  function note(msg) { state.log.push(msg); if (debug && window.console) console.info('[AceAds] ' + msg); }
  function norm(p) {
    p = String(p || '/').toLowerCase().split('?')[0].split('#')[0].replace(/\.html$/, '').replace(/\/+$/, '');
    return p === '' ? '/' : p;
  }
  function isExcluded(path) {
    if (document.querySelector('meta[name="ace-ads"][content="off"]') || (document.body && document.body.getAttribute('data-ads') === 'off')) return true;
    for (var i = 0; i < EXCLUDED.length; i++) if (EXCLUDED[i].test(path)) return true;
    return false;
  }
  function resolvePage(path) {
    if (isExcluded(path)) return null;
    for (var id in PAGES) if (PAGES[id].match.test(path)) return { id: id, def: PAGES[id] };
    return null;                                                      // default-deny
  }
  function resolveFormats(def) {
    var f = {}, k;
    for (k in CONFIG.formats) f[k] = !!CONFIG.formats[k];
    for (k in (def.formats || {})) f[k] = !!def.formats[k];
    // aliases: directLink -> push (one script)
    for (var a in CONFIG.aliases) if (f[a]) f[CONFIG.aliases[a]] = true;
    // overlaps
    CONFIG.overlaps.forEach(function (rule) {
      if (f[rule[0]]) rule[1].forEach(function (o) { if (f[o]) { f[o] = false; note('overlap: ' + rule[0] + ' replaces ' + o + ' on this page'); } });
    });
    return Object.keys(CONFIG.zones).filter(function (z) { return f[z]; });
  }

  /* ---- loading the exact Monetag tags ---- */
  function alreadyThere(z) {
    if (loaded[z.src + '|' + (z.zone || '')]) return true;
    var s = document.querySelectorAll('script[src]');
    for (var i = 0; i < s.length; i++) {
      if (s[i].getAttribute('src') === z.src && (!z.zone || s[i].dataset.zone === z.zone)) return true;
    }
    return false;
  }
  function load(name) {
    var z = CONFIG.zones[name];
    if (!z || alreadyThere(z)) { note('skip (already loaded): ' + name); return; }
    loaded[z.src + '|' + (z.zone || '')] = true;
    try {
      if (z.type === 'inject') {
        // Same logic as the supplied tag: (function(s){ s.dataset.zone=..., s.src=... })(append a new <script>)
        (function (s) { s.dataset.zone = z.zone, s.src = z.src; })([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')));
      } else {
        var s = document.createElement('script');
        s.src = z.src;
        if (z.zone) s.setAttribute('data-zone', z.zone);
        s.async = true;
        s.setAttribute('data-cfasync', 'false');
        (document.body || document.documentElement).appendChild(s);
      }
      note('loaded: ' + name);
    } catch (e) { note('error loading ' + name + ': ' + e.message); }
  }

  /* ---- consent ---- */
  function readConsent() { try { return localStorage.getItem(CONFIG.consent.storageKey); } catch (e) { return null; } }
  function writeConsent(v) { try { localStorage.setItem(CONFIG.consent.storageKey, v); } catch (e) { /* private mode: choice lasts for this page only */ } state.consent = v; }

  function css() {
    if (document.getElementById('av-ads-css')) return;
    var l = document.createElement('link'); l.id = 'av-ads-css'; l.rel = 'stylesheet'; l.href = '/css/components/ads.css';
    document.head.appendChild(l);
  }
  function showBanner(afterChoice) {
    if (document.getElementById('avAdsConsent')) return;
    css();
    var b = document.createElement('section');
    b.id = 'avAdsConsent'; b.className = 'av-consent'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Advertising choices');
    b.innerHTML = '<p class="av-consent__t"><strong>Ads keep Ace Varsity free.</strong> May we show ads from our partner Monetag? They may use cookies or similar identifiers to deliver and measure ads. ' +
      '<a href="' + CONFIG.consent.policyUrl + '">Learn more</a></p>' +
      '<div class="av-consent__a"><button type="button" class="av-consent__b av-consent__b--no">No thanks</button><button type="button" class="av-consent__b av-consent__b--yes">Allow ads</button></div>';
    document.body.appendChild(b);
    b.querySelector('.av-consent__b--yes').onclick = function () { writeConsent('granted'); b.remove(); if (afterChoice) afterChoice(true); };
    b.querySelector('.av-consent__b--no').onclick = function () { writeConsent('denied'); b.remove(); if (afterChoice) afterChoice(false); };
  }

  /* ---- inline slots (inactive until an inline snippet is configured) ---- */
  var mounted = 0, slotObserver = null;
  function makeSlot() {
    var a = document.createElement('aside');
    a.className = 'av-ad'; a.setAttribute('aria-label', 'Advertisement'); a.setAttribute('data-ad-slot', '');
    a.innerHTML = '<span class="av-ad__label">Advertisement</span><div class="av-ad__body"></div>';
    try { a.querySelector('.av-ad__body').appendChild(document.createRange().createContextualFragment(CONFIG.inline.snippet)); } catch (e) { return null; }
    return a;
  }
  function place(rule) {
    var q = function (s) { return s ? document.querySelector(s) : null; };
    var ok = function () { return mounted < CONFIG.inline.maxPerPage; };
    if (rule.list) {
      var c = q(rule.list); if (!c || c.getAttribute('data-ad-done-' + rule.items)) return;
      var items = c.querySelectorAll(':scope > ' + rule.items);
      for (var i = rule.every - 1; i < items.length - 1 && ok(); i += rule.every) {
        if (items[i].nextElementSibling && items[i].nextElementSibling.hasAttribute('data-ad-slot')) continue;
        var s = makeSlot(); if (s) { items[i].after(s); mounted++; }
      }
    } else if (rule.paragraphs) {
      var body = q(rule.paragraphs); if (!body || body.querySelector('[data-ad-slot]')) return;
      var ps = body.querySelectorAll(':scope > p');
      if (ps.length > rule.afterParagraph + 2 && ok()) { var s2 = makeSlot(); if (s2) { ps[rule.afterParagraph - 1].after(s2); mounted++; } }
    } else if (rule.end) {
      var t = q(rule.end); if (!t || t.querySelector(':scope > [data-ad-slot-end]') || !ok()) return;
      var s3 = makeSlot(); if (s3) { s3.setAttribute('data-ad-slot-end', ''); t.appendChild(s3); mounted++; }
    } else if (rule.after) {
      var a = q(rule.after); if (!a || !ok()) return;
      var tgt = rule.closest ? a.closest(rule.closest) : a; if (!tgt || (tgt.nextElementSibling && tgt.nextElementSibling.hasAttribute('data-ad-slot'))) return;
      var s4 = makeSlot(); if (s4) { tgt.after(s4); mounted++; }
    }
  }
  function mountSlots(def) {
    if (!CONFIG.inline.enabled || !CONFIG.inline.snippet || !def.slots || !def.slots.length) return;
    css();
    var run = function () { def.slots.forEach(function (r) { try { place(r); } catch (e) { note('slot error: ' + e.message); } }); };
    run();
    // pages that render lists after load (articles, resources) get their slots when the content appears
    var t; slotObserver = new MutationObserver(function () { clearTimeout(t); t = setTimeout(run, 400); });
    slotObserver.observe(document.body, { childList: true, subtree: true });
    setTimeout(function () { if (slotObserver) slotObserver.disconnect(); }, 15000);
  }

  /* ---- activation (after the Premium check) ---- */
  function proceed(reason) {
    if (state.activated || !state.page || state.page.def.noAds) return;
    if (!CONFIG.enabled) { note('master switch off'); return; }
    if (CONFIG.consent.required) {
      state.consent = readConsent();
      if (state.consent !== 'granted') {
        if (state.consent === null && !state.page.def.manual) showBanner(function (yes) { if (yes) activate('consent'); });
        note('waiting for / denied consent (' + state.consent + ')');
        return;
      }
    }
    state.activated = true;
    state.formats = resolveFormats(state.page.def);
    var go = function () { state.formats.forEach(load); mountSlots(state.page.def); };
    // Never compete with first paint: wait until the page has loaded and the browser is idle.
    var after = function () { (window.requestIdleCallback || function (f) { setTimeout(f, 1200); })(go, { timeout: 4000 }); };
    if (document.readyState === 'complete') after(); else window.addEventListener('load', after, { once: true });
    note('activated on "' + state.page.id + '" (' + (reason || 'auto') + '): ' + state.formats.join(', '));
  }


  /* ---- 3b. PREMIUM ENTITLEMENT (server-verified) ----
     Free  -> normal ads.   Active Premium -> nothing loads at all (no scripts, banner, slots or requests).
     The decision comes ONLY from the database function my_premium_status() (the same one the Billing page uses).
     localStorage / sessionStorage / URL flags / JS variables are never read for this decision.
     Any failure or doubt = "not verified" = treated as Free, so nobody gets Premium benefits unverified. */
  var gatePromise = null, expiryTimer = null, premiumSeen = false;

  function withTimeout(p, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }
  function askServer() {
    return withTimeout((async function () {
      await window.supabaseReady;
      var c = window.supabase;
      var sess = await c.auth.getSession();
      if (!sess || !sess.data || !sess.data.session) return { premium: false, signedIn: false, verified: true };   // guest
      var r = await c.rpc('my_premium_status');
      if (r.error) throw r.error;
      var row = Array.isArray(r.data) ? r.data[0] : r.data;
      return { premium: !!row && row.r_is_active === true, expiresAt: (row && row.r_expires_at) || null, signedIn: true, verified: true };
    })(), 8000);
  }
  function checkEntitlement(force) {
    if (gatePromise && !force) return gatePromise;                    // one check per page load, reused by everything
    gatePromise = askServer().catch(function () {
      return new Promise(function (r) { setTimeout(r, 1200); }).then(askServer);       // one retry
    }).catch(function (e) {
      note('Premium check failed (' + (e && e.message) + '): treated as Free');
      return { premium: false, signedIn: null, verified: false };
    });
    return gatePromise;
  }

  // Stop a Monetag push service worker from showing notifications to a Premium member.
  // The site registers no other service worker at /sw.js, so removing it is safe.
  function removeAdWorkers() {
    try {
      if (!navigator.serviceWorker || !navigator.serviceWorker.getRegistrations) return;
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        regs.forEach(function (reg) {
          var u = (reg.active || reg.waiting || reg.installing || {}).scriptURL || '';
          if (/\/sw\.js(\?|$)/.test(u)) reg.unregister();
        });
      }).catch(function () { /* ignore */ });
    } catch (e) { /* ignore */ }
  }
  function purgeAdUI() {
    var nodes = document.querySelectorAll('[data-ad-slot], #avAdsConsent, #av-ads-css');
    Array.prototype.forEach.call(nodes, function (n) { n.remove(); });
    if (slotObserver) { slotObserver.disconnect(); slotObserver = null; }
  }
  function enterPremium(ent) {
    premiumSeen = true; state.premium = true;
    purgeAdUI();
    removeAdWorkers();
    note('Premium member: no ads on this page');
    clearTimeout(expiryTimer);
    if (ent.expiresAt) {                                              // access ends at the real expiry date -> bring ads back then
      var ms = new Date(ent.expiresAt).getTime() - Date.now() + 2000;
      if (ms > 0) expiryTimer = setTimeout(function () { recheck('expiry'); }, Math.min(ms, 2147483000));
    }
  }
  // Re-verify with the server (never trusts the trigger). Used on auth changes, cross-tab upgrade pings and expiry.
  function recheck(why) {
    return checkEntitlement(true).then(function (e) {
      note('recheck (' + why + '): premium=' + e.premium);
      if (e.premium) {
        if (state.activated && state.formats.length) { location.reload(); return; }   // ad scripts already ran: start clean, ad-free
        enterPremium(e);
      } else if (state.premium) {                                     // Premium ended (expired / signed out)
        state.premium = false;
        activate('premium ended');
      }
    });
  }
  function watchChanges() {
    try {
      if (window.BroadcastChannel) { var ch = new BroadcastChannel('av-premium'); ch.onmessage = function () { recheck('broadcast'); }; }
      window.addEventListener('storage', function (ev) { if (ev.key === 'av_premium_ping') recheck('storage'); });
      Promise.resolve(window.supabaseReady).then(function () {
        window.supabase.auth.onAuthStateChange(function (event) {
          if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') setTimeout(function () { recheck('auth:' + event); }, 300);
        });
      }).catch(function () { /* no Supabase: nothing to watch */ });
    } catch (e) { /* ignore */ }
  }

  function activate(reason) {
    if (state.activated || state.pending || !state.page || state.page.def.noAds) return;
    state.pending = true;
    checkEntitlement().then(function (e) {
      state.pending = false;
      if (e.premium) { enterPremium(e); return; }                      // nothing loads. Not even the consent banner.
      proceed(reason);
    });
  }

  // Runs on EVERY page that includes this file, including pages that never show ads (dashboard, billing, legal...).
  // If this browser still has the Monetag push worker from before the member upgraded, it is removed as soon as
  // the server confirms Premium on any page. The Premium check only happens when such a worker really exists.
  function cleanupAdWorkerIfPremium() {
    try {
      if (!navigator.serviceWorker || !navigator.serviceWorker.getRegistrations) return;
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        var has = regs.some(function (reg) { var u = (reg.active || reg.waiting || reg.installing || {}).scriptURL || ''; return /\/sw\.js(\?|$)/.test(u); });
        if (!has) return;
        checkEntitlement().then(function (e) { if (e.premium) { removeAdWorkers(); note('Premium: ad push worker removed'); } });
      }).catch(function () { /* ignore */ });
    } catch (e) { /* ignore */ }
  }

  function init() {
    var path = norm(location.pathname);
    state.page = resolvePage(path);
    cleanupAdWorkerIfPremium();
    if (!state.page) { note('no ads on ' + path + ' (excluded or not whitelisted)'); return; }
    if (state.page.def.noAds) { note('legal page: preferences only'); return; }
    watchChanges();
    if (!state.page.def.manual) activate('page load');
    else note('manual page: waiting for AceAds.activate()');
  }

  window.AceAds = {
    activate: function () { activate('manual'); },                       // used by pages that must stay ad-free until safe
    hasLoaded: function () { return state.activated && state.formats.length > 0; },
    isPremium: function () { return !!state.premium; },
    status: function () { return { premium: !!state.premium, page: state.page && state.page.id, consent: readConsent(), activated: state.activated, formats: state.formats.slice(), log: state.log.slice() }; },
    getConsent: readConsent,
    setConsent: function (v) { writeConsent(v === 'granted' ? 'granted' : 'denied'); if (v === 'granted') activate('consent'); },
    resetConsent: function () { try { localStorage.removeItem(CONFIG.consent.storageKey); } catch (e) { /* ignore */ } state.consent = null; },
    openPreferences: function () { showBanner(function (yes) { if (yes) activate('consent'); }); },
    _config: CONFIG,                                                     // for tests / advanced use
    _mountSlots: function () { if (state.page) mountSlots(state.page.def); },
    _resolve: function (p) { var r = resolvePage(norm(p)); return r ? { id: r.id, formats: resolveFormats(r.def), manual: !!r.def.manual, noAds: !!r.def.noAds } : null; }
  };

  // Legal page: wire "Change ad preference" buttons (data-ads-preferences) even though no ads run there.
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-ads-preferences]');
    if (b) { e.preventDefault(); window.AceAds.resetConsent(); window.AceAds.openPreferences(); }
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
