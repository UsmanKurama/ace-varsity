/* Ambassador dashboard and application form. The database (RLS and functions) enforces all access. */
(function () {
  'use strict';
  var sb, me, a, inst = [], units = [], tab = 'overview';
  var $ = function (i) { return document.getElementById(i); };
  function h(t, p, k) { var n = Object.assign(document.createElement(t), p || {}); (k || []).forEach(function (c) { if (c != null) n.append(c); }); return n; }
  function P(t) { return h('p', { textContent: t }); }
  function card(t, k) { return h('section', { className: 'rw-card' }, [h('h2', { textContent: t })].concat(k)); }
  function btn(t, f) { return h('button', { type: 'button', className: 'rw-btn', textContent: t, onclick: f }); }
  function say(t) { $('ambMsg').textContent = t || ''; }
  async function get(q) { var r = await q; if (r.error) throw r.error; return r.data; }
  async function run(q, ok) { try { await get(q); await draw(); say(ok); } catch (e) { say(String(e.message).replace(/_/g, ' ')); } }
  // Fetch every row: Supabase caps each request (1,000 by default). Ordering by id keeps pages stable.
  async function getAll(table) {
    var out = [], rows;
    do {
      rows = await get(sb.from(table).select('*').order('name').order('id').range(out.length, out.length + 999));
      out = out.concat(rows);
    } while (rows.length);
    return out;
  }
  // Adds a search box above a dropdown. Shows at most 300 matches at a time.
  function searchable(sel) {
    var all = Array.from(sel.options).map(function (o) { return { value: o.value, text: o.text }; });
    var q = h('input', { type: 'search', placeholder: 'Type to search' }), box = h('span', { className: 'rwa-search' });
    q.setAttribute('aria-label', 'Search the list below');
    function fill() {
      var term = q.value.trim().toLowerCase(), keep = sel.value, n = 0;
      sel.replaceChildren.apply(sel, all.filter(function (o) {
        return !o.value || o.value === keep || (o.text.toLowerCase().indexOf(term) >= 0 && n++ < 300);
      }).map(function (o) { return h('option', { value: o.value, textContent: o.text }); }));
      sel.value = keep;
    }
    q.oninput = fill;
    q.onkeydown = function (e) { if (e.key === 'Enter') e.preventDefault(); };
    if (sel.parentNode) sel.replaceWith(box);
    box.append(q, sel);
    fill();
    return box;
  }
  function form(fields, buttons) {
    var f = h('form', { className: 'rwa-form', onsubmit: function (e) { e.preventDefault(); } }), el = {};
    fields.forEach(function (d) {
      var x = d[2] === 'area' ? h('textarea', { rows: 3 }) : d[2] === 'select' ? h('select', {}, d[3].map(function (o) { return h('option', { value: o[0], textContent: o[1] }); })) : h('input', { type: d[2] || 'text' });
      x.required = !d[4]; el[d[0]] = x; f.append(h('label', {}, [d[1], x]));
    });
    buttons.forEach(function (b) { f.append(btn(b[0], function () { if (f.reportValidity()) { var v = {}; for (var k in el) v[k] = el[k].type === 'file' ? el[k].files[0] : el[k].value.trim(); b[1](v); } })); });
    f.el = el; return f;
  }
  var lastMonth = function () { var d = new Date(); d.setDate(0); return d.toISOString().slice(0, 7) + '-01'; };
  var label = function (u) { return (units.concat(inst).find(function (x) { return x.id === u; }) || {}).name; };

  async function apply() {
    var opts = function (list, first) { return [['', first]].concat(list.map(function (x) { return [x.id, x.name]; })); };
    var f = form([['full_name', 'Full name'], ['phone', 'Phone', 'tel'], ['position', 'Position', 'select', [['campus', 'Campus'], ['faculty', 'Faculty'], ['department', 'Departmental']]],
      ['institution_id', 'Institution', 'select', opts(inst, 'Choose')], ['unit_id', 'Faculty or department', 'select', [['', 'Not needed for Campus']], true],
      ['previous_experience', 'Relevant experience', 'area', null, true], ['motivation', 'Why do you want this role?', 'area'],
      ['consent', 'May we store these details to review your application?', 'select', [['', 'Choose'], ['yes', 'Yes, I agree']]]],
      [['Send application', async function (v) {
        delete v.consent;
        var row = Object.assign(v, { email: me.email, user_id: me.id, unit_id: v.unit_id || null, institution: label(v.institution_id), privacy_consent: true, consent_timestamp: new Date().toISOString() });
        var r = await sb.from('campus_ambassador_applications').insert(row);
        if (r.error) return say(r.error.code === '23505' ? 'An application with this email already exists.' : 'Could not send. Check your answers and try again.');
        f.replaceWith(P('Application sent. We will contact you by email.'));
      }]]);
    var school = f.el.institution_id, pos = f.el.position, unit = f.el.unit_id;
    // Only list units of the chosen institution and position.
    pos.onchange = school.onchange = function () {
      var rows = units.filter(function (u) { return u.institution_id === school.value && u.kind === pos.value; });
      unit.replaceChildren.apply(unit, opts(rows, pos.value === 'campus' ? 'Not needed for Campus' : 'Choose unit').map(function (o) { return h('option', { value: o[0], textContent: o[1] }); }));
    };
    searchable(school);
    return [card('Apply to be an ambassador', [f])];
  }

  var views = {
    overview: async function () {
      var ref = await get(sb.rpc('my_referral_info')) || {}, sum = await get(sb.rpc('rewards_my_summary')) || {};
      var sc = await get(sb.from('amb_rewards').select('*').eq('user_id', me.id).order('period', { ascending: false }).limit(1));
      var st = ref.stats || {};
      var kpi = [];
      if (a.status === 'active') {
        var m = await get(sb.rpc('amb_referral_stats', { p_appointment: a.id, p_period: new Date().toISOString().slice(0, 10) }));
        var done = await get(sb.from('amb_submissions').select('id').eq('appointment_id', a.id).eq('status', 'approved'));
        var month = new Date().toISOString().slice(0, 7);
        var tx = await get(sb.from('points_transactions').select('amount').eq('user_id', me.id).eq('activity_key', 'ambassador_reward').gte('created_at', month + '-01'));
        kpi = [P('This month: ' + m.activated + ' activated of target ' + m.target + ' (' + Math.min(100, Math.round(m.activated * 100 / m.target) || 0) + '%). Retained from last month: ' + m.retained),
          P('Campaigns completed: ' + done.length + '. Ambassador AP credited this month: ' + tx.reduce(function (t, x) { return t + x.amount; }, 0))];
      }
      var out = [card(a.code, [me.avatar_url ? h('img', { src: me.avatar_url, alt: '', width: 72, height: 72 }) : null, P(me.full_name),
        P([a.position + ' ambassador', label(a.unit_id), label(a.institution_id)].filter(Boolean).join(', ')), P(a.status + ', ' + a.starts_on + ' to ' + a.ends_on),
        P('Referrals: ' + (st.total || 0) + '. Verified: ' + (st.verified || 0) + '. Active in 30 days: ' + (st.active_30d || 0)),
        P('Ace Points: ' + (sum.available || 0) + '. Level: ' + ((sum.level || {}).name || 'Freshman')),
        P(sc[0] ? 'Latest score: ' + sc[0].score + ' (' + sc[0].period.slice(0, 7) + ')' : 'No score yet.')].concat(kpi))];
      if (a.status === 'offered') out.push(card('Your offer', [btn('Accept offer', function () { run(sb.rpc('amb_respond_offer', { p_accept: true }), 'Accepted'); }),
        btn('Decline', function () { if (confirm('Decline this offer?')) run(sb.rpc('amb_respond_offer', { p_accept: false }), 'Declined'); })]));
      if (a.status === 'offered' || a.status === 'onboarding') out.push(card('Onboarding', ['Accept your offer', 'Set a username and profile photo', 'Read the programme expectations your coordinator sends', 'Wait for an administrator to activate you'].map(P)));
      return out;
    },
    referrals: async function () {
      var r = await get(sb.rpc('my_referral_info'));
      if (!r.eligible || !r.username) return [card('My referrals', [P(r.eligible ? 'Set a username in Account Settings to get your link.' : 'Your link appears once your appointment is active.')])];
      var link = location.origin + '/pages/auth/signup.html?ref=' + encodeURIComponent(r.username), qr = h('div');
      if (window.QRCode) new QRCode(qr, { text: link, width: 180, height: 180 });
      var s = await get(sb.rpc('amb_referral_stats', { p_appointment: a.id, p_period: new Date().toISOString().slice(0, 10) }));
      return [card('My referrals', [P('Code: ' + r.username), P(link), btn('Copy link', function () { navigator.clipboard.writeText(link).then(function () { say('Copied'); }); }), qr,
        P('This month: ' + s.registrations + ' sign-ups, ' + s.activated + ' activated, target ' + s.target + (s.registrations ? ', conversion ' + Math.round(s.activated * 100 / s.registrations) + '%' : '')),
        h('a', { href: '/pages/auth/referrals.html', textContent: 'Full referral history' })])];
    },
    performance: async function () {
      var rows = await get(sb.from('amb_rewards').select('*').eq('user_id', me.id).order('period', { ascending: false }).limit(12));
      var refs = await get(sb.from('referrals').select('created_at').eq('referrer_id', me.id)), weeks = [];
      for (var w = 7; w >= 0; w--) { var end = Date.now() - w * 6048e5; weeks.push([new Date(end - 6048e5).toISOString().slice(5, 10), refs.filter(function (r) { var t = Date.parse(r.created_at); return t > end - 6048e5 && t <= end; }).length]); }
      return [card('Trends', [Amb.chart('Referral sign-ups by week', weeks), Amb.chart('Monthly score', rows.slice().reverse().map(function (r) { return [r.period.slice(0, 7), Number(r.score)]; }))]),
        card('Performance and Ace Points', rows.length ? rows.map(function (r) {
        return h('div', {}, [h('h3', { textContent: r.period.slice(0, 7) + ': score ' + r.score }), h('meter', { min: 0, max: 100, value: r.score }),
          P(r.amount + ' AP (' + r.percent + '% band), ' + r.status + (r.decision_reason ? ': ' + r.decision_reason : '')),
          P(Object.keys(r.components).map(function (k) { return k + ' ' + r.components[k]; }).join(', '))]);
      }) : [P('Scores appear after your first full month.')])];
    },
    campaigns: async function () {
      var cs = await get(sb.from('amb_campaigns').select('*').order('ends_on', { ascending: false })), subs = await get(sb.from('amb_submissions').select('*').eq('appointment_id', a.id));
      return cs.length ? cs.map(function (c) {
        var s = subs.find(function (x) { return x.campaign_id === c.id; }), today = new Date().toISOString().slice(0, 10);
        return card(c.title, [P(c.details), P(c.starts_on + ' to ' + c.ends_on + ', ' + c.status), c.materials_url ? Amb.link(sb, c.materials_url, 'Promotional materials') : null,
          s ? P('Your submission: ' + s.status + (s.review_note ? '. ' + s.review_note : '')) : null,
          c.status === 'active' && c.starts_on <= today && c.ends_on >= today && (!s || s.status !== 'approved') ? form([['sum', 'What you did (20 characters or more)', 'area'], ['url', 'Evidence link (https)', 'url', null, true], ['file', 'Or upload an image (5 MB)', 'file', null, true]],
            [['Submit', async function (v) { try { var url = v.file ? await Amb.upload(sb, 'evidence/' + me.id, v.file) : v.url || null; run(sb.rpc('amb_submit_campaign', { p_campaign: c.id, p_summary: v.sum, p_url: url }), 'Submitted'); } catch (e) { say('Upload failed. Use a JPEG, PNG or WEBP image under 5 MB.'); } }]]) : null]);
      }) : [card('Campaigns', [P('No campaigns for you yet.')])];
    },
    reports: async function () {
      var rows = await get(sb.from('amb_reports').select('*').order('period', { ascending: false }).limit(100));
      var keys = [['activities', 'Activities completed'], ['engagements', 'Promotional engagements', 'number'], ['reach', 'Estimated audience reached', 'number'], ['referrals', 'Referral performance'],
        ['feedback', 'Student feedback'], ['issues', 'Technical issues'], ['challenges', 'Challenges and recommendations'], ['plans', 'Plans for next month']];
      if (a.position !== 'department') keys.push(['team', a.position === 'campus' ? 'Faculty coordination summary' : 'Departmental coordination summary']);
      var mine = rows.find(function (r) { return r.appointment_id === a.id && r.period === lastMonth(); });
      var send = function (submit) { return function (v) { run(sb.rpc('amb_save_report', { p_period: lastMonth(), p_content: v, p_submit: submit }), submit ? 'Report submitted' : 'Draft saved'); }; };
      var f = form(keys.map(function (k) { return [k[0], k[1], k[2] || 'area']; }), [['Save draft', send(false)], ['Submit report', send(true)]]);
      if (mine) Object.keys(f.el).forEach(function (k) { f.el[k].value = mine.content[k] || ''; });
      var out = [card('Report for ' + lastMonth().slice(0, 7), [mine ? P('Status: ' + mine.status + (mine.review_note ? '. ' + mine.review_note : '')) : null,
        !mine || /draft|revision/.test(mine.status) ? f : null])];
      var team = rows.filter(function (r) { return r.appointment_id !== a.id; });
      if (a.position !== 'department') out.push(card('Team reports', team.length ? team.map(function (r) {
        return h('details', {}, [h('summary', { textContent: r.period.slice(0, 7) + ', ' + r.status }), P(Object.keys(r.content).map(function (k) { return k + ': ' + r.content[k]; }).join(' | ')),
          a.position === 'faculty' && /submitted|under/.test(r.status) ? btn('Request changes', function () { var n = prompt('What should change?'); if (n) run(sb.rpc('amb_review_report', { p_id: r.id, p_status: 'revision_required', p_note: n }), 'Sent back'); }) : null]);
      }) : [P('No team reports yet.')]));
      return out;
    },
    team: async function () {
      var t = await get(sb.rpc('amb_team'));
      return [card('My team', t.length ? t.map(function (m) { return h('div', {}, [P(m.code + ' ' + m.name + ', ' + m.position + (m.unit ? ', ' + m.unit : '') + ', ' + m.status + (m.score != null ? ', score ' + m.score : '')),
        m.score != null ? h('meter', { min: 0, max: 100, value: m.score }) : null]); }) : [P('No team members to show.')])];
    },
    notifications: async function () {
      var n = await get(sb.from('notifications').select('*').eq('user_id', me.id).order('created_at', { ascending: false }).limit(30));
      var unread = n.filter(function (x) { return !x.is_read; }).length;
      return [card('Notifications (' + unread + ' unread)', [unread ? btn('Mark all read', function () { run(sb.from('notifications').update({ is_read: true }).eq('user_id', me.id), 'Done'); }) : null]
        .concat(n.map(function (x) { return h('div', {}, [h(x.is_read ? 'span' : 'strong', { textContent: x.title }), P(x.body || '')]); })))];
    }
  };

  async function draw() {
    say();
    a = (await get(sb.from('amb_appointments').select('*').eq('user_id', me.id).neq('status', 'ended')))[0];
    var open = a && a.status === 'active';
    $('ambTabs').hidden = !open; if (!open) tab = 'overview';
    var view = a ? await views[tab]() : await apply();
    $('ambBody').replaceChildren.apply($('ambBody'), view);
  }
  document.addEventListener('DOMContentLoaded', async function () {
    try {
      if (!(await requireAuth())) return; await window.supabaseReady; sb = window.supabase;
      var u = (await sb.auth.getUser()).data.user;
      me = Object.assign(await get(sb.from('profiles').select('*').eq('id', u.id).single()), { id: u.id, email: u.email });
      var both = await Promise.all([getAll('institutions'), getAll('institution_units')]); inst = both[0]; units = both[1];
      var role = ((await get(sb.from('amb_appointments').select('position').eq('user_id', me.id).neq('status', 'ended')))[0] || {}).position;
      Object.keys(views).filter(function (k) { return k !== 'team' || role !== 'department'; }).forEach(function (k) {
        $('ambTabs').append(h('button', { type: 'button', textContent: k[0].toUpperCase() + k.slice(1), onclick: function () { tab = k; draw().catch(function (e) { say(e.message); }); } }));
      });
      $('ambTabs').append(h('a', { href: '/pages/auth/profile.html', textContent: 'Profile' }));
      await draw();
    } catch (e) { $('ambBody').textContent = 'We could not load this page. Please refresh and try again.'; }
  });
})();
