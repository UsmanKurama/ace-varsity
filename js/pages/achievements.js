(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var RING_LEN = 326.7; // 2πr for r=52

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // Achievement icons are either a Font Awesome class string or an emoji/char.
  function iconNode(raw) {
    var ic = String(raw || '').trim(), span = el('span', 'ach-icon');
    if (/^fa[srb]?[ a-z0-9-]*$/.test(ic) && ic.indexOf('fa-') > -1) {
      span.appendChild(el('i', /^fa[srb] |fa-solid|fa-regular|fa-brands/.test(ic) ? ic : 'fas ' + ic));
      span.firstChild.setAttribute('aria-hidden', 'true');
    } else {
      span.textContent = ic || '\u2605';
    }
    return span;
  }

  function dateText(iso) {
    return window.AVPremium && AVPremium.dateText ? AVPremium.dateText(iso) : new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  var all = [];      // [{ a, earnedAt|null }]
  var filter = 'all';

  function card(item) {
    var a = item.a, earned = !!item.earnedAt;
    var li = el('li', 'ach-card' + (earned ? ' is-earned' : ' is-locked'));
    var medal = el('div', 'ach-medal'); medal.appendChild(iconNode(a.icon));
    if (!earned) { var lock = el('span', 'ach-lock'); lock.appendChild(el('i', 'fas fa-lock')); lock.firstChild.setAttribute('aria-hidden', 'true'); medal.appendChild(lock); }
    var body = el('div', 'ach-body');
    body.appendChild(el('h3', null, a.name || 'Achievement'));
    if (a.description) body.appendChild(el('p', 'ach-desc', a.description));
    var foot = el('div', 'ach-foot');
    if (a.points_reward) foot.appendChild(el('span', 'ach-xp', '+' + a.points_reward + ' AP'));
    else if (a.xp_reward) foot.appendChild(el('span', 'ach-xp', '+' + a.xp_reward + ' XP'));
    // progress toward a locked Ace achievement (the server computes it; this only draws it)
    if (!earned && a.threshold) {
      var cur = Math.min(Number(a.progress) || 0, Number(a.threshold)), pct = Math.round((cur / Number(a.threshold)) * 100);
      var bar = el('div', 'ach-prog'); bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', String(a.threshold)); bar.setAttribute('aria-valuenow', String(cur)); bar.setAttribute('aria-label', a.name + ' progress');
      var fill = el('span', 'ach-prog-fill'); fill.style.width = pct + '%'; bar.appendChild(fill); body.appendChild(bar);
      body.appendChild(el('div', 'ach-prog-txt', cur.toLocaleString('en-NG') + ' / ' + Number(a.threshold).toLocaleString('en-NG')));
    }
    foot.appendChild(el('span', 'ach-status', earned ? 'Earned ' + dateText(item.earnedAt) : 'Locked'));
    body.appendChild(foot);
    li.appendChild(medal); li.appendChild(body);
    return li;
  }

  function render() {
    var box = $('groups'); box.textContent = '';
    var shown = all.filter(function (i) { return filter === 'all' || (filter === 'earned') === !!i.earnedAt; });

    if (!shown.length) {
      var e = el('div', 'ach-empty');
      var ic = el('i', 'fas fa-trophy'); ic.setAttribute('aria-hidden', 'true'); e.appendChild(ic);
      e.appendChild(el('p', null, filter === 'earned' ? 'Nothing earned yet. Complete a CBT exam or study session to unlock your first achievement.' : filter === 'locked' ? 'You have unlocked everything available. Impressive.' : 'No achievements are available yet. Check back soon.'));
      box.appendChild(e); return;
    }

    // Group by category when the data has one; earned first inside each group.
    var groups = {}, order = [];
    shown.forEach(function (i) {
      var k = i.a.category || '';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(i);
    });
    order.forEach(function (k) {
      var list = groups[k].sort(function (x, y) {
        if (!!x.earnedAt !== !!y.earnedAt) return x.earnedAt ? -1 : 1;
        return x.earnedAt ? Date.parse(y.earnedAt) - Date.parse(x.earnedAt) : 0;
      });
      var sec = el('section', 'ach-group');
      if (k) sec.appendChild(el('h2', 'ach-group-title', k.charAt(0).toUpperCase() + k.slice(1)));
      var ul = el('ul', 'ach-grid');
      list.forEach(function (i) { ul.appendChild(card(i)); });
      sec.appendChild(ul); box.appendChild(sec);
    });
  }

  function chip(icon, label) {
    var s = el('span', 'ach-chip'); var i = el('i', icon); i.setAttribute('aria-hidden', 'true'); s.appendChild(i); s.appendChild(document.createTextNode(' ' + label)); return s;
  }

  function summary(profile) {
    var earned = all.filter(function (i) { return i.earnedAt; });
    var total = all.length, xp = earned.reduce(function (s, i) { return s + (Number(i.a.xp_reward) || 0); }, 0),
        ap = earned.reduce(function (s, i) { return s + (Number(i.a.points_reward) || 0); }, 0);

    $('ringNum').textContent = earned.length;
    $('ringSub').textContent = total ? 'of ' + total : 'earned';
    $('ring').setAttribute('aria-label', earned.length + ' of ' + total + ' achievements earned');
    var frac = total ? earned.length / total : 0;
    $('ringFill').style.strokeDashoffset = String(RING_LEN * (1 - frac));

    var meta = $('heroMeta'); meta.textContent = '';
    meta.appendChild(chip('fas fa-coins', ap.toLocaleString('en-NG') + ' Ace Points from achievements'));
    if (xp) meta.appendChild(chip('fas fa-bolt', xp.toLocaleString('en-NG') + ' XP'));
    var streak = profile && Number.isInteger(profile.current_streak) ? profile.current_streak : null;
    if (streak !== null) {
      var last = profile.last_activity_date, today = new Date().toISOString().slice(0, 10);
      var gap = last ? Math.round((Date.parse(today) - Date.parse(last)) / 86400000) : 99;
      meta.appendChild(chip('fas fa-fire', (gap > 1 ? 0 : streak) + '-day streak'));
    }
    if (total && earned.length === total) $('heroSub').textContent = 'You have unlocked every achievement. Outstanding.';
    else if (total) $('heroSub').textContent = (total - earned.length) + ' more to unlock. Keep practising and studying.';

    $('cAll').textContent = total; $('cEarned').textContent = earned.length; $('cLocked').textContent = total - earned.length;
  }

  function wireTabs() {
    var tabs = document.querySelectorAll('.ach-tab');
    tabs.forEach(function (t) {
      t.addEventListener('click', function () {
        filter = t.dataset.filter;
        tabs.forEach(function (x) { x.setAttribute('aria-selected', String(x === t)); });
        render();
      });
    });
  }

  async function init() {
    if (!(await requireAuth())) return;
    try {
      var sb = await AVPremium.sb();
      var user = (await getCurrentUser()).user;
      var safe = function (p) { return Promise.resolve(p).catch(function (e) { return { error: e }; }); };
      var res = await Promise.all([
        safe(sb.from('achievements').select('*')),
        safe(sb.rpc('rewards_my_achievements')),
        safe(sb.from('user_achievements').select('achievement_id, earned_at').eq('user_id', user.id)),
        safe(getUserProfile(user.id))
      ]);
      if (res[0].error || res[2].error) throw (res[0].error || res[2].error);

      var earnedMap = {};
      (res[2].data || []).forEach(function (r) { earnedMap[r.achievement_id] = r.earned_at; });
      // Ace achievements (new engine, with progress) first, then the classic XP achievements.
      var ace = (res[1].data || []).map(function (a) { return { a: a, earnedAt: a.unlocked_at || null }; });
      var classic = (res[0].data || []).map(function (a) { a.category = 'classic'; return { a: a, earnedAt: earnedMap[a.id] || null }; });
      all = ace.concat(classic);

      summary(res[3] && res[3].success ? res[3].profile : null);
      $('toolbar').hidden = false; $('cta').hidden = false;
      wireTabs(); render();
    } catch (err) {
      console.error('Achievements load failed:', err);
      $('groups').textContent = '';
      $('loadErr').hidden = false;
      $('ringNum').textContent = '\u2014';
    }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
