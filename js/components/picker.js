/* Searchable dropdown with "Add" for institutions, faculties and departments. */
(function () {
  'use strict';
  var TYPES = [['university', 'university'], ['polytechnic', 'polytechnic'], ['college_of_education', 'college of education'], ['other', 'other']]
    .map(function (t) { return { value: t[0], label: 'as ' + t[1] }; });
  var norm = function (s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); };
  var style = document.createElement('style');
  style.textContent = '.avp{position:relative;display:block;width:100%}.avp>input{width:100%;box-sizing:border-box}' +
    '.avp-list{position:absolute;z-index:60;left:0;right:0;top:100%;min-width:220px;max-height:260px;overflow:auto;background:var(--bg-white,#fff);color:var(--slate,#1e293b);border:1px solid var(--border-light,#d1d5db);border-radius:8px;box-shadow:0 6px 18px rgba(0,0,0,.15)}' +
    '.avp-list button{display:block;width:100%;text-align:left;padding:.55rem .7rem;border:0;background:none;color:inherit;font:400 .9rem Inter,sans-serif;cursor:pointer}' +
    '.avp-list button:hover,.avp-list button:focus{background:rgba(128,128,128,.15)}.avp-list .avp-add{font-weight:600}.avp-list small{display:block;padding:.55rem .7rem}';
  document.head.appendChild(style);

  function el(tag, props) { return Object.assign(document.createElement(tag), props); }
  async function rpc(name, args) { await window.supabaseReady; var r = await window.supabase.rpc(name, args); if (r.error) throw r.error; return r.data; }
  async function loadAll(table, column, value) {
    await window.supabaseReady;
    var out = [], r;
    do {
      var q = window.supabase.from(table).select('*');
      if (column) q = q.eq(column, value);
      r = await q.order('name').order('id').range(out.length, out.length + 999);
      if (r.error) throw r.error;
      out = out.concat(r.data);
    } while (r.data.length);
    return out;
  }

  // cfg: list() -> [{value,text}], pick(item), typed(text), add(name, choice) -> item, choices(), blocked() -> message
  function attach(input, cfg) {
    var box = el('span', { className: 'avp' }), list = el('div', { className: 'avp-list', hidden: true }), seq = 0;
    input.parentNode.insertBefore(box, input);
    box.append(input, list);
    input.setAttribute('autocomplete', 'off');
    function close() { seq++; list.hidden = true; }
    function button(text, fn, cls) { return el('button', { type: 'button', textContent: text, className: cls || '', onclick: fn }); }
    function choose(item) { input.value = item.text; cfg.pick(item); close(); }
    async function show() {
      var mine = ++seq, items;
      try { items = await cfg.list(); } catch (e) { items = []; }
      if (mine !== seq) return;
      var name = input.value.trim().replace(/\s+/g, ' '), term = norm(name);
      var hits = items.filter(function (i) { return norm(i.text).indexOf(term) >= 0; });
      list.replaceChildren.apply(list, hits.slice(0, 100).map(function (i) { return button(i.text, function () { choose(i); }); }));
      if (cfg.add && name.length >= 3 && !items.some(function (i) { return norm(i.text) === term; })) {
        var why = cfg.blocked && cfg.blocked();
        if (why) list.append(el('small', { textContent: why }));
        else (cfg.choices ? cfg.choices() : [{ label: '', value: null }]).forEach(function (c) {
          list.append(button('+ Add "' + name + '" ' + c.label, async function () {
            list.replaceChildren(el('small', { textContent: 'Adding…' }));
            try { choose(await cfg.add(name, c.value)); }
            catch (e) { list.replaceChildren(el('small', { textContent: /limit/.test(e.message) ? 'Daily limit reached. Try again tomorrow.' : 'Could not add. Please try again.' })); }
          }, 'avp-add'));
        });
      }
      list.hidden = !list.childElementCount;
    }
    // Show everything on focus, even when a value is already chosen.
    input.addEventListener('focus', function () { input.select(); show(); });
    input.addEventListener('input', function () { if (cfg.typed) cfg.typed(input.value); show(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); if (e.key === 'Escape') close(); });
    list.addEventListener('mousedown', function (e) { e.preventDefault(); });
    box.addEventListener('focusout', function (e) { if (!box.contains(e.relatedTarget)) close(); });
    return box;
  }

  // Enhances a <select>; the select keeps the value, so existing code still works.
  function select(sel, cfg) {
    var input = el('input', { type: 'text', className: sel.className });
    var options = function () { return Array.from(sel.options); };
    sel.dataset.need = sel.required ? '1' : '';
    sel.required = false;
    sel.hidden = true;
    function sync(keepText) {
      var o = options()[sel.selectedIndex];
      input.placeholder = (options()[0] || {}).text || 'Type to search';
      if (!keepText) input.value = o && o.value ? o.text : '';
      input.setCustomValidity(sel.dataset.need && !sel.value ? 'Choose an option from the list or add it' : '');
    }
    function set(value, keepText) {
      if (sel.value !== value) { sel.value = value; sel.dispatchEvent(new Event('change')); }
      sync(keepText);
    }
    sel.parentNode ? sel.parentNode.insertBefore(input, sel) : el('span', {}).append(input);
    var box = attach(input, Object.assign({}, cfg, {
      list: function () { return options().filter(function (o) { return o.value; }).map(function (o) { return { value: o.value, text: o.text }; }); },
      typed: function (text) {
        var hit = options().find(function (o) { return o.value && norm(o.text) === norm(text); });
        set(hit ? hit.value : '', true);
      },
      pick: function (item) {
        if (!options().some(function (o) { return o.value === String(item.value); })) sel.append(el('option', { value: item.value, textContent: item.text }));
        set(String(item.value));
      }
    }));
    var wrap = el('span', {});
    if (sel.parentNode) { sel.parentNode.insertBefore(wrap, sel); }
    wrap.append(box, sel);
    wrap.sync = function () { sync(); };
    sync();
    return wrap;
  }

  // Add settings for an institution list held in `inst`.
  function institutionAdder(inst) {
    return {
      choices: function () { return TYPES; },
      add: async function (name, type) {
        var row = await rpc('add_institution', { p_name: name, p_type: type });
        if (!inst.some(function (i) { return i.id === row.id; })) inst.push(row);
        return { value: row.id, text: row.name };
      }
    };
  }
  // Add settings for faculties or departments of the chosen institution.
  function unitAdder(units, institution, kind) {
    var faculties = function () { return units.filter(function (u) { return u.institution_id === institution() && u.kind === 'faculty'; }); };
    return {
      blocked: function () {
        if (!institution()) return 'Choose an institution first.';
        if (kind() === 'department' && !faculties().length) return 'Add its faculty first.';
        return kind() === 'faculty' || kind() === 'department' ? '' : 'Choose a position first.';
      },
      choices: function () {
        return kind() === 'department' ? faculties().map(function (f) { return { label: 'under ' + f.name, value: f.id }; }) : [{ label: 'as a faculty', value: null }];
      },
      add: async function (name, parent) {
        var row = await rpc('add_unit', { p_institution: institution(), p_parent: parent, p_name: name });
        if (!units.some(function (u) { return u.id === row.id; })) units.push(row);
        return { value: row.id, text: row.name };
      }
    };
  }

  window.AVPicker = { attach: attach, select: select, institutionAdder: institutionAdder, unitAdder: unitAdder, loadAll: loadAll, rpc: rpc, norm: norm, types: TYPES };
})();
