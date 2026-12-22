/* Ambassador admin. This page only decides what to show; the database refuses every action from non-admins. */
(function () {
  'use strict';
  var sb, tab = 'appointments', $ = function (i) { return document.getElementById(i); };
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
      card('Add a faculty or department', [form([field('Institution', where), field('Faculty (for a department)', parent), field('Name', unit)], 'Add', function () {
        run(sb.rpc('amb_admin_save_unit', { p_id: null, p_institution: where.value, p_parent: parent.value || null, p_name: unit.value }), 'Added');
      })]),
      card('Structure', inst.length ? inst.map(function (i) {
        return h('details', {}, [h('summary', { textContent: i.name })].concat(units.filter(function (u) { return u.institution_id === i.id && !u.parent_id; }).map(function (f) {
          var deps = units.filter(function (u) { return u.parent_id === f.id; }).map(function (u) { return u.name; });
          return h('p', { textContent: f.name + ': ' + (deps.join(', ') || 'no departments yet') });
        })));
      }) : [h('p', { textContent: 'No institutions yet. Add the first one above.' })])
    ];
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
      card('Appoint an ambassador', [form([field('Person', q), search, found, field('Position', pos), field('Institution', where), field('Faculty or department', unit), field('Starts', from), field('Ends', to)], 'Send offer', function () {
        if (!picked) return say('err', 'Find and select a person first');
        run(sb.rpc('amb_admin_appoint', { p_user: picked, p_position: pos.value, p_institution: where.value, p_unit: unit.value || null, p_starts: from.value, p_ends: to.value }), 'Offer sent');
      })]),
      card('Appointments', list.length ? list.map(function (a) {
        var u = units.find(function (x) { return x.id === a.unit_id; }), i = inst.find(function (x) { return x.id === a.institution_id; });
        return h('div', { className: 'rw-card' }, [
          h('strong', { textContent: a.code + '  ' + (names[a.user_id] || 'Unknown') }),
          h('p', { textContent: [a.position, u && u.name, i && i.name].filter(Boolean).join(', ') + '. ' + a.status + ', ' + a.starts_on + ' to ' + a.ends_on })
        ].concat(actions(a)));
      }) : [h('p', { textContent: 'No appointments yet. Add an institution, then appoint someone.' })])
    ];
  }

  async function draw() {
    say();
    var inst = await get(sb.from('institutions').select('*').order('name')), units = await get(sb.from('institution_units').select('*').order('name'));
    if (tab === 'institutions') return $('ambBody').replaceChildren.apply($('ambBody'), institutions(inst, units));
    var list = await get(sb.from('amb_appointments').select('*').order('created_at', { ascending: false }).limit(200)), names = {};
    if (list.length) (await get(sb.from('profiles').select('id,full_name').in('id', list.map(function (a) { return a.user_id; })))).forEach(function (p) { names[p.id] = p.full_name; });
    $('ambBody').replaceChildren.apply($('ambBody'), appointments(inst, units, list, names));
  }

  document.addEventListener('DOMContentLoaded', async function () {
    try {
      if (!(await requireAuth())) return;
      await window.supabaseReady; sb = window.supabase;
      var uid = (await sb.auth.getUser()).data.user.id, me = await get(sb.from('profiles').select('role').eq('id', uid).single());
      if (me.role !== 'admin' && me.role !== 'super_admin') { $('ambGate').textContent = 'This page is only for Ace Varsity admins.'; return; }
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
