// Student dashboard. Every figure comes from the signed-in user's own records (RLS-protected).
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return AVPremium.esc(s); };
  var sb, user, profile = null, attempts = [], notifs = [], premium = null;
  var views = [], viewsCount = null, saved = [], savedCount = null, goals = [];

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 3200); }
  function safeLink(u) { return typeof u === 'string' && u.charAt(0) === '/' && u.charAt(1) !== '/' ? u : null; }
  function when(iso) { return new Date(iso).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); }
  function pct(a) { return a.total_questions ? Math.round(a.score / a.total_questions * 100) : 0; }

  // ---------- Theme, drawer, menus ----------
  function setTheme(dark) {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : '');
    localStorage.setItem('acevarsityDarkMode', dark ? 'enabled' : 'disabled');
    $('themeBtn').setAttribute('aria-pressed', dark ? 'true' : 'false');
    $('themeBtn').firstElementChild.className = 'fas ' + (dark ? 'fa-sun' : 'fa-moon');
  }
  function drawer(open) {
    $('side').classList.toggle('open', open); $('scrim').classList.toggle('show', open);
    $('menuBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) $('side').querySelector('a,button').focus(); else if (window.innerWidth <= 960) $('menuBtn').focus();
  }
  function wireChrome() {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark');
    $('themeBtn').addEventListener('click', function () { setTheme(document.documentElement.getAttribute('data-theme') !== 'dark'); });
    $('menuBtn').addEventListener('click', function () { drawer(!$('side').classList.contains('open')); });
    $('tabMore').addEventListener('click', function () { drawer(true); });
    $('scrim').addEventListener('click', function () { drawer(false); });
    $('side').addEventListener('click', function (e) { if (e.target.closest('a') && window.innerWidth <= 960) drawer(false); });
    var dd = $('avatarMenu'), ab = $('avatarBtn');
    ab.addEventListener('click', function (e) { e.stopPropagation(); dd.hidden = !dd.hidden; ab.setAttribute('aria-expanded', dd.hidden ? 'false' : 'true'); });
    document.addEventListener('click', function (e) { if (!dd.hidden && !dd.contains(e.target)) { dd.hidden = true; ab.setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (!dd.hidden) { dd.hidden = true; ab.setAttribute('aria-expanded', 'false'); ab.focus(); }
      if ($('side').classList.contains('open')) drawer(false);
    });
    ['logoutBtn', 'logoutBtn2'].forEach(function (id) { $(id).addEventListener('click', function () { logoutAndRedirect('/'); }); });
    $('markAll').addEventListener('click', markAllRead);
  }

  // ---------- Rendering ----------
  function displayName() {
    var n = (profile && profile.full_name) || (user.user_metadata && user.user_metadata.full_name) || (user.email || '').split('@')[0] || 'Student';
    return n.trim();
  }
  function renderChrome() {
    var name = displayName(), btn = $('avatarBtn');
    var url = profile && profile.avatar_url;
    if (url && /^https:\/\//.test(url)) { var img = document.createElement('img'); img.alt = ''; img.src = url; btn.textContent = ''; btn.appendChild(img); }
    else btn.textContent = name.split(/\s+/).slice(0, 2).map(function (p) { return p.charAt(0).toUpperCase(); }).join('');
    $('whoName').textContent = name; $('whoEmail').textContent = user.email || '';
  }
  function renderWelcome() {
    var h = new Date().getHours(), g = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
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
    setStat('stXp', profile && Number.isInteger(profile.xp_points) ? profile.xp_points.toLocaleString('en-NG') : '\u2014', 'XP points');
    setStat('stRank', rank ? '#' + rank.my_rank : '\u2014', rank ? 'of ' + rank.total_ranked + ' ranked' : 'Complete an exam to be ranked');
    setStat('stAch', achEarned === null ? '\u2014' : achEarned, achTotal ? 'of ' + achTotal + ' achievements' : 'Achievements');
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
  function renderAchievements(list) {
    var box = $('achList'); box.textContent = '';
    if (!list || !list.length) { box.appendChild(el('div', 'empty', list ? 'Complete activities to earn your first achievement.' : 'Achievements could not be loaded.')); return; }
    var ul = el('ul', 'ach list'); ul.style.cssText = 'display:flex;flex-wrap:wrap;gap:.6rem';
    list.slice(0, 4).forEach(function (r) {
      var a = r.achievements || {}, li = el('li'), em = el('span', 'em');
      var ic = String(a.icon || '');
      if (/^fa[srb]?[ a-z0-9-]*$/.test(ic) && ic.indexOf('fa-') > -1) em.appendChild(el('i', ic.indexOf('fa-solid') > -1 || /^fa[srb] /.test(ic) ? ic : 'fas ' + ic)); else em.textContent = ic || '\u2605';
      var g = el('div'); g.appendChild(el('b', null, a.name || 'Achievement')); g.appendChild(el('div', null, AVPremium.dateText(r.earned_at) + (a.xp_reward ? ' \u2022 +' + a.xp_reward + ' XP' : '')));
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
    ['bellBadge', 'tabBadge', 'navPill'].forEach(function (id) { var b = $(id); b.textContent = u > 99 ? '99+' : u; b.hidden = u === 0; });
    $('markAll').hidden = u === 0;
    var box = $('notifList'); box.textContent = '';
    if (!notifs.length) { var e = el('div', 'empty'); e.appendChild(el('i', 'fas fa-bell')); e.appendChild(el('p', null, 'You are all caught up. New notifications will appear here.')); box.appendChild(e); return; }
    notifs.forEach(function (n) {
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
      safe(sb.from('user_achievements').select('earned_at, achievements(name, icon, xp_reward)', { count: 'exact' }).eq('user_id', user.id).order('earned_at', { ascending: false }).limit(4)),
      safe(sb.from('achievements').select('id', { count: 'exact', head: true })),
      safe(sb.from('notifications').select('id, user_id, title, body, link_url, is_read, created_at').order('created_at', { ascending: false }).limit(30)),
      safe(AVPremium.getStatus()),
      safe(sb.from('resource_views').select('url, title, course_code, kind, last_viewed_at', { count: 'exact' }).eq('user_id', user.id).order('last_viewed_at', { ascending: false }).limit(4)),
      safe(sb.from('saved_resources').select('id, url, title, course_code, kind, created_at', { count: 'exact' }).eq('user_id', user.id).order('created_at', { ascending: false }).limit(8)),
      safe(sb.from('study_goals').select('id, title, target_date, is_done, created_at').eq('user_id', user.id).order('is_done', { ascending: true }).order('created_at', { ascending: false }).limit(50))
    ]);
    profile = res[0] && res[0].success ? res[0].profile : null;
    attempts = res[1].error ? [] : (res[1].data || []);
    var rank = res[2].error ? null : res[2].data;
    var ua = res[3], achEarned = ua.error ? null : (ua.count != null ? ua.count : (ua.data || []).length);
    var achTotal = res[4].error ? null : res[4].count;
    notifs = res[5].error ? [] : (res[5].data || []);
    premium = res[6] && !res[6].error ? res[6] : null;
    views = res[7].error ? [] : (res[7].data || []); viewsCount = res[7].error ? null : (res[7].count != null ? res[7].count : views.length);
    saved = res[8].error ? [] : (res[8].data || []); savedCount = res[8].error ? null : (res[8].count != null ? res[8].count : saved.length);
    goals = res[9].error ? [] : (res[9].data || []);
    if (!profile || res[1].error) $('loadErr').hidden = false;
    renderChrome(); renderWelcome(); renderStats(rank, achTotal, achEarned);
    renderAttempts(); renderInsights(); renderAchievements(ua.error ? null : ua.data); renderNotifs();
    setStat('stViews', viewsCount === null ? '\u2014' : viewsCount, 'Resources viewed'); setStat('stSaved', savedCount === null ? '\u2014' : savedCount, 'Saved resources');
    renderContinue(); renderSaved(); renderGoals(); wireStudyTools();
    document.body.classList.add('ready');
  }
  document.addEventListener('DOMContentLoaded', init);
})();
