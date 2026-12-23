/* Ambassador admin. This page only decides what to show; the database refuses every action from non-admins. */
(function () {
  'use strict';
  var sb, tab = 'overview', $ = function (i) { return document.getElementById(i); };
  function h(tag, props, kids) {
    var n = Object.assign(document.createElement(tag), props || {});
    (kids || []).forEach(function (k) { if (k != null) n.append(k); });
    return n;
  }
  function say(kind, text) { $('ambMsg').replaceChildren(text ? h('div', { className: 'rwa-msg ' + kind, textContent: text }) : ''); }
  async function get(q) { var r = await q; if (r.error) throw r.error; return r.data; }
  async function run(q, done) {
    try { await get(q); await draw(); say('ok', done); }
    catch (e) { say('err', String(e.message || e).replace(/_/g, ' ')); }
  }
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
  function field(label, el) { return h('label', {}, [label, el]); }
  function select(items, first) {
    return h('select', {}, [h('option', { value: '', textContent: first })].concat(items.map(function (i) { return h('option', { value: i.id, textContent: i.name }); })));
  }
  function btn(text, fn) { return h('button', { type: 'button', className: 'rw-btn', textContent: text, onclick: fn }); }
  function card(title, kids) { return h('section', { className: 'rw-card' }, [h('h2', { textContent: title })].concat(kids)); }
  function form(kids, label, submit) {
    return h('form', { className: 'rwa-form', onsubmit: function (e) { e.preventDefault(); submit(); } }, kids.concat(h('button', { className: 'rw-btn rw-btn--gold', textContent: label })));
  }

  function institutions(inst, units) {
    var name = h('input', { required: true, minLength: 3 }), state = h('input'),
      type = select([{ id: 'university', name: 'University' }, { id: 'polytechnic', name: 'Polytechnic' }, { id: 'college_of_education', name: 'College of education' }, { id: 'other', name: 'Other' }], 'Choose type');
    type.required = true;
    var where = select(inst, 'Choose institution'), parent = select([], 'None: this is a faculty or school'), unit = h('input', { required: true, minLength: 2 });
    where.required = true;
    where.onchange = function () {
      parent.replaceWith(parent = select(units.filter(function (u) { return u.institution_id === where.value && u.kind === 'faculty'; }), 'None: this is a faculty or school'));
    };
    return [
      card('Add an institution', [form([field('Name', name), field('Type', type), field('State', state)], 'Add institution', function () {
        run(sb.rpc('amb_admin_save_institution', { p_id: null, p_name: name.value, p_type: type.value, p_state: state.value || null }), 'Institution added');
      })]),
      card('Add a faculty or department', [form([field('Institution', searchable(where)), field('Faculty (for a department)', parent), field('Name', unit)], 'Add', function () {
        run(sb.rpc('amb_admin_save_unit', { p_id: null, p_institution: where.value, p_parent: parent.value || null, p_name: unit.value }), 'Added');
      })]),
      card('Structure', inst.length ? structure(inst, units) : [h('p', { textContent: 'No institutions yet. Add the first one above.' })])
    ];
  }

  // A to Z list, searchable by institution, state, faculty or department.
  function structure(inst, units) {
    var az = function (x, y) { return x.name.localeCompare(y.name); }, kids = {}, mine = {};
    units.forEach(function (u) {
      (mine[u.institution_id] = mine[u.institution_id] || []).push(u);
      if (u.parent_id) (kids[u.parent_id] = kids[u.parent_id] || []).push(u);
    });
    var sorted = inst.slice().sort(az), list = h('div'), count = h('p'),
      q = h('input', { type: 'search', placeholder: 'Institution, state, faculty or department' });
    q.setAttribute('aria-label', 'Search institutions');
    function show() {
      var t = q.value.trim().toLowerCase(), has = function (v) { return String(v || '').toLowerCase().indexOf(t) >= 0; };
      var hits = sorted.filter(function (i) { return has(i.name) || has(i.state) || (mine[i.id] || []).some(function (u) { return has(u.name); }); });
      count.textContent = hits.length + ' institutions' + (hits.length > 100 ? ', showing the first 100. Search to narrow the list.' : '');
      list.replaceChildren.apply(list, hits.slice(0, 100).map(function (i) {
        var whole = !t || has(i.name) || has(i.state);
        var d = h('details', {}, [h('summary', { textContent: i.name + (i.state ? ' (' + i.state + ')' : '') })]);
        d.ontoggle = function () {
          if (!d.open || d.children.length > 1) return;
          var facs = (mine[i.id] || []).filter(function (u) { return !u.parent_id; }).sort(az);
          if (!facs.length) d.append(h('p', { textContent: 'No faculties yet.' }));
          facs.forEach(function (f) {
            var deps = (kids[f.id] || []).slice().sort(az);
            if (!whole && !has(f.name)) { deps = deps.filter(function (u) { return has(u.name); }); if (!deps.length) return; }
            d.append(h('p', { textContent: f.name + ': ' + (deps.map(function (u) { return u.name; }).join(', ') || 'no departments yet') }));
          });
        };
        if (!whole) d.open = true;
        return d;
      }));
    }
    q.oninput = show;
    show();
    return [q, count, list];
  }

  function actions(a) {
    function set(status, done, end) {
      var reason = window.prompt('Reason (at least 10 characters, saved in the audit log)');
      if (reason) run(sb.rpc('amb_admin_set_status', { p_id: a.id, p_status: status, p_reason: reason, p_new_end: end || null }), done);
    }
    var out = [];
    if (a.status === 'onboarding' || a.status === 'suspended') out.push(btn('Activate', function () { set('active', 'Activated'); }));
    if (a.status === 'active') out.push(btn('Suspend', function () { set('suspended', 'Suspended'); }),
      btn('Renew', function () { var d = window.prompt('New end date (YYYY-MM-DD)', a.ends_on); if (d) set('active', 'Renewed', d); }));
    if (a.status !== 'ended') out.push(btn('End', function () { set('ended', 'Appointment ended'); }));
    return out;
  }

  function appointments(inst, units, list, names) {
    var picked = null, q = h('input', { placeholder: 'Name, email or username' }), found = h('div'),
      pos = select([{ id: 'campus', name: 'Campus' }, { id: 'faculty', name: 'Faculty' }, { id: 'department', name: 'Departmental' }], 'Choose position'),
      where = select(inst, 'Choose institution'), unit = select([], 'Not needed for Campus'),
      from = h('input', { type: 'date', required: true }), to = h('input', { type: 'date', required: true });
    pos.required = where.required = true;
    function units_() {
      var opts = units.filter(function (u) { return u.institution_id === where.value && u.kind === pos.value; });
      unit.replaceWith(unit = select(opts, pos.value === 'campus' ? 'Not needed for Campus' : 'Choose unit'));
      unit.required = pos.value !== 'campus';
    }
    pos.onchange = where.onchange = units_;
    var search = btn('Find person', async function () {
      try {
        var rows = await get(sb.rpc('admin_search_users', { p_q: q.value, p_limit: 8 }));
        picked = null;
        found.replaceChildren.apply(found, rows.length ? rows.map(function (u) {
          return btn(u.full_name + ' (' + u.email + ')', function () { picked = u.id; found.replaceChildren(h('strong', { textContent: 'Selected: ' + u.full_name })); });
        }) : ['No matching account. They need to sign up first.']);
      } catch (e) { say('err', e.message); }
    });
    return [
      card('Appoint an ambassador', [form([field('Person', q), search, found, field('Position', pos), field('Institution', searchable(where)), field('Faculty or department', unit), field('Starts', from), field('Ends', to)], 'Send offer', function () {
        if (!picked) return say('err', 'Find and select a person first');
        run(sb.rpc('amb_admin_appoint', { p_user: picked, p_position: pos.value, p_institution: where.value, p_unit: unit.value || null, p_starts: from.value, p_ends: to.value }), 'Offer sent');
      })]),
      card('Appointments', list.length ? [h('input', { type: 'search', placeholder: 'Search name, ID, position, institution or unit', oninput: function (e) { var q = e.target.value.toLowerCase(); e.target.parentNode.querySelectorAll(':scope > div').forEach(function (d) { d.hidden = d.textContent.toLowerCase().indexOf(q) < 0; }); } })].concat(list.map(function (a) {
        var u = units.find(function (x) { return x.id === a.unit_id; }), i = inst.find(function (x) { return x.id === a.institution_id; });
        return h('div', { className: 'rw-card' }, [
          h('strong', { textContent: a.code + '  ' + (names[a.user_id] || 'Unknown') }),
          h('p', { textContent: [a.position, u && u.name, i && i.name].filter(Boolean).join(', ') + '. ' + a.status + ', ' + a.starts_on + ' to ' + a.ends_on })
        ].concat(actions(a), btn('Add note', function () { var n = window.prompt('Private admin note'); if (n) run(sb.rpc('amb_admin_note', { p_appointment: a.id, p_note: n }), 'Note saved'); })));
      })) : [h('p', { textContent: 'No appointments yet. Add an institution, then appoint someone.' })])
    ];
  }

  var isSuper = false, month = (function () { var d = new Date(); d.setDate(0); return d.toISOString().slice(0, 7); })();
  var PARTS = [['acquisition', 'Acquisition and activation'], ['retention', 'Retention and quality'], ['engagement', 'Engagement and campaigns'],
    ['reporting', 'Reporting and reliability'], ['feedback', 'Feedback and insights'], ['conduct', 'Conduct and collaboration']];

  async function scoreForm(a, holder, old) {
    var period = month + '-01', s;
    try { s = await get(sb.rpc('amb_referral_stats', { p_appointment: a.id, p_period: period })); }
    catch (e) { return say('err', e.message); }
    var auto = { acquisition: s.acquisition_score, retention: s.retention_score }, inputs = {}, note = h('textarea', { rows: 2, value: (old && old.note) || '' });
    var fields = PARTS.map(function (c) {
      var v = old ? old.components[c[0]] : auto[c[0]];
      inputs[c[0]] = h('input', { type: 'number', min: 0, max: 100, required: true, value: v == null ? '' : v });
      return field(c[1] + ' (0 to 100)', inputs[c[0]]);
    });
    holder.replaceChildren(
      h('p', { textContent: s.registrations + ' sign-ups, ' + s.activated + ' activated (target ' + s.target + '), ' + s.retained + ' of ' + s.previous_activated + ' retained.' + (s.final ? '' : ' Activation is still provisional for late sign-ups.') }),
      form(fields.concat(field('Note (required if you change a suggested figure)', note)), 'Save score', function () {
        var parts = {}; PARTS.forEach(function (c) { parts[c[0]] = Number(inputs[c[0]].value); });
        var changed = Object.keys(auto).some(function (k) { return auto[k] != null && parts[k] !== Number(auto[k]); });
        if (changed && note.value.trim().length < 10) return say('err', 'Add a note of at least 10 characters explaining the change');
        run(sb.rpc('amb_admin_score', { p_appointment: a.id, p_period: period, p_components: parts, p_note: note.value.trim() || null }), 'Score saved. A super admin can now approve it.');
      }));
  }

  function rewards(list, names, done) {
    var pick = h('input', { type: 'month', value: month, onchange: function () { month = pick.value; draw().catch(function (e) { say('err', e.message); }); } });
    var rows = list.filter(function (a) { return a.status === 'active'; }).map(function (a) {
      var r = done.find(function (x) { return x.appointment_id === a.id; }), holder = h('div');
      var out = [h('strong', { textContent: a.code + '  ' + (names[a.user_id] || 'Unknown') })];
      if (r) out.push(h('p', { textContent: 'Score ' + r.score + ', ' + r.percent + '% band, ' + r.amount + ' AP. ' + r.status + (r.decision_reason ? ': ' + r.decision_reason : '') }),
        h('p', { textContent: PARTS.map(function (c) { return c[1] + ' ' + r.components[c[0]]; }).join(', ') }));
      if (!r || r.status === 'pending' || r.status === 'rejected') out.push(btn(r ? 'Change score' : 'Score', function () { scoreForm(a, holder, r); }));
      if (isSuper && r && r.status === 'pending') out.push(
        btn('Approve ' + r.amount + ' AP', function () {
          if (window.confirm('Credit ' + r.amount + ' Ace Points to ' + names[a.user_id] + '?')) run(sb.rpc('amb_admin_decide', { p_reward: r.id, p_approve: true }), 'Approved');
        }),
        btn('Reject', function () { var why = window.prompt('Reason (at least 10 characters, shown to the ambassador)'); if (why) run(sb.rpc('amb_admin_decide', { p_reward: r.id, p_approve: false, p_reason: why }), 'Rejected'); }));
      if (isSuper && r && r.status === 'approved' && r.tx_id) out.push(btn('Reverse', function () {
        var why = window.prompt('Reason for reversal (at least 10 characters)'); if (why) run(sb.rpc('admin_reverse_transaction', { p_tx: r.tx_id, p_reason: why }), 'Reversed');
      }));
      return h('div', { className: 'rw-card' }, out.concat(holder));
    });
    var csv = btn('Download CSV', function () {
      var cell = function (v) { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
      var text = [['Month', 'Name', 'Score', 'AP', 'Status']].concat(done.map(function (r) { return [month, names[r.user_id], r.score, r.amount, r.status]; }))
        .map(function (x) { return x.map(cell).join(','); }).join('\n');
      h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: 'ambassador-rewards-' + month + '.csv' }).click();
    });
    return [card('Monthly rewards', [field('Month', pick), csv].concat(rows.length ? rows : h('p', { textContent: 'No active ambassadors yet.' })))];
  }

  async function extra(inst, units, list, names) {
    var by = {}; list.forEach(function (a) { by[a.id] = a.code + ' ' + (names[a.user_id] || ''); });
    var p = function (t) { return h('p', { textContent: t }); };
    var note = function (msg, fn) { var n = window.prompt(msg); if (n !== null) fn(n || null); };
    if (tab === 'overview') {
      var n = function (s) { return list.filter(function (a) { return a.status === s; }).length; };
      var apps = await get(sb.from('campus_ambassador_applications').select('status'));
      var paid = await get(sb.from('amb_rewards').select('amount,status'));
      var sum = { registrations: 0, verified: 0, activated: 0, retained: 0 };
      for (var x of list.filter(function (a) { return a.status === 'active'; })) {
        var st = await get(sb.rpc('amb_referral_stats', { p_appointment: x.id, p_period: new Date().toISOString().slice(0, 10) }));
        for (var k in sum) sum[k] += st[k] || 0;
      }
      var open = list.filter(function (a) { return a.status !== 'ended'; });
      var cover = function (kind) { return units.filter(function (u) { return u.kind === kind && open.some(function (a) { return a.unit_id === u.id; }); }).length; };
      return [card('National overview', [p('This month: ' + sum.registrations + ' referrals, ' + sum.verified + ' verified, ' + sum.activated + ' activated. Retained from last month: ' + sum.retained),
        p('Covered: ' + inst.filter(function (i) { return open.some(function (a) { return a.institution_id === i.id; }); }).length + ' institutions, ' + cover('faculty') + ' faculties, ' + cover('department') + ' departments'),p('Ambassadors: ' + list.length + ' (' + n('active') + ' active, ' + n('suspended') + ' suspended)'),
        p('Pending applications: ' + apps.filter(function (a) { return a.status === 'new'; }).length), p('Institutions: ' + inst.length + ', faculties and departments: ' + units.length),
        p('Ace Points awarded: ' + paid.filter(function (r) { return r.status === 'approved'; }).reduce(function (t, r) { return t + r.amount; }, 0)),
        p('Rewards awaiting approval: ' + paid.filter(function (r) { return r.status === 'pending'; }).length),
        Amb.chart('Appointments by month', Object.entries(list.reduce(function (m, a) { var k = a.created_at.slice(0, 7); m[k] = (m[k] || 0) + 1; return m; }, {})).sort())]
        .concat(inst.map(function (i) { return p(i.name + ': ' + list.filter(function (a) { return a.institution_id === i.id && a.status === 'active'; }).length + ' active'); }))),
        card('Vacant positions (first 200)', inst.map(function (i) { return { i: i.id, u: null, n: i.name + ' (Campus)' }; }).concat(units.map(function (u) { return { i: u.institution_id, u: u.id, n: u.name + ' (' + u.kind + ')' }; }))
          .filter(function (s) { return !list.some(function (a) { return a.status !== 'ended' && a.institution_id === s.i && a.unit_id === s.u; }); }).slice(0, 200).map(function (s) { return p(s.n); }))];
    }
    if (tab === 'applications') {
      var rows = await get(sb.from('campus_ambassador_applications').select('*').order('created_at', { ascending: false }).limit(200));
      return [card('Applications', rows.map(function (r) {
        var set = function (status) { note('Interview or review notes', function (t) { run(sb.from('campus_ambassador_applications').update({ status: status, interview_notes: t || r.interview_notes, reviewed_at: new Date().toISOString() }).eq('id', r.id), 'Updated'); }); };
        return h('details', {}, [h('summary', { textContent: r.full_name + ', ' + (r.position || 'position not given') + ', ' + r.institution + ', ' + r.status }),
          p(r.email + ', ' + r.phone), p(r.motivation), p(r.previous_experience || ''), p(r.interview_notes || ''),
          btn('Interview', function () { set('interview'); }), btn('Approve', function () { set('approved'); }), btn('Reject', function () { set('rejected'); })]);
      }).concat(p('To appoint an approved applicant, use the Appointments tab.')))];
    }
    if (tab === 'campaigns') {
      var cs = await get(sb.from('amb_campaigns').select('*').order('created_at', { ascending: false }));
      var subs = await get(sb.from('amb_submissions').select('*').order('submitted_at', { ascending: false }).limit(200));
      var title = h('input', { required: true, minLength: 3 }), details = h('textarea', { required: true }), url = h('input', { type: 'url' }), file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }),
        s = h('input', { type: 'date', required: true }), e = h('input', { type: 'date', required: true }),
        instName = new Map(inst.map(function (i) { return [i.id, i.name]; })),
        target = select(inst.concat(units.map(function (u) { return { id: u.id, name: u.kind + ': ' + u.name + ', ' + instName.get(u.institution_id) }; })), 'Nationwide');
      var save = function (c) { run(sb.rpc('amb_admin_save_campaign', { p: c }), 'Campaign saved'); };
      return [card('New campaign', [form([field('Title', title), field('Description and objectives', details), field('Materials link (https)', url), field('Or upload an image (5 MB)', file), field('Starts', s), field('Ends', e), field('Audience', searchable(target))], 'Publish campaign', async function () {
        var material = url.value || null; try { if (file.files[0]) material = await Amb.upload(sb, 'materials', file.files[0]); } catch (e) { return say('err', 'Upload failed'); }
        var isInst = inst.some(function (i) { return i.id === target.value; });
        save({ title: title.value, details: details.value, materials_url: material, starts_on: s.value, ends_on: e.value, status: 'active',
          institution_ids: isInst ? [target.value] : [], unit_ids: !isInst && target.value ? [target.value] : [] });
      })]),
      card('Campaigns', cs.map(function (c) {
        return h('div', {}, [p(c.title + ' (' + c.status + ', ends ' + c.ends_on + ')'), btn('Edit', function () { var d = window.prompt('Description', c.details); if (!d) return; var end = window.prompt('End date (YYYY-MM-DD)', c.ends_on); if (end) save(Object.assign({}, c, { details: d, ends_on: end })); }), c.status === 'active' ? btn('Close', function () { save(Object.assign({}, c, { status: 'closed' })); }) : null]);
      })),
      card('Submissions', subs.map(function (x) {
        var review = function (ok) { note('Note to ambassador', function (t) { run(sb.rpc('amb_admin_review_submission', { p_id: x.id, p_approve: ok, p_note: t }), 'Reviewed'); }); };
        return h('div', {}, [p(by[x.appointment_id] + ': ' + x.summary + ' (' + x.status + ')'), x.evidence_url ? Amb.link(sb, x.evidence_url, 'Evidence') : null,
          x.status === 'submitted' ? btn('Approve', function () { review(true); }) : null, x.status === 'submitted' ? btn('Reject', function () { review(false); }) : null]);
      }))];
    }
    if (tab === 'performance') {
      var month_ = await get(sb.from('amb_rewards').select('*').eq('period', month + '-01').eq('status', 'approved').order('score', { ascending: false }));
      var reports = await get(sb.from('amb_reports').select('appointment_id,status').eq('period', month + '-01'));
      var active = list.filter(function (a) { return a.status === 'active'; });
      var bar = function (text, v) { return h('div', {}, [p(text + ': ' + v), h('meter', { min: 0, max: 100, value: v })]); };
      var avg = function (key, items) { return items.map(function (i) {
        var ids = list.filter(function (a) { return a[key] === i.id; }).map(function (a) { return a.id; });
        var s = month_.filter(function (r) { return ids.indexOf(r.appointment_id) >= 0; });
        return s.length ? bar(i.name, Math.round(s.reduce(function (t, r) { return t + Number(r.score); }, 0) / s.length)) : null; }); };
      var pick = h('input', { type: 'month', value: month, onchange: function () { month = pick.value; draw(); } });
      var missing = active.filter(function (a) { return !reports.some(function (r) { return r.appointment_id === a.id && r.status !== 'draft'; }); });
      var total = function (label, match) { return [label, month_.filter(function (r) { var a = list.find(function (x) { return x.id === r.appointment_id; }); return a && match(a); }).reduce(function (t, r) { return t + r.amount; }, 0)]; };
      return [card('AP awarded this month', [Amb.chart('By position', ['campus', 'faculty', 'department'].map(function (k) { return total(k, function (a) { return a.position === k; }); })),
          Amb.chart('By institution', inst.map(function (i) { return total(i.name, function (a) { return a.institution_id === i.id; }); })),
          btn('Export performance CSV', function () { Amb.csv('performance-' + month + '.csv', [['Ambassador', 'Score', 'AP']].concat(month_.map(function (r) { return [by[r.appointment_id], r.score, r.amount]; }))); }),
          btn('Remind those without a report', function () { run(sb.rpc('amb_admin_remind_reports', { p_period: month + '-01' }), 'Reminders sent'); })]),
        card('Leaderboard (approved scores)', [field('Month', pick)].concat(month_.map(function (r, i) { return bar((i + 1) + '. ' + by[r.appointment_id], Number(r.score)); }))),
        card('Campus comparison', avg('institution_id', inst)), card('Faculty comparison', avg('unit_id', units.filter(function (u) { return u.kind === 'faculty'; }))),
        card('No report submitted', missing.length ? missing.map(function (a) { return p(by[a.id]); }) : [p('Everyone active has reported.')])];
    }
    if (tab === 'audit') {
      var log = await get(sb.from('reward_audit_logs').select('*').like('action', 'amb%').order('created_at', { ascending: false }).limit(200));
      return [card('Audit log and admin notes', log.map(function (l) { return p(l.created_at.slice(0, 16).replace('T', ' ') + ', ' + l.action.replace(/_/g, ' ') + ', ' + (names[l.target_user] || l.entity) + (l.reason ? ': ' + l.reason : '')); }))];
    }
    if (tab === 'settings') {
      var cfg = (await get(sb.from('reward_settings').select('value').eq('key', 'ambassador_programme').single())).value, el = {};
      var groups = [['weights', 'Score weight %'], ['max', 'Monthly maximum AP'], ['targets', 'Activation target']], fields = [];
      groups.forEach(function (g) { el[g[0]] = {}; Object.keys(cfg[g[0]]).forEach(function (k) { el[g[0]][k] = h('input', { type: 'number', min: 0, required: true, value: cfg[g[0]][k] }); fields.push(field(g[1] + ': ' + k, el[g[0]][k])); }); });
      var t = h('input', { required: true }), body = h('textarea', { required: true });
      return [card('Scoring settings (super admin)', [form(fields, 'Save settings', function () {
        var out = {}; groups.forEach(function (g) { out[g[0]] = {}; for (var k in el[g[0]]) out[g[0]][k] = Number(el[g[0]][k].value); });
        run(sb.rpc('amb_admin_save_settings', { p: out }), 'Settings saved');
      })]), card('Announcement to all active ambassadors', [form([field('Title', t), field('Message (announcements, deadlines, policy updates)', body)], 'Send', function () {
        run(sb.rpc('amb_admin_announce', { p_title: t.value, p_body: body.value }), 'Sent'); })])];
    }
    var reps = await get(sb.from('amb_reports').select('*').neq('status', 'draft').order('period', { ascending: false }).limit(300));
    return [card('Reports', reps.map(function (r) {
      var review = function (status) { note('Note (required to reject or return)', function (t) { run(sb.rpc('amb_review_report', { p_id: r.id, p_status: status, p_note: t }), 'Reviewed'); }); };
      var open = r.status === 'submitted' || r.status === 'under_review';
      return h('details', {}, [h('summary', { textContent: r.period.slice(0, 7) + ', ' + by[r.appointment_id] + ', ' + r.status })]
        .concat(Object.keys(r.content).map(function (k) { return p(k + ': ' + r.content[k]); }),
          open ? [btn('Approve', function () { review('approved'); }), btn('Return', function () { review('revision_required'); }), btn('Reject', function () { review('rejected'); })] : []));
    }))];
  }

  async function draw() {
    say();
    var both = await Promise.all([getAll('institutions'), getAll('institution_units')]), inst = both[0], units = both[1];
    if (tab === 'institutions') return $('ambBody').replaceChildren.apply($('ambBody'), institutions(inst, units));
    var list = await get(sb.from('amb_appointments').select('*').order('created_at', { ascending: false }).limit(200)), names = {};
    if (list.length) (await get(sb.from('profiles').select('id,full_name').in('id', list.map(function (a) { return a.user_id; })))).forEach(function (p) { names[p.id] = p.full_name; });
    var view = /overview|applications|campaigns|reports|performance|settings|audit/.test(tab) ? await extra(inst, units, list, names) : tab === 'rewards' ? rewards(list, names, await get(sb.from('amb_rewards').select('*').eq('period', month + '-01'))) : appointments(inst, units, list, names);
    $('ambBody').replaceChildren.apply($('ambBody'), view);
  }

  document.addEventListener('DOMContentLoaded', async function () {
    try {
      if (!(await requireAuth())) return;
      await window.supabaseReady; sb = window.supabase;
      var uid = (await sb.auth.getUser()).data.user.id, me = await get(sb.from('profiles').select('role').eq('id', uid).single());
      if (me.role !== 'admin' && me.role !== 'super_admin') { $('ambGate').textContent = 'This page is only for Ace Varsity admins.'; return; }
      isSuper = me.role === 'super_admin';
      $('ambGate').hidden = true; $('ambApp').hidden = false;
      document.querySelectorAll('[data-t]').forEach(function (b) {
        b.onclick = function () {
          tab = b.dataset.t;
          document.querySelectorAll('[data-t]').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
          draw().catch(function (e) { say('err', e.message); });
        };
      });
      await draw();
    } catch (e) { $('ambGate').hidden = false; $('ambGate').textContent = 'We could not load this page. Please refresh and try again.'; }
  });
})();
