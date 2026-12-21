// Student dashboard. Every figure comes from the signed-in user's own records (RLS-protected).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return AVPremium.esc(s); };
  var sb, user, profile = null, attempts = [], notifs = [], premium = null, rewardsSummary = null;
  var views = [], viewsCount = null, saved = [], savedCount = null, goals = [];

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 3200); }
  function safeLink(u) { return typeof u === 'string' && u.charAt(0) === '/' && u.charAt(1) !== '/' ? u : null; }
  function when(iso) { return new Date(iso).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function newestFirst(a, b) { return (Date.parse(b) || 0) - (Date.parse(a) || 0); }
  function pct(a) { return a.total_questions ? Math.round(a.score / a.total_questions * 100) : 0; }

  // ---------- Page chrome ----------
  // Navigation, theme, account menu and logout live in the shared navbar,
  // footer and bottom bar. Here we only wire page-local behaviour.
  function wireChrome() {
    $('markAll').addEventListener('click', markAllRead);
    wireJumpBar();
    // Landing on /dashboard.html#saved etc.: move focus to the section for keyboard + screen-reader users
    if (location.hash.length > 1) {
      var t = document.getElementById(location.hash.slice(1));
      if (t && t.hasAttribute('tabindex')) setTimeout(function () { t.focus({ preventScroll: true }); }, 400);
    }
  }
  // Highlights the jump-bar chip for the section currently in view.
  function wireJumpBar() {
    var links = Array.prototype.slice.call(document.querySelectorAll('#jump a[data-sec]'));
    if (!links.length) return;
    var map = {};
    links.forEach(function (a) { map[a.dataset.sec] = a; });
    function mark(id) {
      links.forEach(function (a) {
        var on = a.dataset.sec === id;
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
      var cur = map[id];
      if (cur && cur.scrollIntoView && window.innerWidth <= 960) {
        var bar = cur.parentNode;
        bar.scrollTo({ left: cur.offsetLeft - 16, behavior: 'smooth' });
      }
    }
    if (!('IntersectionObserver' in window)) return;
    var seen = {};
    var navH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-h'), 10) || 64;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { seen[en.target.id] = en.isIntersecting; });
      for (var i = 0; i < links.length; i++) { if (seen[links[i].dataset.sec]) { mark(links[i].dataset.sec); return; } }
    }, { rootMargin: '-' + (navH + 70) + 'px 0px -55% 0px' });
    links.forEach(function (a) { var t = document.getElementById(a.dataset.sec); if (t) io.observe(t); });
  }

  // ---------- Rendering ----------
  function displayName() {
    var n = (profile && profile.full_name) || (user.user_metadata && user.user_metadata.full_name) || (user.email || '').split('@')[0] || 'Student';
    return n.trim();
  }
  function renderWelcome() {
    var h = new Date().getHours(), g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
    $('heroDate').textContent = new Date().toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long' });
    $('welcomeTitle').textContent = g + ', ' + displayName().split(/\s+/)[0] + '.';
    var bits = profile ? [profile.university, profile.faculty, profile.level && ('Level ' + String(profile.level).replace(/^Level\s*/i, ''))].filter(Boolean) : [];
    var line = bits.length ? bits.join(' \u2022 ') : 'Welcome to your study space.';
    var msg = attempts.length ? ' Pick up where you left off.' : ' Take your first CBT practice to start tracking progress.';
    $('welcomeSub').textContent = line + '.' + msg;
    var chip = $('planChip');
    if (premium && premium.active) { chip.textContent = 'Premium' + (premium.expiresAt ? ' \u2022 until ' + AVPremium.dateText(premium.expiresAt) : ''); chip.href = '/pages/premium/billing.html'; chip.className = 'chip gold'; }
    else { chip.textContent = 'Free plan \u2022 See Premium'; chip.href = '/pages/premium/pricing.html'; chip.className = 'chip'; }
    var missing = !profile || !profile.university || !profile.faculty || !profile.department || !profile.level;
    $('nudge').hidden = !missing;
  }
  function effectiveStreak() {
    if (!profile || !Number.isInteger(profile.current_streak)) return null;
    var last = profile.last_activity_date, today = new Date().toISOString().slice(0, 10);
    if (!last) return 0;
    var gap = Math.round((Date.parse(today) - Date.parse(last)) / 86400000);
    return gap > 1 ? 0 : profile.current_streak;   // streak lapses after a missed day
  }
  function setStat(id, value, sub) {
    var v = $(id); v.textContent = value; v.classList.remove('skel');
    if (sub != null) { var s = $(id + 'Sub'); s.textContent = sub; s.classList.remove('skel'); }
  }
  function renderStats(rank, achTotal, achEarned) {
    var avg = attempts.length ? Math.round(attempts.reduce(function (s, a) { return s + pct(a); }, 0) / attempts.length) : null;
    var streak = effectiveStreak();
    setStat('stExams', attempts.length, 'Exams completed');
    setStat('stAvg', avg === null ? '\u2014' : avg + '%', 'Average score');
    setStat('stStreak', streak === null ? '\u2014' : streak, profile && profile.longest_streak ? 'Day streak \u2022 best ' + profile.longest_streak : 'Day streak');
    setStat('stAcePoints', rewardsSummary ? Number(rewardsSummary.available || 0).toLocaleString('en-NG') : '\u2014', 'Ace Points');
    setStat('stRank', rank ? '#' + rank.my_rank : '\u2014', rank ? 'of ' + rank.total_ranked + ' ranked' : 'Complete an exam to be ranked');
    setStat('stAch', achEarned === null ? '\u2014' : achEarned, achTotal === null ? 'Achievements earned' : 'of ' + achTotal + ' achievements');
  }
  function renderAttempts() {
    var box = $('recent'); box.textContent = '';
    if (!attempts.length) {
      var e = el('div', 'empty'); e.appendChild(el('i', 'fas fa-pen-to-square')); e.appendChild(el('p', null, 'No exams yet. Your results will appear here.'));
      var a = el('a', 'btn btn-gold', 'Start CBT practice'); a.href = '/cbt/GST-cbt.html'; e.appendChild(a); box.appendChild(e); return;
    }
    var ul = el('ul', 'list');
    attempts.slice(0, 5).forEach(function (a) {
      var p = pct(a), li = el('li', 'row'), g = el('div', 'grow');
      g.appendChild(el('b', null, a.subject)); g.appendChild(el('span', null, when(a.created_at) + ' \u2022 ' + a.score + ' of ' + a.total_questions + ' correct'));
      li.appendChild(g); li.appendChild(el('span', 'pill ' + (p >= 70 ? 'hi' : p >= 50 ? 'mid' : 'lo'), p + '%')); ul.appendChild(li);
    });
    box.appendChild(ul);
  }
  function renderInsights() {
    var box = $('insights'); box.textContent = '';
    if (!(premium && premium.active)) {
      var l = el('div', 'locked'); l.appendChild(el('i', 'fas fa-chart-line')); l.firstChild.style.cssText = 'font-size:1.5rem;color:var(--primary-gold-dark)';
      l.appendChild(el('p', null, 'See your score trend and course averages with Premium.'));
      var a = el('a', 'btn btn-gold', 'See Premium'); a.href = '/pages/premium/pricing.html'; l.appendChild(a); box.appendChild(l); return;
    }
    if (attempts.length < 3) { box.appendChild(el('div', 'empty', 'Complete 3 exams to see your score trend.')); return; }
    var pts = attempts.slice(0, 10).reverse().map(pct), W = 300, H = 150, pad = 24, ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Your last ' + pts.length + ' exam scores: ' + pts.join('%, ') + '%');
    [0, 50, 100].forEach(function (v) {
      var y = H - pad - (H - 2 * pad) * v / 100, ln = document.createElementNS(ns, 'line');
      ln.setAttribute('x1', pad); ln.setAttribute('x2', W - 6); ln.setAttribute('y1', y); ln.setAttribute('y2', y); ln.setAttribute('stroke', 'currentColor'); ln.setAttribute('opacity', '.15'); svg.appendChild(ln);
      var t = document.createElementNS(ns, 'text'); t.setAttribute('x', 2); t.setAttribute('y', y + 4); t.setAttribute('font-size', '10'); t.setAttribute('fill', 'currentColor'); t.setAttribute('opacity', '.6'); t.textContent = v; svg.appendChild(t);
    });
    var xy = pts.map(function (v, i) { return [pad + (W - pad - 10) * i / (pts.length - 1), H - pad - (H - 2 * pad) * v / 100]; });
    var pl = document.createElementNS(ns, 'polyline'); pl.setAttribute('points', xy.map(function (p) { return p.join(','); }).join(' ')); pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', '#1E3A8A'); pl.setAttribute('stroke-width', '2.5'); svg.appendChild(pl);
    xy.forEach(function (p) { var c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', p[0]); c.setAttribute('cy', p[1]); c.setAttribute('r', 3.5); c.setAttribute('fill', '#F59E0B'); svg.appendChild(c); });
    box.appendChild(svg); box.appendChild(el('p', 'sr-only', 'Chart of your last exam scores.'));
    var more = el('a', 'btn btn-line', 'Full analytics'); more.href = '/pages/auth/cbt-history.html'; more.style.marginTop = '.6rem'; box.appendChild(more);
  }
  function renderAchievements(list, failed) {
    var box = $('achList'); box.textContent = '';
    if (failed) { box.appendChild(el('div', 'empty', 'Achievements could not be loaded.')); return; }
    if (!list.length) { box.appendChild(el('div', 'empty', 'Complete activities to earn your first achievement.')); return; }
    var ul = el('ul', 'ach list');
    list.slice().sort(function (a, b) { return newestFirst(a.earnedAt, b.earnedAt); }).slice(0, 3).forEach(function (r) {
      var a = r.achievement, li = el('li'), em = el('span', 'em');
      var ic = String(a.icon || '');
      if (/^fa[srb]?[ a-z0-9-]*$/.test(ic) && ic.indexOf('fa-') > -1) em.appendChild(el('i', ic.indexOf('fa-solid') > -1 || /^fa[srb] /.test(ic) ? ic : 'fas ' + ic)); else em.textContent = ic || '\u2605';
      var earnedAt = r.earnedAt;
      var points = a.points_reward || a.xp_reward;
      var g = el('div'); g.appendChild(el('b', null, a.name || 'Achievement')); g.appendChild(el('div', null, (earnedAt ? AVPremium.dateText(earnedAt) : 'Earned') + (points ? ' \u2022 +' + points + ' AP' : '')));
      g.lastChild.style.cssText = 'font-size:.8rem;color:var(--slate-light)'; li.appendChild(em); li.appendChild(g); ul.appendChild(li);
    });
    box.appendChild(ul);
  }

  // ---------- Continue learning, saved resources, study goals ----------
  function viewerHref(r) {
    return '/pages/tools/view-Pdf.html?file=' + encodeURIComponent(r.url) + '&title=' + encodeURIComponent(r.title) +
      (r.course_code ? '&code=' + encodeURIComponent(r.course_code) : '') + '&type=' + encodeURIComponent(r.kind || 'pdf');
  }
  function emptyBox(icon, text, linkText, href) {
    var e = el('div', 'empty'); e.appendChild(el('i', 'fas ' + icon)); e.appendChild(el('p', null, text));
    if (linkText) { var a = el('a', 'btn btn-gold', linkText); a.href = href; e.appendChild(a); } return e;
  }
  function renderContinue() {
    var box = $('continue'); box.textContent = '';
    if (!views.length) { box.appendChild(emptyBox('fa-book-open-reader', 'Open a resource from the library and it will appear here so you can pick up quickly.', 'Browse library', '/pages/tools/resources.html')); return; }
    var ul = el('ul', 'list');
    views.forEach(function (r) {
      var li = el('li', 'row'), g = el('div', 'grow');
      g.appendChild(el('b', null, r.title)); g.appendChild(el('span', null, (r.course_code ? r.course_code + ' \u2022 ' : '') + (r.kind ? String(r.kind).toUpperCase() + ' \u2022 ' : '') + 'Last opened ' + AVPremium.dateText(r.last_viewed_at)));
      var a = el('a', 'btn btn-line', 'Continue'); a.href = viewerHref(r); a.setAttribute('aria-label', 'Continue ' + r.title);
      li.appendChild(g); li.appendChild(a); ul.appendChild(li);
    });
    box.appendChild(ul);
  }
  function renderSaved() {
    var box = $('savedList'); box.textContent = '';
    if (!saved.length) { box.appendChild(emptyBox('fa-bookmark', 'Press Save while reading a resource to keep it here.', 'Browse library', '/pages/tools/resources.html')); return; }
    var ul = el('ul', 'list');
    saved.forEach(function (r) {
      var li = el('li', 'row'), g = el('div', 'grow'), a = el('a', 'row-link'); a.href = viewerHref(r);
      a.appendChild(el('b', null, r.title)); a.appendChild(el('span', null, (r.course_code ? r.course_code + ' \u2022 ' : '') + 'Saved ' + AVPremium.dateText(r.created_at)));
      g.appendChild(a);
      var rm = el('button', 'mini-btn'); rm.type = 'button'; rm.dataset.rm = r.id; rm.setAttribute('aria-label', 'Remove ' + r.title + ' from saved'); rm.appendChild(el('i', 'fas fa-xmark'));
      li.appendChild(g); li.appendChild(rm); ul.appendChild(li);
    });
    box.appendChild(ul);
  }
  function renderGoals() {
    var box = $('goalList'); box.textContent = '';
    var done = goals.filter(function (g) { return g.is_done; }).length;
    $('goalCount').textContent = goals.length ? done + ' of ' + goals.length + ' done' : '';
    if (!goals.length) { box.appendChild(el('div', 'empty', 'No goals yet. Add one above to stay on track.')); return; }
    var today = new Date().toLocaleDateString('en-CA'), ul = el('ul', 'list');
    goals.forEach(function (g) {
      var li = el('li', 'row'), cb = el('input', 'goal-check'); cb.type = 'checkbox'; cb.checked = g.is_done; cb.dataset.id = g.id; cb.setAttribute('aria-label', 'Mark done: ' + g.title);
      var gr = el('div', 'grow'), t = el('b', 'goal-title' + (g.is_done ? ' done' : ''), g.title); gr.appendChild(t);
      if (g.target_date) {
        var late = !g.is_done && g.target_date < today;
        gr.appendChild(el('span', late ? 'late' : null, (late ? 'Overdue \u2022 ' : 'Target ') + new Date(g.target_date + 'T00:00:00').toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })));
      }
      var del = el('button', 'mini-btn'); del.type = 'button'; del.dataset.del = g.id; del.setAttribute('aria-label', 'Delete goal: ' + g.title); del.appendChild(el('i', 'fas fa-trash'));
      li.appendChild(cb); li.appendChild(gr); li.appendChild(del); ul.appendChild(li);
    });
    box.appendChild(ul);
  }
  function wireStudyTools() {
    $('goalForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var title = $('goalTitle').value.trim(); if (!title) return;
      var btn = e.target.querySelector('button'); btn.disabled = true;
      var r = await sb.from('study_goals').insert({ user_id: user.id, title: title, target_date: $('goalDate').value || null }).select('id, title, target_date, is_done, created_at').single();
      btn.disabled = false;
      if (r.error) { toast(/LIMIT_REACHED/.test(r.error.message) ? 'You have reached the limit of 100 goals.' : 'Could not add that goal. Please try again.'); return; }
      goals.unshift(r.data); goals.sort(function (a, b) { return a.is_done - b.is_done; });
      $('goalTitle').value = ''; $('goalDate').value = ''; renderGoals();
    });
    $('goalList').addEventListener('change', async function (e) {
      var cb = e.target.closest('input[data-id]'); if (!cb) return;
      var r = await sb.from('study_goals').update({ is_done: cb.checked, completed_at: cb.checked ? new Date().toISOString() : null }).eq('id', cb.dataset.id).eq('user_id', user.id).select('id');
      if (r.error || !r.data || !r.data.length) { cb.checked = !cb.checked; toast('Could not update that goal.'); return; }
      goals.forEach(function (g) { if (g.id === cb.dataset.id) g.is_done = cb.checked; });
      goals.sort(function (a, b) { return a.is_done - b.is_done; }); renderGoals();
    });
    $('goalList').addEventListener('click', async function (e) {
      var b = e.target.closest('button[data-del]'); if (!b) return;
      var r = await sb.from('study_goals').delete().eq('id', b.dataset.del).eq('user_id', user.id).select('id');
      if (r.error || !r.data || !r.data.length) { toast('Could not delete that goal.'); return; }
      goals = goals.filter(function (g) { return g.id !== b.dataset.del; }); renderGoals();
    });
    $('savedList').addEventListener('click', async function (e) {
      var b = e.target.closest('button[data-rm]'); if (!b) return;
      var r = await sb.from('saved_resources').delete().eq('id', b.dataset.rm).eq('user_id', user.id).select('id');
      if (r.error || !r.data || !r.data.length) { toast('Could not remove that resource.'); return; }
      saved = saved.filter(function (x) { return x.id !== b.dataset.rm; }); if (savedCount) savedCount--; setStat('stSaved', savedCount, 'Saved resources'); renderSaved();
    });
  }

  // ---------- Notifications ----------
  function unreadCount() { return notifs.filter(function (n) { return n.user_id && !n.is_read; }).length; }
  function renderNotifs() {
    var u = unreadCount();
    var pill = $('jumpPill'); pill.textContent = u > 99 ? '99+' : u; pill.hidden = u === 0;
    document.dispatchEvent(new CustomEvent('av:unread', { detail: { count: u } }));   // navbar bell + bottom bar listen
    $('markAll').hidden = u === 0;
    var box = $('notifList'); box.textContent = '';
    if (!notifs.length) { var e = el('div', 'empty'); e.appendChild(el('i', 'fas fa-bell')); e.appendChild(el('p', null, 'You are all caught up. New notifications will appear here.')); box.appendChild(e); return; }
    notifs.slice().sort(function (a, b) { return newestFirst(a.created_at, b.created_at); }).slice(0, 3).forEach(function (n) {
      var own = !!n.user_id, row = el('div', 'notif ' + (own && !n.is_read ? 'unread' : 'read'));
      row.appendChild(el('span', 'dot')); var b = el('div', 'b');
      b.appendChild(el('div', 't', n.title));
      if (n.body) b.appendChild(el('p', null, n.body));
      var meta = el('div'); meta.appendChild(el('time', null, when(n.created_at)));
      var link = safeLink(n.link_url); if (link) { var a = el('a', 'linkbtn', 'Open'); a.href = link; meta.appendChild(a); }
      if (own && !n.is_read) { var m = el('button', 'linkbtn', 'Mark as read'); m.type = 'button'; m.dataset.id = n.id; meta.appendChild(m); }
      b.appendChild(meta); row.appendChild(b); box.appendChild(row);
    });
  }
  async function markRead(id) {
    var r = await sb.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id', user.id).select('id');
    if (r.error || !r.data || !r.data.length) { toast('Could not update that notification.'); return; }
    notifs.forEach(function (n) { if (n.id === id) n.is_read = true; }); renderNotifs();
  }
  async function markAllRead() {
    var b = $('markAll'); b.disabled = true;
    var r = await sb.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false).select('id');
    b.disabled = false;
    if (r.error) { toast('Could not mark notifications as read.'); return; }
    notifs.forEach(function (n) { if (n.user_id) n.is_read = true; }); renderNotifs(); toast('All notifications marked as read.');
  }

  // ---------- Boot ----------
  async function init() {
    wireChrome();
    $('notifList').addEventListener('click', function (e) { var b = e.target.closest('button[data-id]'); if (b) markRead(b.dataset.id); });
    if (!(await requireAuth())) return;
    sb = await AVPremium.sb();
    user = (await getCurrentUser()).user;
    var safe = function (p) { return Promise.resolve(p).catch(function (e) { return { error: e }; }); };
    var res = await Promise.all([
      safe(getUserProfile(user.id)),
      safe(sb.from('cbt_attempts').select('id, subject, score, total_questions, created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(500)),
      safe(sb.rpc('get_my_cbt_rank').maybeSingle()),
      safe(sb.from('achievements').select('*')),
      safe(sb.rpc('rewards_my_achievements')),
      safe(sb.from('user_achievements').select('achievement_id, earned_at').eq('user_id', user.id)),
      safe(sb.from('notifications').select('id, user_id, title, body, link_url, is_read, created_at').order('created_at', { ascending: false }).limit(30)),
      safe(AVPremium.getStatus()),
      safe(sb.from('resource_views').select('url, title, course_code, kind, last_viewed_at', { count: 'exact' }).eq('user_id', user.id).order('last_viewed_at', { ascending: false }).limit(4)),
      safe(sb.from('saved_resources').select('id, url, title, course_code, kind, created_at', { count: 'exact' }).eq('user_id', user.id).order('created_at', { ascending: false }).limit(8)),
      safe(sb.from('study_goals').select('id, title, target_date, is_done, created_at').eq('user_id', user.id).order('is_done', { ascending: true }).order('created_at', { ascending: false }).limit(50)),
      safe(sb.rpc('rewards_my_summary'))
    ]);
    profile = res[0] && res[0].success ? res[0].profile : null;
    attempts = res[1].error ? [] : (res[1].data || []);
    var rank = res[2].error ? null : res[2].data;
    var achievementLoadFailed = !!(res[3].error || res[5].error);
    if (res[4].error) console.error('Ace achievements could not be loaded:', res[4].error);
    var legacyAchievements = res[3].data || [], aceAchievements = res[4].data || [], earnedRows = res[5].data || [];
    var legacyEarned = {};
    earnedRows.forEach(function (r) { legacyEarned[r.achievement_id] = r.earned_at; });
    var earnedAchievements = legacyAchievements.filter(function (a) { return legacyEarned[a.id]; }).map(function (a) {
      return { achievement: a, earnedAt: legacyEarned[a.id] };
    });
    aceAchievements.forEach(function (a) {
      if (a.unlocked_at) earnedAchievements.push({ achievement: a, earnedAt: a.unlocked_at });
    });
    earnedAchievements.sort(function (a, b) { return Date.parse(b.earnedAt) - Date.parse(a.earnedAt); });
    var achEarned = achievementLoadFailed ? null : earnedAchievements.length;
    var achTotal = achievementLoadFailed ? null : legacyAchievements.length + aceAchievements.length;
    notifs = res[6].error ? [] : (res[6].data || []);
    premium = res[7] && !res[7].error ? res[7] : null;
    views = res[8].error ? [] : (res[8].data || []); viewsCount = res[8].error ? null : (res[8].count != null ? res[8].count : views.length);
    saved = res[9].error ? [] : (res[9].data || []); savedCount = res[9].error ? null : (res[9].count != null ? res[9].count : saved.length);
    goals = res[10].error ? [] : (res[10].data || []);
    rewardsSummary = res[11].error || !res[11].data ? null : res[11].data;
    if (!profile || res[1].error) $('loadErr').hidden = false;
    renderWelcome(); renderStats(rank, achTotal, achEarned);
    renderAttempts(); renderInsights(); renderAchievements(earnedAchievements, achievementLoadFailed); renderNotifs();
    setStat('stViews', viewsCount === null ? '\u2014' : viewsCount, 'Resources viewed'); setStat('stSaved', savedCount === null ? '\u2014' : savedCount, 'Saved resources');
    renderContinue(); renderSaved(); renderGoals(); wireStudyTools();
    document.body.classList.add('ready');
    initReferralCard();
  }

  // ---------- Referral username card: shown only to people who never added one ----------
  var REF_ERR = {
    invalid: 'Use 3 to 20 letters, numbers or underscores.',
    unknown_referrer: 'We could not find a partner, ambassador or admin with that username.',
    not_a_referrer: 'We could not find a partner, ambassador or admin with that username.',
    self: 'You cannot use your own username.',
    already_referred: 'You have already added a referral username.',
    verify_your_email_first: 'Please confirm your email address first.',
    account_too_old: 'This referral can no longer be added.',
    no_profile: 'Something went wrong with your account. Please refresh and try again.'
  };
  async function initReferralCard() {
    try {
      if (sessionStorage.getItem('avRefLater') === '1') return;
      var st = await sb.rpc('my_referral_status');
      if (st.error || !st.data || st.data.referred) return;
      var card = $('refCard'), form = $('refForm'), input = $('refInput'), msg = $('refMsg'), btn = $('refBtn');
      card.hidden = false;
      $('refLater').addEventListener('click', function () { try { sessionStorage.setItem('avRefLater', '1'); } catch (e) {} card.hidden = true; });
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var v = input.value.trim().replace(/^@/, '').toLowerCase();
        msg.className = 'ref-msg';
        if (!/^[a-z0-9_]{3,20}$/.test(v)) { msg.classList.add('err'); msg.textContent = REF_ERR.invalid; return; }
        btn.disabled = true; msg.textContent = 'Checking\u2026';
        var r = await sb.rpc('add_referral_username', { p_ref: v });
        btn.disabled = false;
        var d = r.data;
        if (r.error || !d) { msg.classList.add('err'); msg.textContent = 'Could not save that right now. Please try again.'; return; }
        if (d.ok) {
          msg.classList.add('ok'); msg.textContent = 'Done! You earned ' + d.points + ' Ace Points for joining with @' + d.referrer + '.';
          toast('+' + d.points + ' Ace Points: referral bonus');
          setTimeout(function () { card.hidden = true; }, 5000);
        } else {
          msg.classList.add('err'); msg.textContent = REF_ERR[d.reason] || 'That did not work. Check the username and try again.';
          if (d.reason === 'already_referred') setTimeout(function () { card.hidden = true; }, 3000);
        }
      });
    } catch (e) { /* the card is optional */ }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
