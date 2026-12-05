// Notifications page. Reads only the signed-in user's rows (plus broadcast rows with no user_id); RLS enforces access.
(function () {
  'use strict';
  var PAGE = 25;
  var $ = function (id) { return document.getElementById(id); };
  var sb, user, items = [], offset = 0, hasMore = false, filter = 'all', unread = 0, loading = false;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 3200); }
  function safeLink(u) { return typeof u === 'string' && u.charAt(0) === '/' && u.charAt(1) !== '/' ? u : null; }
  function isUnread(n) { return !!n.user_id && !n.is_read; }

  function ago(iso) {
    var s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (s < 60) return 'Just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' hr ago';
    return new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
  function bucket(iso) {
    var d = new Date(iso), now = new Date();
    var day = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var diff = Math.round((day(now) - day(d)) / 86400000);
    return diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : diff < 7 ? 'This week' : 'Earlier';
  }
  function announce() { document.dispatchEvent(new CustomEvent('av:unread', { detail: { count: unread } })); }

  function visible() {
    return items.filter(function (n) { return filter === 'all' ? true : filter === 'unread' ? isUnread(n) : !isUnread(n); });
  }

  function render() {
    var box = $('ntList'); box.textContent = ''; box.setAttribute('aria-busy', 'false');
    $('cntUnread').textContent = unread ? '(' + (unread > 99 ? '99+' : unread) + ')' : '';
    $('cntAll').textContent = '';
    $('ntMarkAll').hidden = unread === 0;
    $('ntSummary').textContent = unread ? 'You have ' + unread + ' unread notification' + (unread === 1 ? '' : 's') + '.' : 'You are all caught up.';

    var list = visible();
    if (!list.length) {
      var e = el('div', 'nt-empty');
      e.appendChild(el('i', 'fas ' + (filter === 'unread' ? 'fa-check-double' : 'fa-bell-slash')));
      e.appendChild(el('p', null, filter === 'unread' ? 'No unread notifications.' : filter === 'read' ? 'Nothing here yet.' : 'You have no notifications yet. Updates about your account and new resources will show up here.'));
      box.appendChild(e);
    } else {
      var last = null, group = null;
      list.forEach(function (n) {
        var b = bucket(n.created_at);
        if (b !== last) { box.appendChild(el('h2', 'nt-group', b)); group = el('ul', 'nt-items'); box.appendChild(group); last = b; }
        group.appendChild(card(n));
      });
    }
    $('ntMore').hidden = !hasMore;
  }

  function card(n) {
    var own = isUnread(n);
    var li = el('li', 'nt-item' + (own ? ' unread' : ''));
    li.appendChild(el('span', 'nt-dot'));
    var body = el('div', 'nt-body');
    body.appendChild(el('h3', 'nt-title', n.title));
    if (n.body) body.appendChild(el('p', 'nt-text', n.body));
    var meta = el('div', 'nt-meta');
    meta.appendChild(el('time', null, ago(n.created_at)));
    var link = safeLink(n.link_url);
    if (link) { var a = el('a', 'nt-link', 'Open'); a.href = link; a.setAttribute('aria-label', 'Open: ' + n.title); meta.appendChild(a); }
    if (own) { var m = el('button', 'nt-link', 'Mark as read'); m.type = 'button'; m.dataset.id = n.id; meta.appendChild(m); }
    body.appendChild(meta); li.appendChild(body);
    return li;
  }

  async function load() {
    if (loading) return; loading = true;
    var r = await sb.from('notifications').select('id, user_id, title, body, link_url, is_read, created_at')
      .order('created_at', { ascending: false }).range(offset, offset + PAGE - 1);
    loading = false;
    if (r.error) { $('ntErr').hidden = false; $('ntList').setAttribute('aria-busy', 'false'); if (!items.length) $('ntList').textContent = ''; return false; }
    var rows = r.data || [];
    items = items.concat(rows); offset += rows.length; hasMore = rows.length === PAGE;
    return true;
  }

  async function countUnread() {
    var r = await sb.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_read', false);
    if (!r.error && r.count != null) unread = r.count; else unread = items.filter(isUnread).length;
  }

  async function markRead(id) {
    var r = await sb.from('notifications').update({ is_read: true }).eq('id', id).eq('user_id', user.id).select('id');
    if (r.error || !r.data || !r.data.length) { toast('Could not update that notification.'); return; }
    items.forEach(function (n) { if (n.id === id) n.is_read = true; });
    unread = Math.max(0, unread - 1); announce(); render();
  }
  async function markAll() {
    var b = $('ntMarkAll'); b.disabled = true;
    var r = await sb.from('notifications').update({ is_read: true }).eq('user_id', user.id).eq('is_read', false).select('id');
    b.disabled = false;
    if (r.error) { toast('Could not mark notifications as read.'); return; }
    items.forEach(function (n) { if (n.user_id) n.is_read = true; });
    unread = 0; announce(); render(); toast('All notifications marked as read.');
  }

  function wire() {
    $('ntMarkAll').addEventListener('click', markAll);
    $('ntList').addEventListener('click', function (e) { var b = e.target.closest('button[data-id]'); if (b) markRead(b.dataset.id); });
    $('ntMore').addEventListener('click', async function () {
      var b = this; b.disabled = true; await load(); b.disabled = false; render();
    });
    var tabs = Array.prototype.slice.call(document.querySelectorAll('.nt-tab'));
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () {
        filter = t.dataset.filter;
        tabs.forEach(function (x) { x.setAttribute('aria-selected', x === t ? 'true' : 'false'); x.tabIndex = x === t ? 0 : -1; });
        render();
      });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        var nx = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; nx.focus(); nx.click();
      });
      t.tabIndex = i === 0 ? 0 : -1;
    });
  }

  async function init() {
    wire();
    if (!(await requireAuth())) return;
    sb = await AVPremium.sb();
    user = (await getCurrentUser()).user;
    var ok = await load();
    await countUnread();
    if (ok !== false) { render(); announce(); }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
