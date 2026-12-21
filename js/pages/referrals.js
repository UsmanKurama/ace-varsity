/* Referral page for partners, ambassadors and admins. The username is the referral name.
   Everything shown comes from my_referral_info(), which returns nothing for people who are not allowed a referral page. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  function fmt(n) { return Number(n || 0).toLocaleString('en-NG'); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  var KIND = { partner: 'PARTNER REFERRALS', ambassador: 'AMBASSADOR REFERRALS', admin: 'ADMIN REFERRALS', super_admin: 'ADMIN REFERRALS' };

  function paint(info) {
    var s = info.stats || {};
    $('rfKind').textContent = KIND[info.kind] || 'REFERRALS';
    var map = { rfTotal: s.total, rf7: s.last_7d, rf30: s.last_30d, rfActive: s.active_30d, rfVerified: s.verified, rfPremium: s.premium };
    Object.keys(map).forEach(function (k) { $(k).textContent = fmt(map[k]); });

    if (info.username) {
      var link = location.origin + '/pages/auth/signup.html?ref=' + encodeURIComponent(info.username);
      $('rfLink').value = link; $('rfLinkRow').hidden = false;
      $('rfName').textContent = 'Your referral name: @' + info.username;
      $('rfWhats').href = 'https://wa.me/?text=' + encodeURIComponent('Join me on Ace Varsity, free study resources for Nigerian students: ' + link);
      $('rfCopy').addEventListener('click', function () {
        var b = this, done = function () { b.textContent = 'Copied'; setTimeout(function () { b.innerHTML = '<i class="fas fa-copy" aria-hidden="true"></i> Copy'; }, 1800); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, function () { $('rfLink').select(); });
        else { $('rfLink').select(); try { document.execCommand('copy'); done(); } catch (e) { /* user can copy by hand */ } }
      });
      if (navigator.share) {
        $('rfShare').hidden = false;
        $('rfShare').addEventListener('click', function () { navigator.share({ title: 'Ace Varsity', text: 'Join me on Ace Varsity', url: link }).catch(function () {}); });
      }
    } else { $('rfNoName').hidden = false; }

    var months = info.monthly || [], max = Math.max.apply(null, months.map(function (m) { return Number(m.count); }).concat([1])), chart = $('rfChart');
    months.forEach(function (m) {
      var c = el('div', 'rf-col'), bar = el('span'); bar.style.height = Math.max(3, (Number(m.count) / max) * 100) + '%';
      c.appendChild(el('b', null, fmt(m.count))); c.appendChild(bar); c.appendChild(el('div', null, String(m.month).split(' ')[0])); chart.appendChild(c);
    });

    var body = $('rfRecent');
    if (!(info.recent || []).length) { var tr = el('tr'), td = el('td', 'rw-muted', 'No one has signed up with your link yet. Share it to get started.'); td.colSpan = 4; tr.appendChild(td); body.appendChild(tr); }
    (info.recent || []).forEach(function (r) {
      var tr = el('tr');
      tr.appendChild(el('td', null, r.name));
      tr.appendChild(el('td', null, new Date(r.joined_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })));
      var st = el('td'); st.appendChild(el('span', 'rf-pill' + (r.active ? ' on' : ''), r.active ? 'Active' : 'Inactive')); tr.appendChild(st);
      var pr = el('td'); pr.appendChild(el('span', 'rf-pill' + (r.premium ? ' on' : ''), r.premium ? 'Premium' : '\u2014')); tr.appendChild(pr);
      body.appendChild(tr);
    });
  }

  async function init() {
    var gate = $('rfGate');
    try {
      if (!(await requireAuth())) return;
      await window.supabaseReady;
      var r = await window.supabase.rpc('my_referral_info');
      if (r.error) throw r.error;
      if (!r.data || !r.data.eligible) { gate.textContent = 'This page is only for Ace Varsity partners, ambassadors and admins.'; return; }
      gate.hidden = true; $('rfApp').hidden = false;
      paint(r.data);
    } catch (e) { gate.textContent = 'We could not load this page. Please refresh and try again.'; }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
