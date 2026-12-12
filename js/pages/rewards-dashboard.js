/* Ace Points dashboard. Every number here is read from the database (rewards_* RPCs); nothing is calculated
   or stored in the browser. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var PAGE = 20, filter = 'all', rows = [], lastId = null, sb = null;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function fmt(n) { return Number(n || 0).toLocaleString('en-NG'); }
  function when(iso) {
    var d = new Date(iso), now = new Date(), day = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var diff = Math.round((day(now) - day(d)) / 86400000);
    var t = d.toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });
    if (diff === 0) return 'Today, ' + t;
    if (diff === 1) return 'Yesterday, ' + t;
    return d.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function bar(id, fillId, pct) {
    pct = Math.max(0, Math.min(100, Math.round(pct)));
    $(fillId).style.width = pct + '%'; $(id).setAttribute('aria-valuenow', String(pct));
  }

  function paintSummary(s) {
    $('rwAvail').textContent = fmt(s.available);
    $('rwToday').textContent = '+' + fmt(s.today); $('rwWeek').textContent = '+' + fmt(s.week); $('rwMonth').textContent = '+' + fmt(s.month);
    $('rwLife').textContent = fmt(s.lifetime);
    $('rwStreak').textContent = (s.streak_now || 0) + (s.streak_now === 1 ? ' day' : ' days');
    var lvl = s.level || { name: 'Freshman', min: 0 }, nxt = s.next_level;
    $('rwLevel').textContent = lvl.name;
    if (nxt) {
      var span = Number(nxt.min) - Number(lvl.min), done = Number(s.lifetime) - Number(lvl.min);
      $('rwNext').textContent = fmt(Number(nxt.min) - Number(s.lifetime)) + ' AP to ' + nxt.name;
      bar('rwLevelBar', 'rwLevelFill', span > 0 ? (done / span) * 100 : 100);
    } else { $('rwNext').textContent = 'Top level reached'; bar('rwLevelBar', 'rwLevelFill', 100); }

    var v = $('rwVerify'); v.textContent = '';
    if (s.verified) {
      var h = el('div', 'rw-vbox is-on'); h.innerHTML = (window.AVBadge ? AVBadge.html(true) : '') ;
      h.appendChild(el('strong', null, ' Verified Premium'));
      h.appendChild(el('p', null, s.multiplier + 'x multiplier on eligible reading and engagement.'));
      if (s.premium_expires_at) h.appendChild(el('small', null, 'Active until ' + new Date(s.premium_expires_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })));
      v.appendChild(h);
    } else {
      var o = el('div', 'rw-vbox');
      o.appendChild(el('strong', null, 'Standard account'));
      o.appendChild(el('p', null, 'Go Premium for the blue tick, an ad-free site and a ' + (s.multiplier_if_verified || 10) + 'x multiplier on reading and engagement points.'));
      var a = el('a', 'rw-btn rw-btn--gold', 'See Premium'); a.href = '/pages/premium/pricing.html'; o.appendChild(a);
      if (s.verification_status === 'expired') o.insertBefore(el('small', null, 'Your Premium has ended, so the tick and multiplier are off.'), a);
      v.appendChild(o);
    }
    var cap = Number(s.daily_cap_base) || 0, used = Number(s.daily_used_base) || 0;
    bar('rwCapBar', 'rwCapFill', cap ? (used / cap) * 100 : 0);
    $('rwCapTxt').textContent = fmt(used) + ' of ' + fmt(cap) + ' base points used today. Resets at midnight (Lagos time).';
    $('rwAchCount').textContent = '(' + s.achievements_unlocked + '/' + s.achievements_total + ')';
  }

  function histRow(r) {
    var tr = el('tr');
    var c1 = el('td'); c1.appendChild(el('span', 'rw-act', r.title || r.reason || 'Points'));
    if (Number(r.multiplier) > 1 && r.verified && r.amount > 0) c1.appendChild(el('span', 'rw-tag', Number(r.multiplier) + 'x verified'));
    if (r.tx_type === 'achievement') c1.appendChild(el('span', 'rw-tag rw-tag--ach', 'Achievement'));
    if (r.tx_type === 'reversal') c1.appendChild(el('span', 'rw-tag rw-tag--bad', 'Reversed'));
    if (r.tx_type === 'admin_award' || r.tx_type === 'admin_deduct') c1.appendChild(el('span', 'rw-tag', 'Adjustment'));
    if (r.reason && r.tx_type !== 'achievement' && r.reason !== r.title) c1.appendChild(el('small', 'rw-reason', r.reason));
    var c2 = el('td', 'rw-num ' + (r.amount > 0 ? 'rw-pos' : 'rw-neg'), (r.amount > 0 ? '+' : '') + fmt(r.amount) + ' AP');
    var c3 = el('td', 'rw-date', when(r.created_at));
    tr.appendChild(c1); tr.appendChild(c2); tr.appendChild(c3); return tr;
  }
  function paintHistory() {
    var body = $('rwHist'); body.textContent = '';
    var shown = rows.filter(function (r) {
      if (filter === 'earn') return r.amount > 0 && ['earn', 'achievement'].indexOf(r.tx_type) > -1;
      if (filter === 'adj') return ['admin_award', 'admin_deduct', 'reversal', 'redemption', 'redemption_refund'].indexOf(r.tx_type) > -1;
      return true;
    });
    if (!shown.length) { var tr = el('tr'), td = el('td', 'rw-muted', rows.length ? 'Nothing in this view yet.' : 'No points yet. Read an article, take a CBT exam or complete your profile to start earning.'); td.colSpan = 3; tr.appendChild(td); body.appendChild(tr); return; }
    shown.forEach(function (r) { body.appendChild(histRow(r)); });
  }
  async function loadHistory(more) {
    var r = await sb.rpc('rewards_my_history', { p_limit: PAGE, p_before: more ? lastId : null });
    if (r.error) throw r.error;
    var data = r.data || [];
    rows = more ? rows.concat(data) : data;
    if (data.length) lastId = data[data.length - 1].id;
    $('rwMore').hidden = data.length < PAGE;
    paintHistory();
  }

  async function loadNext() {
    var r = await sb.rpc('rewards_my_achievements');
    var ul = $('rwNextList'); ul.textContent = '';
    if (r.error) { ul.appendChild(el('li', 'rw-muted', 'Could not load achievements.')); return; }
    var locked = (r.data || []).filter(function (a) { return !a.unlocked_at; })
      .sort(function (a, b) { return (b.progress / b.threshold) - (a.progress / a.threshold); }).slice(0, 3);
    if (!locked.length) { ul.appendChild(el('li', 'rw-muted', 'You have unlocked everything available. Outstanding.')); return; }
    locked.forEach(function (a) {
      var li = el('li'), top = el('div', 'rw-next-top');
      top.appendChild(el('strong', null, a.name)); top.appendChild(el('span', 'rw-tag rw-tag--ach', '+' + a.points_reward + ' AP'));
      li.appendChild(top); li.appendChild(el('small', 'rw-muted', a.description));
      var b = el('div', 'rw-bar rw-bar--sm'); b.setAttribute('role', 'progressbar'); b.setAttribute('aria-label', a.name + ' progress'); b.setAttribute('aria-valuemin', '0'); b.setAttribute('aria-valuemax', String(a.threshold)); b.setAttribute('aria-valuenow', String(Math.floor(a.progress)));
      var f = el('span'); f.style.width = Math.round((a.progress / a.threshold) * 100) + '%'; b.appendChild(f); li.appendChild(b);
      li.appendChild(el('small', 'rw-muted', fmt(Math.floor(a.progress)) + ' / ' + fmt(a.threshold)));
      ul.appendChild(li);
    });
  }

  async function loadEarn() {
    var r = await sb.from('reward_activities').select('title,description,base_points,multiplier_eligible,category,sort_order').eq('is_enabled', true).order('sort_order');
    var body = $('rwEarn'); body.textContent = '';
    if (r.error || !r.data) { var tr = el('tr'), td = el('td', 'rw-muted', 'Could not load the list.'); td.colSpan = 3; tr.appendChild(td); body.appendChild(tr); return; }
    r.data.forEach(function (a) {
      var tr = el('tr'), c1 = el('td'), c3 = el('td', 'rw-num');
      c1.appendChild(el('span', 'rw-act', a.title));
      tr.appendChild(c1); tr.appendChild(el('td', 'rw-muted', a.description || ''));
      c3.textContent = '+' + a.base_points + ' AP '; if (a.multiplier_eligible) { var i = el('i', 'fas fa-bolt'); i.setAttribute('aria-label', 'Verified multiplier applies'); i.setAttribute('title', 'Verified multiplier applies'); c3.appendChild(i); }
      tr.appendChild(c3); body.appendChild(tr);
    });
  }

  async function init() {
    if (!(await requireAuth())) return;
    try {
      sb = await AVPremium.sb();
      var s = await sb.rpc('rewards_my_summary');
      if (s.error || !s.data) throw (s.error || new Error('no summary'));
      paintSummary(s.data);
      await Promise.all([loadHistory(false), loadNext(), loadEarn()]);
      document.querySelectorAll('.rw-tab').forEach(function (t) {
        t.addEventListener('click', function () {
          filter = t.dataset.f; document.querySelectorAll('.rw-tab').forEach(function (x) { x.setAttribute('aria-selected', String(x === t)); }); paintHistory();
        });
      });
      $('rwMore').addEventListener('click', function () { loadHistory(true).catch(function () {}); });
      // live: any new transaction (this tab, another tab or another device) refreshes the page numbers
      document.addEventListener('av:rewards', function (e) { if (e.detail) { paintSummary(e.detail); loadHistory(false).catch(function () {}); loadNext(); } });
    } catch (err) {
      console.error('Ace Points load failed:', err);
      $('rwErr').hidden = false;
    }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
