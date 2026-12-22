/* Ambassador page, first version: appointment details and accepting an offer. */
(function () {
  'use strict';
  var box, sb;
  function p(text, tag) { return Object.assign(document.createElement(tag || 'p'), { textContent: text }); }
  async function draw() {
    var uid = (await sb.auth.getUser()).data.user.id;
    var r = await sb.from('amb_appointments').select('*, institutions(name)').eq('user_id', uid).neq('status', 'ended').maybeSingle();
    if (r.error) throw r.error;
    var a = r.data;
    if (!a) return box.replaceChildren(p('You have no current ambassador appointment.'));
    var unit = a.unit_id ? (await sb.from('institution_units').select('name').eq('id', a.unit_id).single()).data : null;
    box.replaceChildren(p(a.code, 'h2'), p({ campus: 'Campus', faculty: 'Faculty', department: 'Departmental' }[a.position] + ' Ambassador'),
      p([unit && unit.name, a.institutions && a.institutions.name].filter(Boolean).join(', ')),
      p('Status: ' + a.status + '. ' + a.starts_on + ' to ' + a.ends_on));
    if (a.status === 'offered') [['Accept offer', true], ['Decline', false]].forEach(function (c) {
      var b = Object.assign(p(c[0], 'button'), { type: 'button', className: 'rw-btn' + (c[1] ? ' rw-btn--gold' : '') });
      b.onclick = async function () {
        if (!c[1] && !window.confirm('Decline this offer?')) return;
        b.disabled = true;
        var res = await sb.rpc('amb_respond_offer', { p_accept: c[1] });
        if (res.error) { b.disabled = false; box.append(p('That did not work. Please refresh and try again.')); } else draw();
      };
      box.append(b);
    });
    if (a.status === 'onboarding') box.append(p('Accepted. An administrator will activate you after onboarding.'));
    if (a.status === 'active') { var l = p('Open my referrals', 'a'); l.href = '/pages/auth/referrals.html'; box.append(l); }
  }
  document.addEventListener('DOMContentLoaded', async function () {
    box = document.getElementById('ambBody');
    try { if (!(await requireAuth())) return; await window.supabaseReady; sb = window.supabase; await draw(); }
    catch (e) { box.textContent = 'We could not load your appointment. Please refresh and try again.'; }
  });
})();
