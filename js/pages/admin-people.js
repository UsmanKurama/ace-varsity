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
      if (opt.extra) form.appendChild(opt.extra);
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
        opt.altConfirm ? h('button', { type: 'submit', class: 'pay-btn alt', value: 'alt', text: opt.altConfirm }) : null,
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
        if (d.returnValue === 'ok' || d.returnValue === 'alt') { out = { _via: d.returnValue }; Object.keys(inputs).forEach(function (k) { out[k] = inputs[k].value.trim(); }); }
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
      if (u.account_status === 'active' && u.role !== 'admin' && u.role !== 'super_admin') acts.appendChild(actionBtn('Referral role', '', function () { setReferralRole(u); }));
      if (!isMe && u.role !== 'super_admin' && (!staffTarget || isSuper)) {
        acts.appendChild(u.account_status === 'suspended' ? actionBtn('Reinstate', '', function () { unsuspend(u); }) : actionBtn('Suspend', 'danger', function () { suspend(u); }));
      }
      var who = h('td', {}, [h('div', { class: 'ap-name', text: u.full_name || '(no name)' }), h('small', { class: 'ap-sub', text: u.username ? '@' + u.username : '' })]);
      var st = h('td', {}, [badge(u.account_status === 'suspended' ? 'Suspended' : 'Active', u.account_status === 'suspended' ? 'bad' : 'good')]);
      if (u.suspension_reason) st.appendChild(h('div', { class: 'ap-sub', text: u.suspension_reason }));
      body.appendChild(h('tr', {}, [who, h('td', { text: u.email || '' }), h('td', {}, [badge(ROLE_LABEL[u.role] || u.role, u.role === 'student' ? '' : 'staff'), u.referral_role ? h('div', {}, [badge(REF_KIND[u.referral_role], 'good')]) : null]), st,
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


  /* ---------- toast + read-only dialog ---------- */
  function toast(kind, text) {
    var t = $('apToast'); if (!t) return; t.textContent = '';
    var n = h('div', { class: 'ap-note ' + kind, role: kind === 'err' ? 'alert' : 'status', text: text }); t.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.remove(); }, 9000);
  }
  function showDialog(title, node) {
    var d = h('dialog', { class: 'ap-dialog', style: 'width:min(720px,94vw)', 'aria-label': title }, [h('h3', { text: title }), node,
      h('div', { class: 'ap-actions' }, [h('button', { type: 'button', class: 'pay-btn', text: 'Close', onclick: function () { d.close(); } })])]);
    d.addEventListener('close', function () { d.remove(); }); document.body.appendChild(d); d.showModal();
  }

  /* ---------------- REPLY to a contact message / request / report / contribution ---------------- */
  function describe(source, r) {
    if (source === 'contact') return { name: r.name, email: r.email, subject: r.subject || 'your message', text: r.message };
    if (source === 'course_request') return { name: r.full_name, email: r.email, subject: 'your course request' + (r.course_code ? ' (' + r.course_code + ')' : ''), text: [r.course_code, r.course_title].filter(Boolean).join(' - ') };
    if (source === 'issue') return { name: r.full_name, email: r.email, subject: 'your issue report', text: r.issue_description };
    return { name: r.full_name, email: r.email, subject: 'your resource contribution' + (r.course_code ? ' (' + r.course_code + ')' : ''), text: [r.course_code, r.course_title].filter(Boolean).join(' - ') };
  }
  async function reply(source, row, onDone) {
    var info = describe(source, row), thread = h('div', { class: 'ap-thread' });
    thread.appendChild(h('div', { class: 'ap-quote' }, [h('strong', { text: (info.name || 'Visitor') + ' (' + info.email + ')' }), h('p', { text: info.text || '' })]));
    try {
      var past = await sb.from('admin_replies').select('body, created_at, giver:profiles!admin_replies_sent_by_fkey(full_name)')
        .eq('source', source).eq('source_id', row.id).order('created_at', { ascending: true });
      (past.data || []).forEach(function (x) {
        var g = Array.isArray(x.giver) ? x.giver[0] : x.giver;
        thread.appendChild(h('div', { class: 'ap-quote mine' }, [h('strong', { text: ((g && g.full_name) || 'Staff') + ', ' + when(x.created_at) }), h('p', { text: x.body })]));
      });
    } catch (e) { /* history is optional */ }
    var r = await modal({
      title: 'Reply to ' + (info.name || info.email), confirm: 'Send reply', altConfirm: 'Send and open email', extra: thread,
      intro: 'If this person has an Ace Varsity account, the reply also appears in their notifications. "Send and open email" also opens your email app with the reply ready to send.',
      fields: [
        { name: 'subject', label: 'Subject', type: 'text', value: 'Re: ' + info.subject, max: 150 },
        { name: 'body', label: 'Your reply', type: 'textarea', minLen: 5, max: 4000, placeholder: 'Write your reply here' }]
    });
    if (!r) return;
    try {
      var res = await rpc('admin_reply_to_submission', { p_source: source, p_id: row.id, p_subject: r.subject, p_body: r.body });
      if (r._via === 'alt') {
        var a = document.createElement('a');
        a.href = 'mailto:' + encodeURIComponent(info.email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent(r.subject) + '&body=' + encodeURIComponent(r.body);
        document.body.appendChild(a); a.click(); a.remove();
        toast('ok', 'Reply saved. Your email app should open with it ready to send.');
      } else if (res.in_app) toast('ok', 'Reply saved and sent to their Ace Varsity notifications.');
      else toast('err', 'Reply saved, but this person has no Ace Varsity account so nothing was delivered. Use "Send and open email" to email them.');
      if (onDone) onDone();
    } catch (e) { toast('err', errText(e)); }
  }

  /* ---------------- REFERRALS (admin view of every referrer) ---------------- */
  var REF_KIND = { super_admin: 'Super admin', admin: 'Admin', partner: 'Partner', ambassador: 'Ambassador' };
  async function loadReferrals() {
    var p = $('panel-referrals'); p.textContent = '';
    p.appendChild(h('div', { class: 'ap-msg' }));
    var sel = h('select', { 'aria-label': 'Period', class: 'ap-search', style: 'flex:0 0 auto;min-width:0' }, [['0', 'All time'], ['30', 'Last 30 days'], ['7', 'Last 7 days']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var summary = h('div', { class: 'pay-summary' }), body = h('tbody');
    p.appendChild(h('div', { class: 'pay-toolbar' }, [h('label', { text: 'Show sign-ups for ' }), sel]));
    p.appendChild(summary);
    p.appendChild(h('p', { class: 'ap-help', text: 'Partners, ambassadors and admins each get a referral link built from their username. Make someone a partner or ambassador from the Users tab.' }));
    var head = h('tr', {}, ['Referrer', 'Type', 'Referred (all time)', 'In period', 'Active (30d)', 'Premium', 'Last referral', ''].map(function (c) { return h('th', { scope: 'col', text: c }); }));
    p.appendChild(h('div', { class: 'admin-table-wrap' }, [h('table', { class: 'admin-table' }, [h('thead', {}, [head]), body])]));
    async function run() {
      body.textContent = ''; summary.textContent = '';
      try {
        var rows = await rpc('admin_referral_leaderboard', { p_days: Number(sel.value) });
        var tot = rows.reduce(function (a, r) { return a + Number(r.referred_total); }, 0), per = rows.reduce(function (a, r) { return a + Number(r.referred_period); }, 0);
        summary.appendChild(statCard('Referrers', fmt(rows.length))); summary.appendChild(statCard('People referred (all time)', fmt(tot))); summary.appendChild(statCard('Referred in this period', fmt(per)));
        if (!rows.length) body.appendChild(h('tr', { class: 'empty-row' }, [h('td', { colspan: '8', text: 'No referrers yet.' })]));
        rows.forEach(function (r) {
          var kind = ['admin', 'super_admin'].indexOf(r.role) > -1 ? r.role : r.referral_role;
          var view = Number(r.referred_total) ? actionBtn('View people', '', function () { viewReferred(r); }) : '';
          body.appendChild(h('tr', {}, [
            h('td', {}, [h('div', { class: 'ap-name', text: r.full_name || '(no name)' }), h('small', { class: 'ap-sub', text: r.username ? '@' + r.username : 'No username yet, so no link' })]),
            h('td', {}, [badge(REF_KIND[kind] || kind, 'staff')]), h('td', { text: fmt(r.referred_total) }), h('td', { text: fmt(r.referred_period) }),
            h('td', { text: fmt(r.active_30d) }), h('td', { text: fmt(r.premium_now) }), h('td', { class: 'nowrap-cell', text: when(r.last_referral_at) }), h('td', {}, [view])]));
        });
      } catch (e) { msg(p, 'err', errText(e)); }
    }
    sel.addEventListener('change', run); run();
  }
  async function viewReferred(r) {
    try {
      var rows = await rpc('admin_referrals_of', { p_user: r.user_id, p_limit: 100 });
      var body = h('tbody');
      rows.forEach(function (x) { body.appendChild(h('tr', {}, [h('td', { text: x.full_name || '(no name)' }), h('td', { text: x.email || '' }), h('td', { class: 'nowrap-cell', text: when(x.joined_at) }),
        h('td', { text: x.last_seen_at ? when(x.last_seen_at) : '\u2014' }), h('td', { text: x.is_premium ? 'Premium' : '\u2014' })])); });
      var head = h('tr', {}, ['Name', 'Email', 'Joined', 'Last seen', 'Premium'].map(function (c) { return h('th', { scope: 'col', text: c }); }));
      showDialog('People referred by ' + (r.username ? '@' + r.username : r.full_name), h('div', { class: 'admin-table-wrap' }, [h('table', { class: 'admin-table' }, [h('thead', {}, [head]), body])]));
    } catch (e) { toast('err', errText(e)); }
  }

  /* ---------------- PERFORMANCE of staff (Super Admin: everyone; others: their own) ---------------- */
  async function loadPerformance() {
    var p = $('panel-performance'); p.textContent = '';
    p.appendChild(h('div', { class: 'ap-msg' }));
    var sel = h('select', { 'aria-label': 'Period', class: 'ap-search', style: 'flex:0 0 auto;min-width:0' }, [['30', 'Last 30 days'], ['7', 'Last 7 days'], ['0', 'All time']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var out = h('div');
    p.appendChild(h('div', { class: 'pay-toolbar' }, [h('label', { text: 'Period ' }), sel]));
    p.appendChild(h('p', { class: 'ap-help', text: isSuper ? 'What each admin and moderator has done on the platform. Only the Super Admin can see everyone.' : 'Your own activity on the platform.' }));
    p.appendChild(out);
    async function run() {
      out.textContent = '';
      try {
        var rows = await rpc(isSuper ? 'admin_team_performance' : 'my_staff_performance', { p_days: Number(sel.value) });
        if (!isSuper) {
          var r = rows[0] || {};
          out.appendChild(h('div', { class: 'pay-summary' }, [statCard('Total actions', fmt(r.total_actions)), statCard('Replies sent', fmt(r.replies)), statCard('Messages and requests handled', fmt(r.handled)),
            statCard('Points adjustments', fmt(r.points_actions)), statCard('Coins sent', fmt(r.coins_sent), fmt(r.coins_total) + ' coins in total'), statCard('Accounts suspended', fmt(r.suspensions)),
            statCard('Free Premium given', fmt(r.premium_gifts)), statCard('Article reports handled', fmt(r.reports_handled))]));
          return;
        }
        var body = h('tbody');
        rows.forEach(function (r) {
          body.appendChild(h('tr', {}, [h('td', {}, [h('div', { class: 'ap-name', text: r.full_name || '(no name)' }), h('small', { class: 'ap-sub', text: r.email || '' })]), h('td', {}, [badge(ROLE_LABEL[r.role] || r.role, 'staff')]),
            h('td', { text: fmt(r.replies) }), h('td', { text: fmt(r.handled) }), h('td', { text: fmt(r.points_actions) }), h('td', { text: fmt(r.coins_sent) + ' (' + fmt(r.coins_total) + ')' }),
            h('td', { text: fmt(r.suspensions) }), h('td', { text: fmt(r.premium_gifts) }), h('td', { text: fmt(r.reports_handled) }), h('td', { class: 'ap-name', text: fmt(r.total_actions) }), h('td', { class: 'nowrap-cell', text: when(r.last_seen_at) })]));
        });
        var head = h('tr', {}, ['Staff', 'Role', 'Replies', 'Handled', 'Points changes', 'Coins sent (total)', 'Suspensions', 'Free Premium', 'Reports', 'Total', 'Last seen'].map(function (c) { return h('th', { scope: 'col', text: c }); }));
        out.appendChild(h('div', { class: 'admin-table-wrap' }, [h('table', { class: 'admin-table' }, [h('thead', {}, [head]), body])]));
      } catch (e) { msg(p, 'err', errText(e)); }
    }
    sel.addEventListener('change', run); run();
  }

  async function setReferralRole(u) {
    var r = await modal({ title: 'Referral role for ' + (u.full_name || u.email), confirm: 'Save',
      intro: 'Partners and ambassadors get a My Referrals page with a link built from their username. Everyone else does not see the page or its links.',
      fields: [{ name: 'role', label: 'Referral role', type: 'select', value: u.referral_role || 'none', options: [['none', 'None'], ['partner', 'Partner'], ['ambassador', 'Ambassador']] }] });
    if (!r) return;
    try { var res = await rpc('admin_set_referral_role', { p_user: u.id, p_role: r.role }); u.referral_role = res.referral_role; toast('ok', 'Referral role saved.'); renderUsers(); }
    catch (e) { toast('err', errText(e)); }
  }

  var loaders = { overview: loadOverview, users: loadUsers, admins: loadAdmins, referrals: loadReferrals, performance: loadPerformance };

  window.AdminPeople = {
    init: function (opts) {
      sb = window.supabase; me = { id: opts.userId, role: opts.role }; isSuper = opts.role === 'super_admin';
      var isAdmin = isSuper || opts.role === 'admin';
      ['overview', 'users'].forEach(function (t) { var b = document.querySelector('.admin-tab[data-tab="' + t + '"]'); if (b) b.hidden = !isAdmin; });
      var ab = document.querySelector('.admin-tab[data-tab="admins"]'); if (ab) ab.hidden = !isSuper;
      var rb = document.querySelector('.admin-tab[data-tab="referrals"]'); if (rb) rb.hidden = !isAdmin;
      var pb = document.querySelector('.admin-tab[data-tab="performance"]'); if (pb) pb.hidden = false;
      var badgeEl = $('roleBadge'); if (badgeEl) { badgeEl.textContent = ROLE_LABEL[opts.role] || opts.role; badgeEl.hidden = false; }
      return isAdmin;
    },
    reply: reply,
    handles: function (tab) { return Object.prototype.hasOwnProperty.call(loaders, tab); },
    load: function (tab) { return loaders[tab](); }
  };
})();
