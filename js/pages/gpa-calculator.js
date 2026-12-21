/* Ace Varsity — GPA & CGPA calculator (5.0 scale).
 *
 * Saved semesters live in the student's account (Supabase table
 * `gpa_semesters`, see docs/migrations/006_gpa_semesters.sql) so they follow
 * them across devices. Visitors who are not logged in can still calculate and
 * save on this device only; when they log in, that on-device history is
 * imported into their account once and then removed from the browser. */
(function () {
  'use strict';

  var STORAGE_KEY = 'acevarsity_gpa_history';       // legacy / guest, on-device history
  var BACKUP_KEY = 'acevarsity_gpa_history_imported'; // copy kept after importing into the account
  var TABLE = 'gpa_semesters';
  var MAX_SEMESTERS = 100;
  var DRAFT_KEY = 'acevarsity_gpa_draft';
  var CIRC = 2 * Math.PI * 52;

  // ---------- grading ----------
  var G = window.AVGrading, scaleId = '5';
  try { if (localStorage.getItem('acevarsity_scale') === '4') scaleId = '4'; } catch (e) {}
  var POLICY = G.SCALES[scaleId], SCALE = POLICY.grades, CLASSES = POLICY.classes, MAX = POLICY.max;
  function grade(score) { return SCALE.filter(function (x) { return score >= x.min; })[0]; }
  function gradeOf(c) {
    if (c.score !== '' && c.score != null) { var n = Number(c.score); return n >= 0 && n <= 100 ? grade(n) : null; }
    return SCALE.filter(function (x) { return x.letter === c.letter; })[0] || null;
  }
  function classify(v) { var k = G.classify(POLICY, v), i = CLASSES.indexOf(k); return { cls: k, above: i > 0 ? CLASSES[i - 1] : null }; }
  function scaleOf(s) { return (s.courses && s.courses[0] && s.courses[0].scale) || '5'; }

  // ---------- helpers ----------
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function icon(name) { var i = document.createElement('i'); i.className = 'fas ' + name; i.setAttribute('aria-hidden', 'true'); return i; }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : NaN; }
  function f2(n) { return n.toFixed(2); }
  function trim(n) { return String(Math.round(n * 100) / 100); }
  function uid() { return Date.now() + Math.floor(Math.random() * 1000); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function read(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function write(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }
  function toast(msg) {
    var t = $('gcToast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.h); toast.h = setTimeout(function () { t.hidden = true; }, 3000);
  }
  function confirmBox(title, text, okLabel) {
    var d = $('gcDialog');
    if (!d || typeof d.showModal !== 'function') return Promise.resolve(window.confirm(text));
    $('gcDialogTitle').textContent = title; $('gcDialogText').textContent = text; $('gcDialogOk').textContent = okLabel || 'Delete';
    return new Promise(function (resolve) {
      d.addEventListener('close', function once() { d.removeEventListener('close', once); resolve(d.returnValue === 'ok'); });
      d.showModal();
    });
  }

  // ---------- state ----------
  var courses = [], dirty = true, savedOnce = false;
  var cgpaMode = 'history', cgpaBase = null;
  // ---------- storage: account (Supabase) when signed in, this device otherwise ----------
  var cache = [];                 // semesters on screen, oldest first
  var account = { user: null, sb: null };
  var historyLoading = true, historyError = false, lastFetch = 0;
  var semesters = function () { return cache.filter(function (x) { return scaleOf(x) === scaleId; }); };

  function localList() { var s = read(STORAGE_KEY, []); return Array.isArray(s) ? s : []; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function fromRow(r) {
    return { id: r.id, name: r.name, gpa: Number(r.gpa), totalPoints: Number(r.total_points), totalCredits: Number(r.total_credits), date: r.created_at, courses: Array.isArray(r.courses) ? r.courses : [] };
  }
  function toRow(s, extra) {
    var row = {
      user_id: account.user.id, name: String(s.name).trim().slice(0, 60),
      gpa: r2(s.gpa), total_points: r2(s.totalPoints), total_credits: r2(s.totalCredits),
      courses: (s.courses || []).slice(0, 40).map(function (c) { return { title: String(c.title || '').slice(0, 60), credits: num(c.credits), score: num(c.score), letter: c.letter, scale: c.scale }; })
    };
    if (extra) Object.keys(extra).forEach(function (k) { row[k] = extra[k]; });
    return row;
  }
  function importable(s) {
    return s && typeof s.name === 'string' && s.name.trim() && isFinite(s.gpa) && s.gpa >= 0 && s.gpa <= 5 &&
      isFinite(s.totalPoints) && s.totalPoints >= 0 && isFinite(s.totalCredits) && s.totalCredits > 0 && s.totalCredits <= 200 &&
      Math.abs(r2(s.gpa) - r2(s.totalPoints) / r2(s.totalCredits)) < 0.02;
  }
  function errText(e, what) {
    var m = String((e && (e.message || e.code)) || '');
    if (/Semester limit/i.test(m)) return 'You have reached the ' + MAX_SEMESTERS + '-semester limit. Delete an old one first.';
    if (/JWT|expired|42501|401|not authenticated/i.test(m)) return 'Your session has expired. Please log in again.';
    return 'Could not ' + what + '. Check your connection and try again.';
  }

  function initAccount() {
    var get = typeof window.getCurrentUser === 'function' ? Promise.resolve(window.getCurrentUser()) : Promise.resolve(null);
    return get.then(function (r) {
      account.user = r && r.success && r.user ? r.user : null;
      if (!account.user) return;
      var ready = window.supabaseReady && window.supabaseReady.catch ? window.supabaseReady.catch(function () {}) : Promise.resolve();
      return ready.then(function () { account.sb = window.supabase && typeof window.supabase.from === 'function' ? window.supabase : null; });
    }).catch(function () { account.user = null; });
  }
  function inAccount() { return !!(account.user && account.sb); }

  function loadHistory() {
    if (!inAccount()) { cache = localList(); lastFetch = Date.now(); return Promise.resolve(); }
    return account.sb.from(TABLE).select('id, name, gpa, total_points, total_credits, courses, created_at')
      .order('created_at', { ascending: true }).limit(200).then(function (r) {
        if (r.error) throw r.error;
        cache = (r.data || []).map(fromRow); lastFetch = Date.now();
      });
  }
  // One-time move of this device's old history into the account (idempotent via local_id)
  function importLocal() {
    var local = localList().filter(importable).slice(0, MAX_SEMESTERS);
    if (!local.length) { if (localList().length) { try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ } } return Promise.resolve(0); }
    var rows = local.map(function (s) { return toRow(s, { local_id: s.id, created_at: s.date && !isNaN(new Date(s.date)) ? new Date(s.date).toISOString() : new Date().toISOString() }); });
    return account.sb.from(TABLE).upsert(rows, { onConflict: 'user_id,local_id', ignoreDuplicates: true }).select('id').then(function (r) {
      if (r.error) throw r.error;
      try { localStorage.setItem(BACKUP_KEY, localStorage.getItem(STORAGE_KEY)); localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
      return local.length;
    });
  }

  function blank() { return { id: uid(), title: '', credits: '', score: '' }; }
  function persistDraft() { write(DRAFT_KEY, courses); }

  // ---------- ring + result painting ----------
  function paintGauge(arcId, value) {
    var arc = $(arcId);
    arc.style.strokeDasharray = CIRC;
    arc.style.strokeDashoffset = CIRC * (1 - Math.min(Math.max(value, 0), MAX) / MAX);
  }
  function paintBadge(badgeId, nextId, cardId, value, hasData) {
    var badge = $(badgeId), next = $(nextId), card = $(cardId);
    badge.textContent = '';
    if (!hasData) {
      card.setAttribute('data-tone', 'none');
      badge.appendChild(icon('fa-circle-info')); badge.appendChild(el('span', null, nextId === 'gpaNext' ? 'Enter your scores' : 'No data yet'));
      next.textContent = ''; return;
    }
    var c = classify(value);
    card.setAttribute('data-tone', c.cls.key);
    badge.appendChild(icon(c.cls.icon)); badge.appendChild(el('span', null, c.cls.label));
    if (c.above) next.textContent = f2(c.above.min - value) + ' more to reach ' + c.above.label + '.';
    else next.textContent = 'Top of the scale. Outstanding work.';
  }

  // ---------- semester GPA ----------
  function validRows() {
    return courses.filter(function (c) { return num(c.credits) > 0 && gradeOf(c); });
  }
  function computeGPA() {
    var pts = 0, cr = 0, mix = {};
    validRows().forEach(function (c) {
      var g = gradeOf(c), u = num(c.credits);
      pts += g.point * u; cr += u; mix[g.letter] = (mix[g.letter] || 0) + u;
    });
    return cr > 0 ? { gpa: pts / cr, points: pts, credits: cr, count: validRows().length, mix: mix } : null;
  }

  function renderCourses() {
    var box = $('courses-container'); box.textContent = '';
    courses.forEach(function (c, i) {
      var row = el('div', 'crow'); row.dataset.id = c.id;
      row.appendChild(el('span', 'cnum', String(i + 1)));
      row.appendChild(field('Course code / title', 'text', c, 'title', 'cf cf-title', { placeholder: 'e.g. CSC 101', maxlength: 60, autocomplete: 'off' }));
      row.appendChild(field('Credit units', 'number', c, 'credits', 'cf', { placeholder: '3', min: 0, step: 0.5, inputmode: 'decimal' }));
      row.appendChild(field('Score (%)', 'number', c, 'score', 'cf', { placeholder: '0 – 100', min: 0, max: 100, step: 0.01, inputmode: 'decimal' }));
      var g = el('div', 'cgrade'); var sel = el('select', 'gchip g-none'); sel.setAttribute('aria-label', 'Grade for course ' + (i + 1));
      sel.add(new Option('—', '')); SCALE.forEach(function (x) { sel.add(new Option(x.letter, x.letter)); });
      sel.addEventListener('change', function () { c.letter = sel.value; c.score = ''; row.querySelector('[id^="f-score"]').value = ''; dirty = true; persistDraft(); paintRow(row, c); update(); });
      g.appendChild(sel); g.appendChild(el('small', null, ''));
      row.appendChild(g);
      var del = el('button', 'cdel'); del.type = 'button'; del.appendChild(icon('fa-trash-can'));
      del.setAttribute('aria-label', 'Remove course ' + (i + 1));
      del.addEventListener('click', function () { removeCourse(c.id); });
      row.appendChild(del);
      var err = el('p', 'cerr'); err.hidden = true; row.appendChild(err);
      box.appendChild(row);
      paintRow(row, c);
    });
    $('courseMeta').textContent = courses.length + (courses.length === 1 ? ' course' : ' courses');
    update();
  }
  function field(label, type, course, key, cls, attrs) {
    var wrap = el('div', cls), id = 'f-' + key + '-' + course.id;
    var lb = el('label', 'lbl', label); lb.setAttribute('for', id);
    var inp = el('input'); inp.type = type; inp.id = id; inp.value = course[key];
    Object.keys(attrs).forEach(function (k) { inp.setAttribute(k, attrs[k]); });
    inp.setAttribute('aria-label', label + ' for course');
    inp.addEventListener('input', function () {
      course[key] = inp.value; dirty = true; persistDraft();
      paintRow(inp.closest('.crow'), course); update();
    });
    if (key === 'score') inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var last = courses[courses.length - 1] === course; if (last) addCourse(true); else { var n = inp.closest('.crow').nextElementSibling; if (n) n.querySelector('input').focus(); } }
    });
    wrap.appendChild(lb); wrap.appendChild(inp);
    return wrap;
  }
  function paintRow(row, c) {
    var chip = row.querySelector('.gchip'), pts = row.querySelector('.cgrade small'), err = row.querySelector('.cerr');
    var sc = num(c.score), cr = num(c.credits), msg = '';
    if (c.score !== '' && (isNaN(sc) || sc < 0 || sc > 100)) msg = 'Score must be between 0 and 100.';
    else if (c.credits !== '' && (isNaN(cr) || cr < 0)) msg = 'Credit units cannot be negative.';
    row.classList.toggle('bad', !!msg); err.hidden = !msg; err.textContent = msg;
    row.querySelector('.c-score, [id^="f-score"]').setAttribute('aria-invalid', msg && /Score/.test(msg) ? 'true' : 'false');
    var g = msg ? null : gradeOf(c);
    chip.className = 'gchip g-' + (g ? g.letter : 'none'); chip.value = g ? g.letter : '';
    pts.textContent = g ? g.point.toFixed(2) + (cr === 0 ? ' pts, 0 units: not counted' : ' pts') : '';
  }

  function update() {
    var r = computeGPA();
    var has = !!r;
    $('gpaValue').textContent = has ? f2(r.gpa) : '—';
    paintGauge('gpaArc', has ? r.gpa : 0);
    paintBadge('gpaBadge', 'gpaNext', 'gpaResult', has ? r.gpa : 0, has);
    $('sCredits').textContent = has ? trim(r.credits) : '0';
    $('sPoints').textContent = has ? f2(r.points) : '0.00';
    $('sCourses').textContent = has ? r.count : '0';
    var c = has ? classify(r.gpa).cls : null;
    $('liveGpa').textContent = has ? f2(r.gpa) : '—';
    $('liveTxt').textContent = has ? c.label + ' · ' + trim(r.credits) + ' units' : 'Add a course to begin';
    $('liveBar').setAttribute('data-tone', has ? c.key : 'none');
    renderMix(r);
    var save = $('save-semester-btn');
    save.disabled = !has || (!dirty && savedOnce);
    save.lastChild.textContent = !dirty && savedOnce ? ' Saved' : ' Save semester';
    $('new-semester-btn').hidden = !savedOnce || dirty;
  }
  function renderMix(r) {
    var wrap = $('gpaMix'); wrap.hidden = !r;
    if (!r) return;
    var bar = $('mixBar'), leg = $('mixLegend'); bar.textContent = ''; leg.textContent = '';
    SCALE.forEach(function (s) {
      var u = r.mix[s.letter]; if (!u) return;
      var seg = el('span', 'g-' + s.letter); seg.style.flexGrow = u; seg.title = s.letter + ': ' + trim(u) + ' units'; bar.appendChild(seg);
      var li = el('li'); li.appendChild(el('span', 'gchip g-' + s.letter, s.letter)); li.appendChild(document.createTextNode(' ' + trim(u) + ' units')); leg.appendChild(li);
    });
  }

  function addCourse(focus) {
    courses.push(blank()); persistDraft(); renderCourses();
    if (focus) { var rows = document.querySelectorAll('.crow'); var last = rows[rows.length - 1]; if (last) last.querySelector('input').focus(); }
  }
  function removeCourse(id) {
    courses = courses.filter(function (c) { return c.id !== id; });
    if (!courses.length) courses = [blank()];
    dirty = true; persistDraft(); renderCourses();
  }
  function resetCourses() {
    courses = [blank()]; dirty = true; savedOnce = false; $('semName').value = ''; persistDraft(); renderCourses();
  }

  function saveSemester() {
    var r = computeGPA(); if (!r) return;
    var name = $('semName').value.trim() || ('Semester ' + (cache.length + 1));
    var entry = {
      name: name, gpa: r.gpa, totalPoints: r.points, totalCredits: r.credits,
      courses: validRows().map(function (c) { return { title: String(c.title || ''), credits: num(c.credits), score: c.score === '' ? null : num(c.score), letter: gradeOf(c).letter, scale: scaleId }; })
    };
    var btn = $('save-semester-btn'); btn.disabled = true; btn.lastChild.textContent = ' Saving…';
    var done = function (msg) { dirty = false; savedOnce = true; renderHistory(); refreshCgpa(); update(); toast(msg); };
    var fail = function (e) { console.error('Save semester failed:', e); update(); toast(errText(e, 'save to your account')); };

    if (inAccount()) {
      if (cache.length >= MAX_SEMESTERS) return fail({ message: 'Semester limit' });
      account.sb.from(TABLE).insert(toRow(entry)).select('id, name, gpa, total_points, total_credits, courses, created_at').single().then(function (res) {
        if (res.error) throw res.error;
        cache.push(fromRow(res.data));
        done('Saved “' + name + '” to your account — GPA ' + f2(r.gpa));
        if (window.AVRewards) window.AVRewards.track('use_cgpa_calculator', { refType: 'tool', refId: 'cgpa' });   // server decides if/what it pays
      }).catch(fail);
      return;
    }
    // Not logged in: keep it on this device and say so
    var list = localList(); entry.id = uid(); entry.date = new Date().toISOString(); list.push(entry);
    if (!write(STORAGE_KEY, list)) { update(); toast('Could not save — browser storage is unavailable.'); return; }
    cache = list;
    done('Saved on this device only. Log in to keep it in your account.');
  }

  // ---------- history ----------
  function paintSync() {
    var st = $('syncStatus'), banner = $('historyBanner'), note = $('saveNote');
    if (!st) return;
    st.textContent = ''; banner.textContent = ''; note.textContent = '';
    if (historyLoading) return;
    if (inAccount()) {
      st.className = 'gc-sync ok'; st.appendChild(icon('fa-cloud-arrow-up')); st.appendChild(document.createTextNode(' Synced to your account'));
      note.className = 'gc-save-note ok'; note.appendChild(icon('fa-cloud-arrow-up')); note.appendChild(document.createTextNode(' Saved to your account — available on any device.'));
    } else {
      st.className = 'gc-sync local'; st.appendChild(icon('fa-laptop')); st.appendChild(document.createTextNode(' This device only'));
      note.className = 'gc-save-note'; note.appendChild(icon('fa-laptop')); note.appendChild(document.createTextNode(' Not logged in — saves stay on this device.'));
      var b = el('div', 'gc-banner'); b.appendChild(icon('fa-circle-info'));
      var t = el('span'); t.appendChild(document.createTextNode('Your history is only stored in this browser. '));
      var a = el('a', null, 'Log in'); a.href = '/pages/auth/login.html'; t.appendChild(a);
      t.appendChild(document.createTextNode(' to keep it in your account and see it on every device.')); b.appendChild(t); banner.appendChild(b);
    }
  }
  function renderHistory() {
    var list = semesters(), box = $('history-list-container'); box.textContent = '';
    paintSync();
    if (historyLoading) {
      for (var k = 0; k < 3; k++) box.appendChild(el('div', 'gc-skel'));
      $('print-history').disabled = $('clear-all-history').disabled = true; return;
    }
    if (historyError) {
      var er = el('div', 'gc-empty'); er.appendChild(el('span', 'gc-empty-ico')); er.firstChild.appendChild(icon('fa-cloud-bolt'));
      er.appendChild(el('h3', null, 'Could not load your history'));
      er.appendChild(el('p', null, 'We could not reach your account right now. Check your connection and try again.'));
      var rt = el('button', 'gc-btn gc-btn-primary', 'Try again'); rt.type = 'button'; rt.prepend(icon('fa-rotate-right'), ' ');
      rt.addEventListener('click', reloadHistory); er.appendChild(rt); box.appendChild(er);
      $('print-history').disabled = $('clear-all-history').disabled = true; return;
    }
    var badge = $('historyCount'); badge.hidden = !list.length; badge.textContent = list.length;
    $('historyMeta').textContent = list.length ? list.length + (list.length === 1 ? ' semester' : ' semesters') : '';
    $('print-history').disabled = $('clear-all-history').disabled = !list.length;
    if (!list.length) {
      var e = el('div', 'gc-empty'); e.appendChild(el('span', 'gc-empty-ico')); e.firstChild.appendChild(icon('fa-box-open'));
      e.appendChild(el('h3', null, 'No saved semesters yet'));
      e.appendChild(el('p', null, 'Calculate a semester GPA and save it — it will show up here and feed your CGPA.'));
      var go = el('button', 'gc-btn gc-btn-primary', 'Calculate a semester'); go.type = 'button'; go.prepend(icon('fa-calculator'), ' ');
      go.addEventListener('click', function () { switchTab('gpa'); });
      e.appendChild(go); box.appendChild(e); return;
    }
    list.slice().reverse().forEach(function (s) {
      var c = classify(s.gpa).cls;
      var card = el('article', 'hcard'); card.setAttribute('data-tone', c.key);
      var gp = el('div', 'hgpa'); gp.appendChild(el('b', null, f2(s.gpa))); gp.appendChild(el('small', null, '/ ' + f2(MAX))); card.appendChild(gp);
      var body = el('div', 'hbody');
      body.appendChild(el('h3', null, s.name));
      var meta = el('p', 'hmeta');
      meta.appendChild(el('span', 'hclass')); meta.firstChild.appendChild(icon(c.icon)); meta.firstChild.appendChild(document.createTextNode(' ' + c.label));
      meta.appendChild(el('span', null, trim(s.totalCredits) + ' credits'));
      meta.appendChild(el('span', null, f2(s.totalPoints) + ' points'));
      meta.appendChild(el('span', null, new Date(s.date).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' })));
      body.appendChild(meta); card.appendChild(body);
      var act = el('div', 'hact');
      if (Array.isArray(s.courses) && s.courses.length) {
        var open = el('button', 'gc-icon-btn'); open.type = 'button'; open.appendChild(icon('fa-pen-to-square')); open.setAttribute('aria-label', 'Open ' + s.name + ' in calculator'); open.title = 'Open in calculator';
        open.addEventListener('click', function () { loadIntoCalculator(s); }); act.appendChild(open);
      }
      var del = el('button', 'gc-icon-btn danger'); del.type = 'button'; del.appendChild(icon('fa-trash-can')); del.setAttribute('aria-label', 'Delete ' + s.name); del.title = 'Delete';
      del.addEventListener('click', function () {
        confirmBox('Delete this semester?', '“' + s.name + '” will be removed from your history and CGPA.', 'Delete').then(function (ok) {
          if (!ok) return;
          var finish = function () { cache = cache.filter(function (x) { return x.id !== s.id; }); renderHistory(); refreshCgpa(); toast('Semester deleted.'); };
          if (!inAccount()) { write(STORAGE_KEY, localList().filter(function (x) { return x.id !== s.id; })); return finish(); }
          account.sb.from(TABLE).delete().eq('id', s.id).eq('user_id', account.user.id).select('id').then(function (r) {
            if (r.error) throw r.error;
            if (!r.data || !r.data.length) throw new Error('Nothing was deleted');
            finish();
          }).catch(function (e) { console.error('Delete failed:', e); toast(errText(e, 'delete that semester')); });
        });
      });
      act.appendChild(del); card.appendChild(act); box.appendChild(card);
    });
  }
  function loadIntoCalculator(s) {
    courses = s.courses.map(function (c) { return { id: uid() + Math.random(), title: c.title || '', credits: String(c.credits), score: c.score == null ? '' : String(c.score), letter: c.letter }; });
    $('semName').value = s.name; dirty = true; savedOnce = false; persistDraft(); renderCourses(); switchTab('gpa');
    toast('Opened “' + s.name + '”. Saving again adds it as a new entry.');
  }

  function printHistory() {
    var list = semesters(); if (!list.length) return;
    var rows = list.map(function (s) {
      return '<tr><td>' + esc(s.name) + '</td><td>' + f2(s.gpa) + '</td><td>' + trim(s.totalCredits) + '</td><td>' + f2(s.totalPoints) + '</td><td>' + esc(new Date(s.date).toLocaleDateString('en-NG')) + '</td></tr>';
    }).join('');
    var tp = 0, tc = 0; list.forEach(function (s) { tp += s.totalPoints; tc += s.totalCredits; });
    var cg = tc ? tp / tc : 0, c = classify(cg).cls;
    var w = window.open('', '_blank'); if (!w) { toast('Allow pop-ups to print your history.'); return; }
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Ace Varsity – Semester History</title><style>body{font:14px/1.5 Arial,sans-serif;color:#0f172a;padding:32px}h1{color:#1e3a8a;margin:0 0 4px}p{margin:0 0 16px;color:#475569}table{width:100%;border-collapse:collapse}th,td{padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#eef2ff;color:#1e3a8a}.cg{margin-top:20px;padding:14px;border:2px solid #f59e0b;border-radius:10px;font-size:16px}</style></head><body><h1>Ace Varsity – Semester History</h1><p>' + POLICY.name + ' · printed ' + esc(new Date().toLocaleDateString('en-NG')) + '</p><table><thead><tr><th>Semester</th><th>GPA</th><th>Credits</th><th>Points</th><th>Date</th></tr></thead><tbody>' + rows + '</tbody></table><div class="cg"><b>CGPA: ' + f2(cg) + ' / ' + f2(MAX) + '</b> — ' + esc(c.label) + ' (' + trim(tc) + ' credits)</div></body></html>');
    w.document.close(); w.focus(); w.print();
  }

  // ---------- CGPA ----------
  function cgpaFromHistory() {
    var list = semesters(), p = 0, c = 0;
    if (POLICY.repeatPolicy === 'all') list.forEach(function (s) { p += s.totalPoints; c += s.totalCredits; });
    else G.applyRepeats([].concat.apply([], list.map(function (s) { return s.courses.map(function (x) { return { title: x.title, credits: x.credits, point: (gradeOf(x) || {}).point || 0 }; }); })), POLICY.repeatPolicy)
      .forEach(function (x) { p += x.point * x.credits; c += x.credits; });
    return c > 0 ? { points: p, credits: c, count: list.length } : null;
  }
  function cgpaFromManual() {
    var p = num($('manual-total-points').value), c = num($('manual-total-credits').value);
    var err = $('manualErr'), raw = $('manual-total-points').value !== '' && $('manual-total-credits').value !== '';
    var msg = '';
    if (raw && (isNaN(p) || isNaN(c) || c <= 0 || p < 0)) msg = 'Enter valid grade points and total credit units.';
    else if (raw && p > c * MAX) msg = 'Grade points cannot exceed ' + MAX + ' × your credit units (' + trim(c * MAX) + ').';
    err.hidden = !msg; err.textContent = msg;
    return raw && !msg ? { points: p, credits: c, count: 0 } : null;
  }
  function refreshCgpa() {
    var d = cgpaMode === 'history' ? cgpaFromHistory() : cgpaFromManual();
    cgpaBase = d;
    var has = !!d, v = has ? d.points / d.credits : 0;
    $('cgpaValue').textContent = has ? f2(v) : '—';
    paintGauge('cgpaArc', v);
    paintBadge('cgpaBadge', 'cgpaNext', 'cgpaResult', v, has);
    $('cSems').textContent = has && cgpaMode === 'history' ? d.count : '—';
    $('cCredits').textContent = has ? trim(d.credits) : '0';
    $('cPoints').textContent = has ? f2(d.points) : '0.00';
    var sum = $('cgpaSummary'); sum.textContent = '';
    if (cgpaMode === 'history' && historyLoading) {
      sum.appendChild(icon('fa-spinner')); sum.appendChild(document.createTextNode(' Loading your saved semesters…'));
    } else if (cgpaMode === 'history' && historyError) {
      sum.appendChild(icon('fa-cloud-bolt')); sum.appendChild(document.createTextNode(' Could not load your saved semesters. Open the History tab to try again.'));
    } else if (cgpaMode === 'history') {
      sum.appendChild(icon(has ? 'fa-circle-check' : 'fa-circle-info'));
      sum.appendChild(document.createTextNode(has ? ' Combined from ' + d.count + ' saved semester' + (d.count === 1 ? '' : 's') + '.' : ' No saved semesters yet — save one from the Semester GPA tab, or enter your totals manually.'));
    } else { sum.appendChild(icon('fa-circle-info')); sum.appendChild(document.createTextNode(' Type your totals and the result updates instantly.')); }
    renderTrend();
    $('plannerCard').hidden = !has;
    renderPlan();
  }
  function renderTrend() {
    var list = cgpaMode === 'history' ? semesters() : [], wrap = $('cgpaTrend'), box = $('trendBars');
    wrap.hidden = list.length < 2; box.textContent = '';
    if (list.length < 2) return;
    list.forEach(function (s, i) {
      var col = el('div', 'tbar'), bar = el('span'); bar.style.height = Math.max(4, s.gpa / MAX * 100) + '%';
      bar.setAttribute('data-tone', classify(s.gpa).cls.key); bar.title = s.name + ': ' + f2(s.gpa);
      col.appendChild(el('b', null, f2(s.gpa))); col.appendChild(bar); col.appendChild(el('small', null, 'S' + (i + 1)));
      box.appendChild(col);
    });
  }
  function renderPlan() {
    var out = $('planOut'); out.textContent = ''; out.removeAttribute('data-state');
    if (!cgpaBase) return;
    var t = num($('targetCgpa').value), n = num($('nextCredits').value);
    if (isNaN(t) || isNaN(n) || t < 0 || t > MAX || n <= 0) { out.appendChild(el('p', 'gc-hint', 'Enter a target CGPA and next semester’s credit units to see the GPA you need.')); return; }
    var P = cgpaBase.points, C = cgpaBase.credits;
    var need = (t * (C + n) - P) / n, max = (P + MAX * n) / (C + n);
    var big = el('b'), msg = el('p');
    if (need > MAX) {
      out.setAttribute('data-state', 'no'); big.textContent = '> ' + f2(MAX);
      msg.textContent = 'Not reachable in one semester. Even a perfect ' + f2(MAX) + ' would bring your CGPA to ' + f2(max) + '. Try a lower target or spread it over more semesters.';
    } else if (need <= 0) {
      out.setAttribute('data-state', 'yes'); big.textContent = 'Already there';
      msg.textContent = 'Your current CGPA already beats this target, and it stays above it even if you score 0.00 next semester.';
    } else {
      out.setAttribute('data-state', need > CLASSES[0].min ? 'hard' : 'yes'); big.textContent = f2(need);
      msg.textContent = 'You need a semester GPA of at least ' + f2(need) + ' over ' + trim(n) + ' credit units to reach a CGPA of ' + f2(t) + '.';
    }
    out.appendChild(el('span', 'gc-plan-lbl', 'Required semester GPA')); out.appendChild(big); out.appendChild(msg);
  }
  function setMode(m) {
    cgpaMode = m;
    document.querySelectorAll('.gc-seg-btn').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.mode === m ? 'true' : 'false'); });
    $('manual-cgpa-section').hidden = m !== 'manual';
    refreshCgpa();
  }

  function reloadHistory() {
    historyLoading = true; historyError = false; renderHistory(); refreshCgpa();
    return loadHistory().catch(function (e) { console.error('History load failed:', e); historyError = true; })
      .then(function () { historyLoading = false; renderHistory(); refreshCgpa(); });
  }

  // ---------- tabs ----------
  var TABS = ['gpa', 'cgpa', 'predict', 'target', 'history', 'guide'];
  function switchTab(id, fromHash) {
    if (TABS.indexOf(id) < 0) id = 'gpa';
    TABS.forEach(function (t) {
      var on = t === id;
      $(t + '-panel').hidden = !on;
      var b = $('tab-' + t); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1;
    });
    if ((id === 'history' || id === 'cgpa') && inAccount() && !historyLoading && Date.now() - lastFetch > 30000) {
      loadHistory().then(function () { historyError = false; renderHistory(); refreshCgpa(); }).catch(function () { /* keep what is shown */ });
    }
    if (id === 'history') renderHistory();
    if (id === 'cgpa') { if (cgpaMode === 'history' && !cgpaFromHistory() && !$('manual-total-points').value) { /* stay on history view with hint */ } refreshCgpa(); }
    if (!fromHash) { try { history.replaceState(null, '', id === 'gpa' ? location.pathname : '#' + id); } catch (e) { /* file:// */ } window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }

  function renderClassList() {
    var ul = $('classList');
    CLASSES.forEach(function (c) {
      var li = el('li'); li.setAttribute('data-tone', c.key);
      var ic = el('span', 'ci'); ic.appendChild(icon(c.icon)); li.appendChild(ic);
      var tx = el('div'); tx.appendChild(el('b', null, c.label)); tx.appendChild(el('small', null, c.range)); li.appendChild(tx);
      ul.appendChild(li);
    });
  }

  // ---------- scale, predictor, targets ----------
  function setScale(id) {
    scaleId = id; POLICY = G.SCALES[id]; SCALE = POLICY.grades; CLASSES = POLICY.classes; MAX = POLICY.max;
    try { localStorage.setItem('acevarsity_scale', id); } catch (e) {}
    document.querySelectorAll('[data-scale]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.scale === id ? 'true' : 'false'); });
    document.querySelectorAll('.js-max').forEach(function (n) { n.textContent = f2(MAX); });
    $('targetCgpa').max = MAX; $('targetCgpa').value = '';
    var sel = $('pClass'); sel.textContent = '';
    CLASSES.slice(0, -1).forEach(function (k) { sel.add(new Option(k.label + ' (' + f2(k.min) + ')', k.key)); });
    $('classList').textContent = ''; renderClassList();
    var t = $('gradeRows'); t.textContent = '';
    SCALE.forEach(function (x, i) { var tr = t.insertRow(); [x.letter, x.min + ' – ' + (i ? SCALE[i - 1].min - 1 : 100), x.point.toFixed(2)].forEach(function (v) { tr.insertCell().textContent = v; }); });
    savedOnce = false; dirty = true;
    renderCourses(); renderHistory(); refreshCgpa(); predict(); targets();
  }
  function describe(box, cg, done, rem, k) {
    var n = G.need(POLICY, cg, done, rem, k.min), p = el('div', 'gc-goal');
    p.appendChild(el('b', null, k.label + ' (' + f2(k.min) + ')'));
    var msg = !n ? 'Enter a valid CGPA (0 – ' + f2(MAX) + '), completed units and remaining units above 0.'
      : !n.possible ? 'Not achievable. A perfect score gets you ' + f2(n.best) + ' (' + G.classify(POLICY, n.best).label + ').'
      : n.secured ? 'Already secured, even with 0.00 from here.' : 'Achievable: average at least ' + f2(n.gpa) + ' over ' + trim(rem) + ' units.';
    p.appendChild(el('p', null, msg));
    if (n) { var bar = el('progress'); bar.max = k.min; bar.value = cg; bar.setAttribute('aria-label', 'Progress to ' + k.label); p.appendChild(bar); p.appendChild(el('small', null, 'Current ' + f2(cg) + ' of target ' + f2(k.min))); }
    box.appendChild(p); return n;
  }
  function predict() {
    var out = $('pOut'), cg = num($('pCgpa').value), done = num($('pDone').value), rem = num($('pRem').value); out.textContent = '';
    if (isNaN(cg + done + rem)) return;
    var k = CLASSES.filter(function (x) { return x.key === $('pClass').value; })[0], n = describe(out, cg, done, rem, k);
    if (n && !n.possible) CLASSES.slice(CLASSES.indexOf(k) + 1, -1).filter(function (x) { return x.min <= n.best; }).slice(0, 2).forEach(function (x) { describe(out, cg, done, rem, x); });
  }
  function targets() {
    var out = $('tOut'), cg = num($('tCgpa').value), done = num($('tDone').value), rem = num($('tRem').value); out.textContent = '';
    if (isNaN(cg + done + rem)) return;
    CLASSES.filter(function (x) { return POLICY.targets.indexOf(x.key) >= 0; }).forEach(function (k) { describe(out, cg, done, rem, k); });
  }

  // ---------- back to top ----------
  function initBackToTop() {
    var b = $('backToTopBtn'); if (!b) return;
    window.addEventListener('scroll', function () { b.classList.toggle('visible', window.scrollY > 300); }, { passive: true });
    b.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  }

  // ---------- init ----------
  document.addEventListener('DOMContentLoaded', function () {
    var draft = read(DRAFT_KEY, null);
    courses = Array.isArray(draft) && draft.length ? draft.map(function (c) { return { id: c.id || uid(), title: c.title || '', credits: c.credits == null ? '' : String(c.credits), score: c.score == null ? '' : String(c.score), letter: c.letter }; }) : [blank()];
    initBackToTop();
    document.querySelectorAll('[data-scale]').forEach(function (b) { b.addEventListener('click', function () { setScale(b.dataset.scale); }); });
    ['pCgpa', 'pDone', 'pRem', 'pClass'].forEach(function (id) { $(id).addEventListener('input', predict); });
    ['tCgpa', 'tDone', 'tRem'].forEach(function (id) { $(id).addEventListener('input', targets); });
    setScale(scaleId);
    initAccount().then(function () {
      var importing = inAccount() ? importLocal().catch(function (e) { console.error('Importing device history failed:', e); return 0; }) : Promise.resolve(0);
      return importing.then(function (n) {
        return loadHistory().then(function () { if (n) toast('Moved ' + n + ' saved semester' + (n === 1 ? '' : 's') + ' from this device into your account.'); });
      });
    }).catch(function (e) { console.error('History load failed:', e); historyError = true; })
      .then(function () { historyLoading = false; renderHistory(); refreshCgpa(); update(); });

    $('add-course-btn').addEventListener('click', function () { addCourse(true); });
    $('reset-courses-btn').addEventListener('click', function () {
      if (!courses.some(function (c) { return c.title || c.credits || c.score; })) return resetCourses();
      confirmBox('Reset all courses?', 'Everything you have typed for this semester will be cleared. Saved semesters are not affected.', 'Reset').then(function (ok) { if (ok) resetCourses(); });
    });
    $('save-semester-btn').addEventListener('click', saveSemester);
    $('new-semester-btn').addEventListener('click', function () { resetCourses(); $('semName').focus(); });
    $('semName').addEventListener('input', function () { if (savedOnce) { dirty = true; update(); } });
    $('print-history').addEventListener('click', printHistory);
    $('clear-all-history').addEventListener('click', function () {
      confirmBox('Delete all history?', 'Every saved semester will be permanently removed. This cannot be undone.', 'Delete all').then(function (ok) {
        if (!ok) return;
        var finish = function () { cache = []; renderHistory(); refreshCgpa(); toast('History cleared.'); };
        if (!inAccount()) { write(STORAGE_KEY, []); return finish(); }
        account.sb.from(TABLE).delete().eq('user_id', account.user.id).select('id').then(function (r) {
          if (r.error) throw r.error; finish();
        }).catch(function (e) { console.error('Clear failed:', e); toast(errText(e, 'clear your history')); });
      });
    });
    document.querySelectorAll('.gc-seg-btn').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.mode); }); });
    ['manual-total-points', 'manual-total-credits'].forEach(function (id) { $(id).addEventListener('input', refreshCgpa); });
    ['targetCgpa', 'nextCredits'].forEach(function (id) { $(id).addEventListener('input', renderPlan); });

    var tabs = Array.prototype.slice.call(document.querySelectorAll('.gc-tab'));
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { switchTab(t.dataset.tab); });
      t.addEventListener('keydown', function (e) {
        var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
        var n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); n.click();
      });
    });
    window.addEventListener('hashchange', function () { switchTab(location.hash.slice(1), true); });
    switchTab(location.hash.slice(1) || 'gpa', true);
  });
})();
