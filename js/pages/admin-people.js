/* Ace Varsity admin: Overview (active users), Users (points, coins, suspend) and Admins (super admin only).
   SECURITY NOTE: what this file shows or hides is only a convenience. Every action calls a database function
   (admin_* / super_admin_*) that checks the caller's role again, so editing this file in the browser grants nothing. */
(function () {
  'use strict';
  var sb, me = { id: null, role: null }, isSuper = false;
  var $ = function (id) { return document.getElementById(id); };
  var usersState = { q: '', rows: [], total: 0 }, PAGE = 25;

  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function fmt(n) { return Number(n || 0).toLocaleString('en-NG'); }
  function when(iso) { return iso ? new Date(iso).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '\u2014'; }
  function pct(a, b) { return b ? Math.round((a / b) * 100) + '% of all users' : ''; }
  async function rpc(name, args) { var r = await sb.rpc(name, args || {}); if (r.error) throw r.error; return r.data; }
  function errText(e) {
    var m = ((e && e.message) || '').trim();
    if (!m || m === 'forbidden') return 'You do not have permission to do this.';
    m = m.replace(/_/g, ' ');
    return m.charAt(0).toUpperCase() + m.slice(1) + (/[.!?]$/.test(m) ? '' : '.');
  }
  function msg(panel, kind, text) {
    var box = panel.querySelector('.ap-msg'); if (!box) return;
    box.textContent = '';
    if (text) box.appendChild(h('div', { class: 'ap-note ' + kind, role: kind === 'err' ? 'alert' : 'status', text: text }));
  }
  var ROLE_LABEL = { super_admin: 'Super admin', admin: 'Admin', moderator: 'Moderator', student: 'Student' };
  function badge(text, cls) { return h('span', { class: 'ap-badge ' + (cls || ''), text: text }); }

  /* ---------- generic dialog (native <dialog>: focus is trapped by the browser) ---------- */
  function modal(opt) {
    return new Promise(function (resolve) {
      var d = h('dialog', { class: 'ap-dialog', 'aria-labelledby': 'apDlgTitle' }), inputs = {};
      var form = h('form', { method: 'dialog' }, [h('h3', { id: 'apDlgTitle', text: opt.title })]);
      if (opt.intro) form.appendChild(h('p', { class: 'ap-help', text: opt.intro }));
      opt.fields.forEach(function (f) {
        var el;
        if (f.type === 'select') el = h('select', {}, f.options.map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
        else if (f.type === 'textarea') el = h('textarea', { rows: '3', maxlength: String(f.max || 300), placeholder: f.placeholder || '' });
        else el = h('input', { type: f.type || 'text', min: f.min, max: f.max, step: f.step, placeholder: f.placeholder || '' });
        if (f.required !== false) el.required = true;
        if (f.value != null) el.value = f.value;
        inputs[f.name] = el;
        form.appendChild(h('label', { class: 'ap-field' }, [h('span', { text: f.label }), el, f.help ? h('small', { text: f.help }) : null]));
      });
      var err = h('div', { class: 'ap-err', role: 'alert' });
      form.appendChild(err);
      form.appendChild(h('div', { class: 'ap-actions' }, [
        h('button', { type: 'submit', class: 'pay-btn', value: 'ok', text: opt.confirm || 'Confirm' }),
        h('button', { type: 'button', class: 'pay-btn alt', text: 'Cancel', onclick: function () { d.close('cancel'); } })]));
      form.addEventListener('submit', function (e) {
        for (var i = 0; i < opt.fields.length; i++) {
          var f = opt.fields[i];
          if (f.minLen && inputs[f.name].value.trim().length < f.minLen) {
            e.preventDefault(); err.textContent = f.label + ' must be at least ' + f.minLen + ' characters.'; inputs[f.name].focus(); return;
          }
        }
      });
      d.appendChild(form); document.body.appendChild(d);
      d.addEventListener('close', function () {
        var out = null;
        if (d.returnValue === 'ok') { out = {}; Object.keys(inputs).forEach(function (k) { out[k] = inputs[k].value.trim(); }); }
        d.remove(); resolve(out);
      });
      d.showModal(); inputs[opt.fields[0].name].focus();
    });
  }

  function statCard(label, value, sub) {
    return h('div', { class: 'pay-card' }, [h('strong', { text: value }), h('span', { text: label }), sub ? h('small', { class: 'ap-sub', text: sub }) : null]);
  }

  /* ---------------- OVERVIEW ---------------- */
  async function loadOverview() {
    var p = $('panel-overview'); p.textContent = '';
    p.appendChild(h('div', { class: 'ap-msg' }));
    try {
      var s = await rpc('admin_activity_stats');
      var t = Number(s.total_users);
      p.appendChild(h('h3', { class: 'ap-h', text: 'Users' }));
      p.appendChild(h('div', { class: 'pay-summary' }, [
        statCard('Total users', fmt(t), 'Everyone with an account'),
        statCard('Daily active (DAU)', fmt(s.dau), 'Last 24 hours \u00B7 ' + pct(s.dau, t)),
        statCard('Weekly active (WAU)', fmt(s.wau), 'Last 7 days \u00B7 ' + pct(s.wau, t)),
        statCard('Monthly active (MAU)', fmt(s.mau), 'Last 30 days \u00B7 ' + pct(s.mau, t)),
        statCard('Yearly active (YAU)', fmt(s.yau), 'Last 365 days \u00B7 ' + pct(s.yau, t))]));
      p.appendChild(h('h3', { class: 'ap-h', text: 'Growth and community' }));
      p.appendChild(h('div', { class: 'pay-summary' }, [
        statCard('New sign-ups (24h)', fmt(s.new_24h)), statCard('New sign-ups (7 days)', fmt(s.new_7d)), statCard('New sign-ups (30 days)', fmt(s.new_30d)),
        statCard('Suspended accounts', fmt(s.suspended)), statCard('Staff (admins and moderators)', fmt(s.staff))]));
      p.appendChild(h('p', { class: 'ap-help', text: 'A user counts as active when they opened Ace Varsity while signed in during that period. Figures as of ' + when(s.as_of) + '.' }));
    } catch (e) { msg(p, 'err', errText(e)); }
  }

  /* ---------------- USERS ---------------- */
  function actionBtn(text, cls, fn) { return h('button', { type: 'button', class: 'file-btn ' + (cls || ''), text: text, onclick: fn }); }

  async function adjustPoints(u) {
    var r = await modal({
      title: 'Add or reduce points: ' + (u.full_name || u.email), confirm: 'Apply',
      intro: 'Current balance: ' + fmt(u.available) + ' Ace Points. The user is notified and this is saved in the audit log.',
      fields: [
        { name: 'dir', label: 'What do you want to do?', type: 'select', options: [['add', 'Add points'], ['reduce', 'Reduce points']] },
        { name: 'amount', label: 'Points (1 to 100,000)', type: 'number', min: '1', max: '100000', step: '1' },
        { name: 'reason', label: 'Reason (shown to the user)', type: 'textarea', minLen: 10, placeholder: 'At least 10 characters' }]
    });
    if (!r) return;
    var n = Math.floor(Number(r.amount));
    if (!(n >= 1)) return msg($('panel-users'), 'err', 'Enter a whole number of points.');
    try {
      var res = await rpc('admin_adjust_points', { p_user: u.id, p_amount: r.dir === 'reduce' ? -n : n, p_reason: r.reason });
      u.available = res.balance; msg($('panel-users'), 'ok', (r.dir === 'reduce' ? 'Reduced ' : 'Added ') + fmt(n) + ' points. New balance: ' + fmt(res.balance) + ' AP.'); renderUsers();
    } catch (e) { msg($('panel-users'), 'err', errText(e)); }
  }

  async function sendCoins(u) {
    var r = await modal({
      title: 'Send coins to ' + (u.full_name || u.email), confirm: 'Send coins',
      intro: 'Coins are Ace Points. The user gets a notification that shows your reason.',
      fields: [
        { name: 'amount', label: 'Coins to send (1 to 100,000)', type: 'number', min: '1', max: '100000', step: '1' },
        { name: 'kind', label: 'What is it for?', type: 'select', options: [['giveaway', 'Giveaway'], ['gift', 'Gift'], ['reward', 'Reward for a task'], ['bonus', 'Bonus'], ['other', 'Other']] },
        { name: 'reason', label: 'Reason / comment', type: 'textarea', minLen: 5, placeholder: 'e.g. December quiz giveaway winner' }]
    });
    if (!r) return;
    var n = Math.floor(Number(r.amount));
    if (!(n >= 1)) return msg($('panel-users'), 'err', 'Enter a whole number of coins.');
    try {
      var res = await rpc('admin_send_coins', { p_user: u.id, p_amount: n, p_kind: r.kind, p_reason: r.reason });
      u.available = res.balance; msg($('panel-users'), 'ok', 'Sent ' + fmt(n) + ' coins to ' + (u.full_name || u.email) + '. New balance: ' + fmt(res.balance) + ' AP.'); renderUsers();
    } catch (e) { msg($('panel-users'), 'err', errText(e)); }
  }

  async function suspend(u) {
    var r = await modal({
      title: 'Suspend ' + (u.full_name || u.email), confirm: 'Suspend account',
      intro: 'They will be signed out everywhere and cannot sign in until you reinstate them. Use this when someone breaks the platform policy.',
      fields: [{ name: 'reason', label: 'Reason (kept in the audit log)', type: 'textarea', minLen: 10, placeholder: 'e.g. Posting spam links in comments' }]
    });
    if (!r) return;
    try { await rpc('admin_suspend_user', { p_user: u.id, p_reason: r.reason }); u.account_status = 'suspended'; u.suspension_reason = r.reason; msg($('panel-users'), 'ok', (u.full_name || u.email) + ' is suspended.'); renderUsers(); }
    catch (e) { msg($('panel-users'), 'err', errText(e)); }
  }

  async function unsuspend(u) {
    var r = await modal({ title: 'Reinstate ' + (u.full_name || u.email), confirm: 'Reinstate', fields: [{ name: 'reason', label: 'Reason', type: 'textarea', minLen: 5, placeholder: 'e.g. Appeal accepted' }] });
    if (!r) return;
    try { await rpc('admin_unsuspend_user', { p_user: u.id, p_reason: r.reason }); u.account_status = 'active'; u.suspension_reason = null; msg($('panel-users'), 'ok', (u.full_name || u.email) + ' can sign in again.'); renderUsers(); }
    catch (e) { msg($('panel-users'), 'err', errText(e)); }
  }

  function renderUsers() {
    var body = $('apUsersBody'); body.textContent = '';
    if (!usersState.rows.length) body.appendChild(h('tr', { class: 'empty-row' }, [h('td', { colspan: '8', text: 'No users found.' })]));
    usersState.rows.forEach(function (u) {
      var staffTarget = u.role === 'admin' || u.role === 'moderator', isMe = u.id === me.id;
      var acts = h('div', { class: 'ap-row-actions' });
      acts.appendChild(actionBtn('Points', '', function () { adjustPoints(u); }));
      if (u.account_status === 'active') acts.appendChild(actionBtn('Send coins', '', function () { sendCoins(u); }));
      if (!isMe && u.role !== 'super_admin' && (!staffTarget || isSuper)) {
        acts.appendChild(u.account_status === 'suspended' ? actionBtn('Reinstate', '', function () { unsuspend(u); }) : actionBtn('Suspend', 'danger', function () { suspend(u); }));
      }
      var who = h('td', {}, [h('div', { class: 'ap-name', text: u.full_name || '(no name)' }), h('small', { class: 'ap-sub', text: u.username ? '@' + u.username : '' })]);
      var st = h('td', {}, [badge(u.account_status === 'suspended' ? 'Suspended' : 'Active', u.account_status === 'suspended' ? 'bad' : 'good')]);
      if (u.suspension_reason) st.appendChild(h('div', { class: 'ap-sub', text: u.suspension_reason }));
      body.appendChild(h('tr', {}, [who, h('td', { text: u.email || '' }), h('td', {}, [badge(ROLE_LABEL[u.role] || u.role, u.role === 'student' ? '' : 'staff')]), st,
        h('td', { class: 'nowrap-cell', text: fmt(u.available) }), h('td', { text: u.is_premium ? 'Premium' : '\u2014' }), h('td', { class: 'nowrap-cell', text: when(u.last_seen_at) }), h('td', {}, [acts])]));
    });
    $('apUsersCount').textContent = 'Showing ' + usersState.rows.length + ' of ' + usersState.total + ' users.';
    $('apUsersMore').hidden = usersState.rows.length >= usersState.total;
  }

  async function fetchUsers(reset) {
    if (reset) { usersState.rows = []; usersState.total = 0; }
    try {
      var rows = await rpc('admin_user_directory', { p_q: usersState.q, p_limit: PAGE, p_offset: usersState.rows.length });
      usersState.rows = usersState.rows.concat(rows || []); usersState.total = rows && rows.length ? Number(rows[0].total_count) : usersState.rows.length;
      renderUsers();
    } catch (e) { msg($('panel-users'), 'err', errText(e)); }
  }

  function loadUsers() {
    var p = $('panel-users'); p.textContent = '';
    var q = h('input', { type: 'search', placeholder: 'Search name, email or username', 'aria-label': 'Search users', class: 'ap-search' });
    var form = h('form', { class: 'pay-toolbar', onsubmit: function (e) { e.preventDefault(); usersState.q = q.value.trim(); fetchUsers(true); } },
      [q, h('button', { type: 'submit', class: 'pay-btn', text: 'Search' })]);
    var head = h('tr', {}, ['User', 'Email', 'Role', 'Status', 'Points', 'Premium', 'Last seen', 'Actions'].map(function (c) { return h('th', { scope: 'col', text: c }); }));
    p.appendChild(h('div', { class: 'ap-msg' }));
    p.appendChild(form);
    p.appendChild(h('div', { id: 'apUsersCount', class: 'ap-help' }));
    p.appendChild(h('div', { class: 'admin-table-wrap' }, [h('table', { class: 'admin-table' }, [h('thead', {}, [head]), h('tbody', { id: 'apUsersBody' })])]));
    p.appendChild(h('div', { style: 'text-align:center;margin-top:1rem' }, [h('button', { type: 'button', id: 'apUsersMore', class: 'pay-btn alt', hidden: true, text: 'Load more', onclick: function () { fetchUsers(false); } })]));
    usersState.q = ''; fetchUsers(true);
  }

  /* ---------------- ADMINS (super admin only) ---------------- */
  async function loadAdmins() {
    var p = $('panel-admins'); p.textContent = '';
    p.appendChild(h('div', { class: 'ap-msg' }));
    if (!isSuper) { msg(p, 'err', 'Only the Super Admin can manage admins.'); return; }
    var email = h('input', { type: 'email', required: true, placeholder: 'person@example.com', 'aria-label': 'Email of the new admin' });
    var note = h('input', { type: 'text', maxlength: '200', placeholder: 'Optional note (kept in the audit log)', 'aria-label': 'Optional note' });
    var addBtn = h('button', { type: 'submit', class: 'pay-btn', text: 'Make admin' });
    var form = h('form', { class: 'pay-form', onsubmit: async function (e) {
      e.preventDefault(); addBtn.disabled = true;
      try { await rpc('super_admin_add_admin', { p_email: email.value.trim(), p_note: note.value.trim() || null }); email.value = ''; note.value = ''; await loadAdmins(); msg($('panel-admins'), 'ok', 'Admin added. They can open the Admin Dashboard now.'); }
      catch (err) { msg(p, 'err', errText(err)); addBtn.disabled = false; }
    } }, [h('div', {}, [h('label', { text: 'Email of the new admin' }), email]), h('div', {}, [h('label', { text: 'Note' }), note]), h('div', {}, [addBtn])]);
    p.appendChild(h('div', { class: 'admin-table-wrap', style: 'padding:1.25rem;margin-bottom:1rem' }, [
      h('h3', { style: 'margin-top:0', text: 'Add an admin' }),
      h('p', { class: 'ap-help', text: 'The person must already have an Ace Varsity account with a verified email. Admins can manage users, points, coins and premium, but cannot add or remove other admins.' }), form]));

    var body = h('tbody');
    var head = h('tr', {}, ['Name', 'Email', 'Role', 'Added', 'Last seen', ''].map(function (c) { return h('th', { scope: 'col', text: c }); }));
    p.appendChild(h('div', { class: 'admin-table-wrap' }, [h('table', { class: 'admin-table' }, [h('thead', {}, [head]), body])]));
    try {
      var rows = await rpc('admin_list_staff');
      rows.forEach(function (u) {
        var act = u.role === 'admin' ? actionBtn('Remove admin', 'danger', async function () {
          var r = await modal({ title: 'Remove admin access from ' + (u.full_name || u.email), confirm: 'Remove admin', intro: 'They become a regular student account again.',
            fields: [{ name: 'note', label: 'Note (optional)', type: 'text', required: false }] });
          if (!r) return;
          try { await rpc('super_admin_remove_admin', { p_user: u.id, p_note: r.note || null }); await loadAdmins(); msg($('panel-admins'), 'ok', 'Admin access removed.'); }
          catch (err) { msg($('panel-admins'), 'err', errText(err)); }
        }) : '';
        body.appendChild(h('tr', {}, [h('td', { text: u.full_name || '(no name)' }), h('td', { text: u.email || '' }), h('td', {}, [badge(ROLE_LABEL[u.role], 'staff')]),
          h('td', { class: 'nowrap-cell', text: when(u.created_at) }), h('td', { class: 'nowrap-cell', text: when(u.last_seen_at) }), h('td', {}, [act])]));
      });
    } catch (e) { msg(p, 'err', errText(e)); }
  }

  var loaders = { overview: loadOverview, users: loadUsers, admins: loadAdmins };

  window.AdminPeople = {
    init: function (opts) {
      sb = window.supabase; me = { id: opts.userId, role: opts.role }; isSuper = opts.role === 'super_admin';
      var isAdmin = isSuper || opts.role === 'admin';
      ['overview', 'users'].forEach(function (t) { var b = document.querySelector('.admin-tab[data-tab="' + t + '"]'); if (b) b.hidden = !isAdmin; });
      var ab = document.querySelector('.admin-tab[data-tab="admins"]'); if (ab) ab.hidden = !isSuper;
      var badgeEl = $('roleBadge'); if (badgeEl) { badgeEl.textContent = ROLE_LABEL[opts.role] || opts.role; badgeEl.hidden = false; }
      return isAdmin;
    },
    handles: function (tab) { return Object.prototype.hasOwnProperty.call(loaders, tab); },
    load: function (tab) { return loaders[tab](); }
  };
})();
