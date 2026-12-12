/* Ace Points admin panel.
   SECURITY NOTE: this page only checks the role to decide whether to SHOW itself. Every action below is an RPC or
   table read that the database refuses unless the caller is an admin (rw_require_admin / RLS), so editing this
   file in the browser grants nothing. */
(function () {
  'use strict';
  var sb, $ = function (id) { return document.getElementById(id); }, tab = 'overview';

  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'class') n.className = attrs[k]; else if (k === 'text') n.textContent = attrs[k]; else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k] === true ? '' : attrs[k]); });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function fmt(n) { return Number(n || 0).toLocaleString('en-NG'); }
  function dt(i) { return i ? new Date(i).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''; }
  function msg(kind, text) { var m = $('rwaMsg'); m.textContent = ''; if (text) m.appendChild(h('div', { class: 'rwa-msg ' + kind, text: text })); }
  async function call(name, args) { var r = await sb.rpc(name, args || {}); if (r.error) throw r.error; return r.data; }
  function errText(e) { var m = (e && e.message) || 'Something went wrong'; return m.replace(/_/g, ' '); }
  function card(title, kids) { return h('section', { class: 'rw-card' }, [title ? h('h2', { text: title }) : null].concat(kids)); }
  function table(cols, rows, numCols) {
    var t = h('table', { class: 'rw-table' }), th = h('tr');
    cols.forEach(function (c, i) { th.appendChild(h('th', { scope: 'col', class: (numCols || []).indexOf(i) > -1 ? 'rw-num' : '', text: c })); });
    t.appendChild(h('thead', {}, [th]));
    var tb = h('tbody'); rows.forEach(function (r) { tb.appendChild(r); }); t.appendChild(tb);
    if (!rows.length) { var tr = h('tr'), td = h('td', { class: 'rw-muted', text: 'Nothing here yet.', colspan: String(cols.length) }); tr.appendChild(td); tb.appendChild(tr); }
    return h('div', { class: 'rw-table-wrap' }, [t]);
  }
  function row(cells) { var tr = h('tr'); cells.forEach(function (c) { tr.appendChild(c instanceof Node && c.tagName === 'TD' ? c : h('td', {}, [c instanceof Node ? c : String(c == null ? '' : c)])); }); return tr; }
  function numCell(v) { return h('td', { class: 'rw-num', text: v }); }

  // mandatory-reason dialog (accessible: native <dialog>, focus trapped by the browser)
  function askReason(title, extra) {
    return new Promise(function (resolve) {
      var d = h('dialog', { 'aria-labelledby': 'rwaDlgT', style: 'border:0;border-radius:14px;padding:1.2rem;max-width:min(440px,92vw)' });
      var ta = h('textarea', { rows: '3', required: true, style: 'width:100%', placeholder: 'At least 10 characters. This is stored in the audit log.' });
      var amt = extra === 'amount' ? h('input', { type: 'number', step: '1', style: 'width:100%', 'aria-label': 'Points (negative to deduct)' }) : null;
      var f = h('form', { method: 'dialog' }, [h('h3', { id: 'rwaDlgT', text: title }), amt ? h('label', { class: 'rw-muted', text: 'Points (use a minus sign to deduct)' }) : null, amt, h('label', { class: 'rw-muted', text: 'Reason (required)' }), ta,
        h('div', { class: 'rwa-form' }, [h('button', { type: 'submit', class: 'rw-btn rw-btn--gold', value: 'ok', text: 'Confirm' }), h('button', { type: 'button', class: 'rw-btn', text: 'Cancel', onclick: function () { d.close('cancel'); } })])]);
      f.addEventListener('submit', function (e) {
        if (ta.value.trim().length < 10) { e.preventDefault(); ta.setCustomValidity('Please give a reason of at least 10 characters.'); ta.reportValidity(); return; }
        ta.setCustomValidity('');
      });
      d.appendChild(f); document.body.appendChild(d);
      d.addEventListener('close', function () { var ok = d.returnValue === 'ok'; var out = ok ? { reason: ta.value.trim(), amount: amt ? Number(amt.value) : null } : null; d.remove(); resolve(out); });
      d.showModal(); (amt || ta).focus();
    });
  }

  /* ---------------- tabs ---------------- */
  var views = {
    overview: async function (root) {
      var s = await call('admin_rewards_stats');
      var k = h('div', { class: 'rwa-kpis' });
      [['Points issued', fmt(s.total_issued)], ['Reversed / deducted', fmt(s.total_reversed)], ['Outstanding balances', fmt(s.outstanding)], ['Users with points', fmt(s.users_with_points)],
       ['Premium (verified) users', fmt(s.premium_users)], ['Rewarded events today', fmt(s.events_today)], ['Points issued today', fmt(s.points_today)], ['Open fraud flags', fmt(s.open_flags)]]
        .forEach(function (p) { k.appendChild(h('div', { class: 'rw-stat' }, [h('small', { text: p[0] }), h('b', { text: p[1] })])); });
      root.appendChild(k);
      var max = Math.max.apply(null, (s.daily || []).map(function (d) { return Number(d.points); }).concat([1]));
      var spark = h('div', { class: 'rwa-spark', role: 'img', 'aria-label': 'Points issued per day, last 14 days' });
      (s.daily || []).forEach(function (d) { var b = h('span', { title: d.day + ': ' + fmt(d.points) + ' AP, ' + d.users + ' users' }); b.style.height = Math.max(2, (Number(d.points) / max) * 100) + '%'; spark.appendChild(b); });
      root.appendChild(card('Points issued, last 14 days', [spark]));
      root.appendChild(card('Top activities (30 days)', [table(['Activity', 'Events', 'Points'], (s.top_activities || []).map(function (a) { return row([a.title, numCell(fmt(a.events)), numCell(fmt(a.points))]); }), [1, 2])]));
      root.appendChild(card('Engagement by platform section (30 days)', [table(['Section', 'Events', 'Users'], (s.by_section || []).map(function (a) { return row([a.section, numCell(fmt(a.events)), numCell(fmt(a.users))]); }), [1, 2])]));
    },

    users: async function (root) {
      var q = h('input', { type: 'search', placeholder: 'Name, email, username or user id', 'aria-label': 'Search users', style: 'min-width:260px' });
      var out = h('div'), hist = h('div');
      async function run(e) {
        if (e) e.preventDefault();
        out.textContent = ''; hist.textContent = '';
        try {
          var rows = await call('admin_search_users', { p_q: q.value, p_limit: 25 });
          out.appendChild(table(['Name', 'Email', 'Available', 'Lifetime', 'Verified', ''], rows.map(function (u) {
            return row([u.full_name || u.username || '(no name)', u.email || '', numCell(fmt(u.available)), numCell(fmt(u.lifetime_earned)), u.verified ? 'Yes' : 'No',
              h('button', { type: 'button', class: 'rwa-link', text: 'History / adjust', onclick: function () { showUser(u); } })]);
          }), [2, 3]));
        } catch (err) { msg('err', errText(err)); }
      }
      async function showUser(u, before) {
        hist.textContent = '';
        var rows = await call('admin_user_history', { p_user: u.id, p_limit: 50, p_before: before || null });
        var head = h('div', { class: 'rwa-form' }, [h('strong', { text: (u.full_name || u.username) + ' · ' + fmt(u.available) + ' AP available' }),
          h('button', { type: 'button', class: 'rw-btn', text: 'Award or deduct points', onclick: async function () {
            var r = await askReason('Manual points adjustment for ' + (u.full_name || 'user'), 'amount'); if (!r) return;
            try { var res = await call('admin_adjust_points', { p_user: u.id, p_amount: r.amount, p_reason: r.reason }); msg('ok', 'Done. New balance ' + fmt(res.balance) + ' AP.'); u.available = res.balance; showUser(u); }
            catch (err) { msg('err', errText(err)); } } }),
          h('button', { type: 'button', class: 'rw-btn', text: 'Reverse all recent earnings…', onclick: async function () {
            var r = await askReason('Reverse every credit from the last 7 days'); if (!r) return;
            try { var n = await call('admin_reverse_user_activity', { p_user: u.id, p_activity: null, p_since: new Date(Date.now() - 7 * 864e5).toISOString(), p_reason: r.reason }); msg('ok', n + ' transactions reversed.'); showUser(u); }
            catch (err) { msg('err', errText(err)); } } })]);
        hist.appendChild(card('', [head, table(['Date', 'Activity', 'Points', 'Balance', ''], rows.map(function (t) {
          return row([dt(t.created_at), (t.title || t.tx_type) + (t.multiplier > 1 ? ' (' + t.multiplier + 'x)' : '') + (t.reversed ? ' — reversed' : ''), numCell((t.amount > 0 ? '+' : '') + fmt(t.amount)), numCell(fmt(t.balance_after)),
            (t.amount > 0 && !t.reversed && ['earn', 'achievement', 'admin_award'].indexOf(t.tx_type) > -1) ? h('button', { type: 'button', class: 'rwa-link', text: 'Reverse', onclick: async function () {
              var r = await askReason('Reverse this credit'); if (!r) return;
              try { await call('admin_reverse_transaction', { p_tx: t.id, p_reason: r.reason }); msg('ok', 'Reversed.'); showUser(u); } catch (err) { msg('err', errText(err)); } } }) : '']);
        }), [2, 3])]));
      }
      root.appendChild(card('Find a user', [h('form', { class: 'rwa-form', onsubmit: run }, [q, h('button', { type: 'submit', class: 'rw-btn rw-btn--gold', text: 'Search' })]), out]));
      root.appendChild(hist); run();
    },

    activities: async function (root) {
      var r = await sb.from('reward_activities').select('*').order('sort_order'); if (r.error) throw r.error;
      var rows = r.data.map(function (a) {
        var pts = h('input', { class: 'rwa-cell-input', type: 'number', min: '0', value: a.base_points, 'aria-label': a.title + ' base points' });
        var dl = h('input', { class: 'rwa-cell-input', type: 'number', min: '0', value: a.daily_limit == null ? '' : a.daily_limit, placeholder: 'none', 'aria-label': a.title + ' daily limit' });
        var en = h('input', { type: 'checkbox', 'aria-label': a.title + ' enabled' }); en.checked = a.is_enabled;
        var mu = h('input', { type: 'checkbox', 'aria-label': a.title + ' multiplier eligible' }); mu.checked = a.multiplier_eligible;
        var rv = h('input', { type: 'checkbox', 'aria-label': a.title + ' verified only' }); rv.checked = a.requires_verified;
        var save = h('button', { type: 'button', class: 'rwa-link', text: 'Save', onclick: async function () {
          try { await call('admin_upsert_activity', { p_data: { activity_key: a.activity_key, base_points: Number(pts.value), daily_limit: dl.value === '' ? null : Number(dl.value), is_enabled: en.checked, multiplier_eligible: mu.checked, requires_verified: rv.checked } }); msg('ok', a.title + ' saved.'); }
          catch (err) { msg('err', errText(err)); } } });
        return row([h('td', {}, [h('strong', { text: a.title }), h('br'), h('small', { class: 'rw-muted', text: a.activity_key + ' · ' + a.source + ' · ' + a.frequency })]), h('td', {}, [pts]), h('td', {}, [dl]), h('td', {}, [mu]), h('td', {}, [rv]), h('td', {}, [en]), h('td', {}, [save])]);
      });
      root.appendChild(card('Reward registry', [h('p', { class: 'rw-muted', text: 'Changes apply immediately to new activity. Daily limit counts rewarded events per user per day. Disabled integration points stay off until that module exists.' }),
        table(['Activity', 'Base AP', 'Daily limit', 'Multiplier', 'Verified only', 'Enabled', ''], rows)]));
      var f = { activity_key: h('input', { required: true, pattern: '[a-z0-9_]{3,60}', placeholder: 'watch_video' }), title: h('input', { required: true }), category: h('select', {}, ['learning', 'reading', 'engagement', 'general', 'creation'].map(function (c) { return h('option', { value: c, text: c }); })),
        base_points: h('input', { type: 'number', min: '1', required: true, value: '5' }), source: h('select', {}, ['client_claim', 'reading_session', 'db_trigger', 'system'].map(function (c) { return h('option', { value: c, text: c }); })),
        frequency: h('select', {}, ['once_per_ref', 'once_per_day_ref', 'once_per_day', 'once_ever', 'unlimited'].map(function (c) { return h('option', { value: c, text: c }); })) };
      root.appendChild(card('Add an activity', [h('form', { class: 'rwa-form', onsubmit: async function (e) {
        e.preventDefault();
        try { await call('admin_upsert_activity', { p_data: { activity_key: f.activity_key.value, title: f.title.value, category: f.category.value, base_points: Number(f.base_points.value), source: f.source.value, frequency: f.frequency.value, is_enabled: false } }); msg('ok', 'Added (disabled). Enable it once the module reports it.'); render(); }
        catch (err) { msg('err', errText(err)); } } },
        Object.keys(f).map(function (k) { return h('label', {}, [k.replace('_', ' '), f[k]]); }).concat([h('button', { type: 'submit', class: 'rw-btn rw-btn--gold', text: 'Add' })]))]));
    },

    achievements: async function (root) {
      var r = await sb.from('reward_achievements').select('*').order('category').order('sort_order'); if (r.error) throw r.error;
      var rows = r.data.map(function (a) {
        var th = h('input', { class: 'rwa-cell-input', type: 'number', min: '1', value: a.threshold, 'aria-label': a.name + ' threshold' });
        var pr = h('input', { class: 'rwa-cell-input', type: 'number', min: '1', value: a.points_reward, 'aria-label': a.name + ' reward' });
        var on = h('input', { type: 'checkbox', 'aria-label': a.name + ' active' }); on.checked = a.is_active;
        return row([h('td', {}, [h('strong', { text: a.name }), h('br'), h('small', { class: 'rw-muted', text: a.category + ' · ' + a.metric })]), h('td', {}, [th]), h('td', {}, [pr]), h('td', {}, [on]),
          h('td', {}, [h('button', { type: 'button', class: 'rwa-link', text: 'Save', onclick: async function () {
            try { await call('admin_upsert_achievement', { p_data: { slug: a.slug, threshold: Number(th.value), points_reward: Number(pr.value), is_active: on.checked } }); msg('ok', a.name + ' saved.'); } catch (err) { msg('err', errText(err)); } } })])]);
      });
      root.appendChild(card('Achievements', [h('p', { class: 'rw-muted', text: 'Unlocking is automatic and happens once per user. Lowering a threshold unlocks it for people who already qualify the next time they earn points.' }), table(['Achievement', 'Threshold', 'Reward AP', 'Active', ''], rows)]));
      var f = { slug: h('input', { required: true, pattern: '[a-z0-9_]{3,60}' }), name: h('input', { required: true }), description: h('input', { required: true, style: 'min-width:240px' }),
        category: h('select', {}, ['reading', 'writing', 'engagement', 'learning', 'consistency', 'exploration'].map(function (c) { return h('option', { value: c, text: c }); })),
        metric: h('input', { required: true, placeholder: 'reads | activity:watch_video', style: 'min-width:200px' }), threshold: h('input', { type: 'number', min: '1', required: true }), points_reward: h('input', { type: 'number', min: '1', required: true, value: '10' }) };
      root.appendChild(card('Add an achievement', [h('p', { class: 'rw-muted', text: 'Metrics: reads, articles_published, comments_written, discussions, likes_received, helpful_answers, lessons, assessments, perfect_scores, streak_days, learning_activities, explorer, lifetime_points, or activity:<activity_key> to count any registry activity.' }),
        h('form', { class: 'rwa-form', onsubmit: async function (e) { e.preventDefault(); try { var d = {}; Object.keys(f).forEach(function (k) { d[k] = f[k].value; }); d.threshold = Number(d.threshold); d.points_reward = Number(d.points_reward); await call('admin_upsert_achievement', { p_data: d }); msg('ok', 'Added.'); render(); } catch (err) { msg('err', errText(err)); } } },
          Object.keys(f).map(function (k) { return h('label', {}, [k.replace('_', ' '), f[k]]); }).concat([h('button', { type: 'submit', class: 'rw-btn rw-btn--gold', text: 'Add' })]))]));
    },

    settings: async function (root) {
      var rows = (await call('admin_list_settings')).map(function (s) {
        var big = JSON.stringify(s.value).length > 40;
        var inp = big ? h('textarea', { rows: '3', style: 'width:100%;font-family:monospace', 'aria-label': s.key }) : h('input', { style: 'width:160px', 'aria-label': s.key });
        inp.value = typeof s.value === 'string' ? s.value : JSON.stringify(s.value);
        return row([h('td', {}, [h('strong', { text: s.key }), h('br'), h('small', { class: 'rw-muted', text: s.description || '' })]), h('td', {}, [inp]),
          h('td', {}, [h('button', { type: 'button', class: 'rwa-link', text: 'Save', onclick: async function () {
            var v = inp.value.trim(); try { v = JSON.parse(v); } catch (e) { /* plain text, e.g. timezone */ }
            try { await call('admin_update_setting', { p_key: s.key, p_value: v }); msg('ok', s.key + ' saved.'); } catch (err) { msg('err', errText(err)); } } })])]);
      });
      root.appendChild(card('Settings', [h('p', { class: 'rw-muted', text: 'verified_multiplier is the boost for Verified Premium members (1 to 100). Daily and monthly caps are in base points, before the multiplier. Redemptions stay locked until the store is launched.' }), table(['Setting', 'Value', ''], rows)]));
    },

    flags: async function (root) {
      var fl = await call('admin_list_flags', { p_status: 'open', p_limit: 100 });
      var rows = fl.map(function (f) {
        function act(label, st) { return h('button', { type: 'button', class: 'rwa-link', style: 'margin-right:.6rem', text: label, onclick: async function () { try { await call('admin_review_flag', { p_id: f.id, p_status: st, p_note: null }); render(); } catch (err) { msg('err', errText(err)); } } }); }
        return row([dt(f.created_at), f.full_name || f.user_id || '', h('span', { class: 'rwa-sev-' + f.severity, text: f.flag_type + ' (' + f.severity + ')' }), h('code', { text: JSON.stringify(f.details).slice(0, 120) }), h('td', {}, [act('Dismiss', 'dismissed'), act('Reviewed', 'reviewed'), act('Actioned', 'actioned')])]);
      });
      root.appendChild(card('Open flags', [h('p', { class: 'rw-muted', text: 'Flags are signals, not verdicts. Review the user history (Users tab) before reversing anything.' }), table(['When', 'User', 'Type', 'Details', ''], rows)]));
      var ips = await call('admin_shared_ip_accounts', { p_days: 7, p_min_accounts: 3 });
      root.appendChild(card('Several accounts earning from one network (7 days)', [h('p', { class: 'rw-muted', text: 'Shared Wi-Fi in a hostel or cyber café is normal. Look for many accounts with high points.' }),
        table(['Network (hashed)', 'Accounts', 'Events', 'Points'], ips.map(function (i) { return row([i.ip_hash.slice(0, 12) + '…', numCell(i.accounts), numCell(fmt(i.events)), numCell(fmt(i.points))]); }), [1, 2, 3])]));
    },

    premium: async function (root) {
      var rows = await call('admin_list_verified', { p_limit: 100, p_offset: 0 });
      root.appendChild(card('Verified Premium users (' + rows.length + (rows.length === 100 ? '+' : '') + ')', [table(['Name', 'Email', 'Premium until', 'Available AP', 'Lifetime AP'], rows.map(function (u) { return row([u.full_name || u.username || '', u.email || '', dt(u.premium_expires_at), numCell(fmt(u.available)), numCell(fmt(u.lifetime_earned))]); }), [3, 4])]));
    },

    audit: async function (root) {
      var r = await sb.from('reward_audit_logs').select('*').order('id', { ascending: false }).limit(100); if (r.error) throw r.error;
      root.appendChild(card('Audit log (latest 100)', [table(['When', 'Action', 'Entity', 'Reason'], r.data.map(function (a) { return row([dt(a.created_at), a.action, (a.entity || '') + ' ' + (a.entity_id || ''), a.reason || '']); }))]));
    }
  };

  async function render() {
    var body = $('rwaBody'); body.textContent = '';
    var root = h('div', { style: 'display:flex;flex-direction:column;gap:1rem' }); body.appendChild(root);
    try { await views[tab](root); } catch (err) { msg('err', errText(err)); }
  }

  async function init() {
    var gate = $('rwaGate');
    try {
      var u = await getCurrentUser();
      if (!u.success || !u.user) { sessionStorage.setItem('redirectAfterLogin', location.pathname); location.href = '/pages/auth/login.html'; return; }
      var p = await getUserProfile(u.user.id);
      if (!p.success || !p.profile || ['admin', 'super_admin'].indexOf(p.profile.role) < 0) { gate.textContent = 'Only administrators can open this page.'; return; }   // display only; the database enforces it
      sb = await AVPremium.sb();
      gate.hidden = true; $('rwaApp').hidden = false;
      $('rwaTabs').addEventListener('click', function (e) {
        var b = e.target.closest('button[data-t]'); if (!b) return;
        tab = b.dataset.t; msg('', '');
        document.querySelectorAll('#rwaTabs button').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); }); render();
      });
      render();
    } catch (e) { gate.textContent = 'Could not verify your session. Please sign in again.'; }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
