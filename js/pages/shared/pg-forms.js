/* Ace Varsity - helpers for the Contribute and Report forms. */
(function () {
  'use strict';

  function size(bytes) {
    return bytes < 1048576 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
  }
  function text(node, value) { node.textContent = value; }

  /* Click / keyboard / drag-and-drop file picker with validation.
     o: { input, zone, list, error, maxBytes, test(file) -> string|null (error message) } */
  function dropzone(o) {
    function clear() {
      o.input.value = '';
      o.list.innerHTML = '';
      text(o.error, '');
    }
    function show(file) {
      o.list.innerHTML = '';
      var row = document.createElement('div'); row.className = 'pgf-file';
      var ic = document.createElement('i'); ic.className = 'fas fa-circle-check'; ic.setAttribute('aria-hidden', 'true');
      var name = document.createElement('span'); text(name, file.name + ' (' + size(file.size) + ')');
      var rm = document.createElement('button'); rm.type = 'button'; rm.setAttribute('aria-label', 'Remove file');
      rm.innerHTML = '<i class="fas fa-xmark" aria-hidden="true"></i>';
      rm.addEventListener('click', clear);
      row.appendChild(ic); row.appendChild(name); row.appendChild(rm);
      o.list.appendChild(row);
    }
    function accept(file) {
      text(o.error, '');
      if (!file) { clear(); return; }
      var problem = file.size > o.maxBytes ? 'That file is larger than ' + size(o.maxBytes) + '.' : (o.test ? o.test(file) : null);
      if (problem) { o.input.value = ''; o.list.innerHTML = ''; text(o.error, problem); return; }
      show(file);
    }
    o.input.addEventListener('change', function () { accept(o.input.files[0]); });
    ['dragenter', 'dragover'].forEach(function (ev) {
      o.zone.addEventListener(ev, function (e) { e.preventDefault(); o.zone.classList.add('is-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      o.zone.addEventListener(ev, function () { o.zone.classList.remove('is-over'); });
    });
    o.zone.addEventListener('drop', function (e) {
      e.preventDefault();
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      try { var dt = new DataTransfer(); dt.items.add(f); o.input.files = dt.files; } catch (x) { return; }
      accept(f);
    });
    return { clear: clear };
  }

  /* Fill name / email for signed-in users, never overwriting what was typed. */
  async function prefill(nameInput, emailInput) {
    try {
      await window.supabaseReady;
      var s = await window.supabase.auth.getSession();
      var user = s && s.data && s.data.session && s.data.session.user;
      if (!user) return;
      if (emailInput && !emailInput.value && user.email) emailInput.value = user.email;
      if (nameInput && !nameInput.value && typeof window.getUserProfile === 'function') {
        var p = await window.getUserProfile(user.id);
        var n = p && p.success && p.profile && p.profile.full_name;
        if (n && !nameInput.value) nameInput.value = n;
      }
    } catch (e) { /* prefill is a convenience only */ }
  }

  /* Swap the form for a confirmation panel. */
  function showDone(form, panel, message) {
    var m = panel.querySelector('[data-done-msg]'); if (m) text(m, message);
    form.hidden = true; panel.hidden = false;
    panel.setAttribute('tabindex', '-1'); panel.focus({ preventScroll: true });
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function showForm(form, panel) {
    panel.hidden = true; form.hidden = false;
    var first = form.querySelector('input, select, textarea'); if (first) first.focus({ preventScroll: true });
  }

  /* Load the shared navbar and footer fragments (same pattern as every other page). */
  function loadChrome() {
    fetch('../../components/navbar.html').then(function (r) { return r.text(); }).then(function (html) {
      document.getElementById('nav-bar').innerHTML = html;
      var s = document.createElement('script'); s.src = '../../js/components/navbar.js'; document.body.appendChild(s);
    });
    fetch('../../components/footer.html').then(function (r) { return r.text(); }).then(function (html) {
      document.getElementById('footer').innerHTML = html;
      var s = document.createElement('script'); s.src = '../../js/components/footer.js'; document.body.appendChild(s);
    });
  }

  window.PgForms = { dropzone: dropzone, prefill: prefill, showDone: showDone, showForm: showForm, loadChrome: loadChrome };
})();
