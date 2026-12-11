// Premium helper. Talks to the flw-checkout edge function; never sees the Flutterwave secret.
(function () {
  var FN_URL = 'https://tdxvvurjzajilfltqrqj.supabase.co/functions/v1/flw-checkout';
  async function sb() { await window.supabaseReady; return window.supabase; }
  function naira(kobo) { return '\u20A6' + (kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 0 }); }
  function dateText(iso) {
    return iso ? new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' }) : '';
  }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // Current price, regular price and discount all come from the database (get_premium_offer).
  async function getPlan() {
    var c = await sb();
    var r = await c.rpc('get_premium_offer').maybeSingle();
    if (r.error || !r.data) return null;
    var d = r.data;
    return { name: 'Ace Varsity Premium', amount_kobo: d.r_price_kobo, list_price_kobo: d.r_list_price_kobo,
             discount_percent: d.r_discount_percent, currency: d.r_currency, duration_days: d.r_duration_days, promo_ends_at: d.r_promo_ends_at };
  }
  // null = signed out. Otherwise { active, expiresAt } computed by the database.
  async function getStatus() {
    var c = await sb();
    var s = await c.auth.getSession();
    if (!s.data.session) return null;
    var r = await c.rpc('my_premium_status').maybeSingle();
    if (r.error || !r.data) return { active: false, expiresAt: null };
    return { active: r.data.r_is_active === true, expiresAt: r.data.r_expires_at };
  }
  async function call(body, fnName) {
    var c = await sb();
    var s = await c.auth.getSession();
    var token = s.data.session && s.data.session.access_token;
    if (!token) { var e = new Error('not_authenticated'); e.code = 'not_authenticated'; throw e; }
    var res;
    try {
      res = await fetch(fnName ? FN_URL.replace('flw-checkout', fnName) : FN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token,
                   apikey: typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : '' },
        body: JSON.stringify(body)
      });
    } catch (_) { var n = new Error('network'); n.code = 'network'; throw n; }
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) { var err = new Error(data.error || 'request_failed'); err.code = data.error || 'request_failed'; throw err; }
    return data;
  }
  function startCheckout() {
    return call({ action: 'init' }).then(function (d) { window.location.href = d.authorization_url; });
  }
  function verify(reference) { return call({ action: 'verify', reference: reference }); }
  function message(code) {
    return ({
      payments_not_configured: 'Payments are not switched on yet. Please check back soon.',
      not_authenticated: 'Please sign in to continue.',
      network: 'Check your internet connection and try again.',
      plan_unavailable: 'Premium is not available right now. Please try again later.'
    })[code] || 'We could not start the payment. Please try again.';
  }
  function goLogin() {
    sessionStorage.setItem('redirectAfterLogin', location.pathname + location.search);
    location.href = '/pages/auth/login.html';
  }
  // Tell other open Ace Varsity tabs that Premium changed. The message carries NO entitlement data: receiving tabs
  // simply re-check the database themselves (js/core/ads.js), so this can never grant anything.
  function notifyChanged() {
    try { if (window.BroadcastChannel) { var ch = new BroadcastChannel('av-premium'); ch.postMessage('changed'); ch.close(); } } catch (_) {}
    try { localStorage.setItem('av_premium_ping', String(Date.now())); } catch (_) {}
  }
  // Premium = no ads, so drop any Monetag push service worker (the site registers no other /sw.js worker).
  function clearAdServiceWorkers() {
    try {
      if (!navigator.serviceWorker || !navigator.serviceWorker.getRegistrations) return;
      navigator.serviceWorker.getRegistrations().then(function (regs) {
        regs.forEach(function (reg) {
          var u = (reg.active || reg.waiting || reg.installing || {}).scriptURL || '';
          if (/\/sw\.js(\?|$)/.test(u)) reg.unregister();
        });
      }).catch(function () {});
    } catch (_) {}
  }
  window.AVPremium = { notifyChanged: notifyChanged, clearAdServiceWorkers: clearAdServiceWorkers, sb: sb, naira: naira, dateText: dateText, esc: esc, getPlan: getPlan,
    getStatus: getStatus, startCheckout: startCheckout, verify: verify, invoke: function (name, body) { return call(body, name); }, message: message, goLogin: goLogin };
})();
