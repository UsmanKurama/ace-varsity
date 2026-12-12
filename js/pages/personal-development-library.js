/* ============================================================
   Ace Varsity - Personal Development Library
   Talks to the existing Supabase client (js/core/supabase-config.js)
   and reuses js/core/auth.js (getUserProfile) for roles.

   Tables:  pdl_categories, pdl_resources, pdl_bookmarks, pdl_reading_progress
   Bucket:  pdl-library  (pdf/..., cover/...)
   Setup:   docs/migrations/006_personal_development_library.sql
   ============================================================ */
(function () {
  'use strict';

  var BUCKET = 'pdl-library';
  var WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  var LS_PROGRESS = 'avPdlProgress';
  var LS_PAPER = 'avPdlPaper';
  var MAX_PDF = 50 * 1024 * 1024;
  var MAX_COVER = 5 * 1024 * 1024;
  var ZOOMS = [0.75, 1, 1.25, 1.5, 2, 2.5, 3];
  var HUES = [222, 262, 188, 24, 340, 150, 42];

  var $ = function (id) { return document.getElementById(id); };
  var sb = null;

  var S = {
    cats: [], items: [], saved: new Set(), progress: new Map(),
    user: null, staff: false,
    cat: 'all', view: 'all', sort: 'new', q: '',
    openId: null, detailPushed: false, readerPushed: false, lastFocus: null
  };

  /* ---------------- helpers ---------------- */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function icon(cls) { return /^fa-[a-z0-9-]+$/.test(cls || '') ? cls : 'fa-book-open'; }
  function slugify(t) {
    return String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }
  function ls(get, key, val) {
    try { if (get) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (e) { return null; }
  }
  function wait(test, ms) {
    return new Promise(function (res) {
      var t0 = Date.now();
      (function poll() { var v = test(); if (v) return res(v); if (Date.now() - t0 > ms) return res(null); setTimeout(poll, 100); })();
    });
  }
  function publicUrl(path) {
    if (!path) return '';
    return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }
  function release(task, doc) {
    try {
      if (task && typeof task.destroy === 'function') task.destroy();
      else if (doc && typeof doc.destroy === 'function') doc.destroy();
    } catch (e) { /* ignore */ }
  }
  function key(item) { return item.slug || item.id; }
  function catOf(item) { return S.cats.find(function (c) { return c.id === item.category_id; }) || null; }
  function mins(n) {
    if (!n) return '';
    return n >= 60 ? Math.floor(n / 60) + 'h ' + (n % 60 ? (n % 60) + 'm' : '') : n + ' min';
  }
  function isLive(item) { return item.status === 'published' || (S.staff && item.status === 'draft'); }

  var toastTimer;
  function toast(msg, action) {
    var t = $('pdToast');
    t.innerHTML = esc(msg) + (action ? ' <a href="#" id="pdToastAct">' + esc(action.label) + '</a>' : '');
    t.hidden = false;
    var a = $('pdToastAct');
    if (a) a.addEventListener('click', function (e) { e.preventDefault(); action.fn(); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, action ? 6000 : 3200);
  }
  function goLogin() {
    try { sessionStorage.setItem('redirectAfterLogin', location.pathname + location.search); } catch (e) { /* storage unavailable */ }
    location.href = '/pages/auth/login.html';
  }
  function needLogin(what) {
    toast('Sign in to ' + what + '.', { label: 'Sign in', fn: goLogin });
  }

  /* ---------------- URL state ---------------- */
  function buildUrl(extra) {
    var p = new URLSearchParams();
    if (S.cat !== 'all') p.set('cat', S.cat);
    if (S.q) p.set('q', S.q);
    if (extra && extra.book) p.set('book', extra.book);
    if (extra && extra.read) p.set('read', '1');
    var s = p.toString();
    return location.pathname + (s ? '?' + s : '');
  }
  function replaceFilters() {
    var cur = new URLSearchParams(location.search);
    var url = buildUrl({ book: cur.get('book'), read: cur.get('read') });
    history.replaceState(history.state, '', url);
  }

  /* ---------------- covers & cards ---------------- */
  function coverHTML(item) {
    var c = catOf(item);
    if (item.cover_path) {
      return '<div class="pd-cover pd-cover--img" data-id="' + esc(item.id) + '"><img src="' + esc(publicUrl(item.cover_path)) + '" alt="" loading="lazy" decoding="async"></div>';
    }
    return generatedCover(item, c);
  }
  function generatedCover(item, c) {
    var h = HUES[hash(c ? c.slug : item.title) % HUES.length];
    return '<div class="pd-cover" style="--h:' + h + '" data-id="' + esc(item.id) + '" aria-hidden="true">' +
      '<i class="fas ' + icon(c && c.icon) + ' pd-cover__icon"></i>' +
      '<div><p class="pd-cover__title">' + esc(item.title) + '</p><span class="pd-cover__rule"></span>' +
      (item.author ? '<p class="pd-cover__author">' + esc(item.author) + '</p>' : '') + '</div></div>';
  }
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    var wrap = img.closest && img.closest('.pd-cover--img');
    if (!wrap) return;
    var item = S.items.find(function (i) { return i.id === wrap.getAttribute('data-id'); });
    if (item) wrap.outerHTML = generatedCover(item, catOf(item));
  }, true);

  function progressOf(item) { return S.progress.get(item.id) || null; }
  function savedBtn(item, cls) {
    var on = S.saved.has(item.id);
    return '<button type="button" class="' + cls + '" data-save="' + esc(item.id) + '" aria-pressed="' + on + '" aria-label="' + (on ? 'Remove ' : 'Save ') + esc(item.title) + (on ? ' from' : ' to') + ' my list">' +
      '<i class="' + (on ? 'fas' : 'far') + ' fa-bookmark" aria-hidden="true"></i></button>';
  }
  function cardHTML(item) {
    var c = catOf(item), pr = progressOf(item);
    var pct = pr && pr.percent > 0 && pr.percent < 100 ? Math.round(pr.percent) : 0;
    return '<article class="pd-card">' +
      (item.status === 'draft' ? '<span class="pd-badge">Draft</span>' : '') +
      savedBtn(item, 'pd-card__save') +
      '<a class="pd-card__open" href="' + esc(buildUrl({ book: key(item) })) + '" data-open="' + esc(item.id) + '" tabindex="-1" aria-hidden="true">' +
        '<span class="pd-card__cover">' + coverHTML(item) + '</span>' +
      '</a>' +
      '<div class="pd-card__info">' +
        (c ? '<p class="pd-card__cat">' + esc(c.name) + '</p>' : '') +
        '<h3 class="pd-card__title"><a href="' + esc(buildUrl({ book: key(item) })) + '" data-open="' + esc(item.id) + '" style="color:inherit;text-decoration:none">' + esc(item.title) + '</a></h3>' +
        (item.author ? '<p class="pd-card__author">' + esc(item.author) + '</p>' : '') +
        '<p class="pd-card__meta">' +
          (item.reading_minutes ? '<span><i class="far fa-clock" aria-hidden="true"></i>' + esc(mins(item.reading_minutes)) + '</span>' : '') +
          (item.page_count ? '<span><i class="far fa-file-lines" aria-hidden="true"></i>' + item.page_count + ' pp</span>' : '') +
        '</p>' +
        (pct ? '<div class="pd-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '" aria-label="Reading progress"><span style="width:' + pct + '%"></span></div>' : '') +
      '</div></article>';
  }
  function featuredHTML(item) {
    var c = catOf(item);
    return '<a class="pd-feature" href="' + esc(buildUrl({ book: key(item) })) + '" data-open="' + esc(item.id) + '">' +
      '<span class="pd-card__cover">' + coverHTML(item) + '</span>' +
      '<span class="pd-feature__body">' +
        (c ? '<span class="pd-card__cat">' + esc(c.name) + '</span>' : '') +
        '<span class="pd-feature__title">' + esc(item.title) + '</span>' +
        (item.author ? '<span class="pd-card__author">' + esc(item.author) + '</span>' : '') +
        (item.summary ? '<span class="pd-feature__sum">' + esc(item.summary) + '</span>' : '') +
        '<span class="pd-feature__cta">Read now <i class="fas fa-arrow-right" aria-hidden="true"></i></span>' +
      '</span></a>';
  }
  function resumeHTML(item) {
    var pr = progressOf(item), pct = Math.round(pr.percent || 0);
    return '<a class="pd-resume" href="' + esc(buildUrl({ book: key(item) })) + '" data-open="' + esc(item.id) + '">' +
      '<span>' + coverHTML(item) + '</span>' +
      '<span><strong>' + esc(item.title) + '</strong><small>Page ' + pr.last_page + (pr.total_pages ? ' of ' + pr.total_pages : '') + ' &middot; ' + pct + '%</small>' +
      '<span class="pd-progress"><span style="width:' + pct + '%"></span></span></span></a>';
  }

  /* ---------------- filtering & render ---------------- */
  function filtered() {
    var tokens = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    var list = S.items.filter(function (i) {
      if (!isLive(i)) return false;
      if (S.cat !== 'all') { var c = catOf(i); if (!c || c.slug !== S.cat) return false; }
      if (S.view === 'saved' && !S.saved.has(i.id)) return false;
      if (S.view === 'reading') { var p = progressOf(i); if (!p || !(p.percent > 0 && p.percent < 100)) return false; }
      if (tokens.length) {
        var c2 = catOf(i);
        var hay = [i.title, i.author, i.summary, (i.tags || []).join(' '), c2 ? c2.name : ''].join(' ').toLowerCase();
        if (!tokens.every(function (t) { return hay.indexOf(t) !== -1; })) return false;
      }
      return true;
    });
    list.sort(function (a, b) {
      if (S.sort === 'title') return a.title.localeCompare(b.title);
      if (S.sort === 'popular') return (b.view_count || 0) - (a.view_count || 0) || a.title.localeCompare(b.title);
      if (S.sort === 'short') return (a.reading_minutes || 1e9) - (b.reading_minutes || 1e9) || a.title.localeCompare(b.title);
      return new Date(b.created_at) - new Date(a.created_at);
    });
    return list;
  }

  function renderChips() {
    var live = S.items.filter(isLive);
    var html = '<button type="button" class="pd-chip" data-cat="all" aria-pressed="' + (S.cat === 'all') + '">All topics</button>';
    S.cats.forEach(function (c) {
      var n = live.filter(function (i) { return i.category_id === c.id; }).length;
      if (!n && !S.staff) return;
      html += '<button type="button" class="pd-chip" data-cat="' + esc(c.slug) + '" aria-pressed="' + (S.cat === c.slug) + '"><i class="fas ' + icon(c.icon) + '" aria-hidden="true"></i>' + esc(c.name) + '</button>';
    });
    $('pdCats').innerHTML = html;
  }

  function render() {
    var live = S.items.filter(isLive);
    var list = filtered();
    var noFilter = !S.q && S.cat === 'all' && S.view === 'all';

    // stats
    $('pdStats').hidden = !live.length;
    $('pdStatTitles').textContent = live.length;
    $('pdStatTopics').textContent = S.cats.filter(function (c) { return live.some(function (i) { return i.category_id === c.id; }); }).length;
    $('pdStatMineWrap').hidden = !S.user;
    $('pdStatSaved').textContent = S.saved.size;
    $('pdView').hidden = !S.user;
    $('pdStaff').hidden = !S.staff;

    renderChips();
    $('pdSearchClear').hidden = !S.q;
    $('pdSort').value = S.sort;
    Array.prototype.forEach.call($('pdView').querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === S.view));
    });

    // hero: a small fan of covers (decorative; the shelf below is the accessible list)
    var picks = (live.filter(function (i) { return i.is_featured; }).concat(live)).filter(function (i, n, a) { return a.indexOf(i) === n; }).slice(0, 3);
    $('pdHeroShelf').hidden = !picks.length;
    $('pdHeroShelf').innerHTML = picks.map(function (i, n) {
      return '<a class="pd-hero__book pd-hero__book--' + n + '" href="' + esc(buildUrl({ book: key(i) })) + '" data-open="' + esc(i.id) + '" tabindex="-1" aria-hidden="true">' + coverHTML(i) + '</a>';
    }).join('');

    // continue reading
    var cont = live.filter(function (i) { var p = progressOf(i); return p && p.percent > 0 && p.percent < 100; })
      .sort(function (a, b) { return new Date(progressOf(b).updated_at) - new Date(progressOf(a).updated_at); }).slice(0, 8);
    $('pdContinue').hidden = !(noFilter && cont.length);
    $('pdContinueRail').innerHTML = cont.map(resumeHTML).join('');

    // featured
    var feat = live.filter(function (i) { return i.is_featured; }).slice(0, 4);
    $('pdFeatured').hidden = !(noFilter && feat.length);
    $('pdFeaturedGrid').innerHTML = feat.map(featuredHTML).join('');

    // grid + count
    $('pdGrid').setAttribute('aria-busy', 'false');
    $('pdGrid').innerHTML = list.map(cardHTML).join('');
    $('pdGrid').hidden = !list.length;
    $('pdCount').innerHTML = '<b>' + list.length + '</b> ' + (list.length === 1 ? 'title' : 'titles') +
      (S.view === 'saved' ? ' saved' : S.view === 'reading' ? ' in progress' : '') +
      (S.q ? ' for &ldquo;' + esc(S.q) + '&rdquo;' : '');
    $('pdReset').hidden = noFilter;

    var st = $('pdState');
    if (list.length) { st.hidden = true; st.innerHTML = ''; return; }
    st.hidden = false;
    if (!live.length) {
      st.innerHTML = '<i class="fas fa-book-open" aria-hidden="true"></i><h3>The shelf is being stocked</h3>' +
        '<p>' + (S.staff ? 'Your library is empty. Add your first title to get started.' : 'New books and guides are on the way. Check back soon, or suggest a title you&rsquo;d love to read.') + '</p>' +
        (S.staff ? '<button type="button" class="pd-btn pd-btn--primary" data-act="manage"><i class="fas fa-plus" aria-hidden="true"></i> Add a title</button>'
                 : '<a class="pd-btn pd-btn--gold" href="/pages/company/contribute.html">Suggest a book</a>');
    } else if (S.view === 'saved' && noFilterExceptView()) {
      st.innerHTML = '<i class="far fa-bookmark" aria-hidden="true"></i><h3>Nothing saved yet</h3><p>Tap the bookmark on any title to keep it here.</p><button type="button" class="pd-btn pd-btn--ghost" data-act="reset">Browse all titles</button>';
    } else if (S.view === 'reading' && noFilterExceptView()) {
      st.innerHTML = '<i class="fas fa-book-open-reader" aria-hidden="true"></i><h3>No books in progress</h3><p>Open a title and we&rsquo;ll remember your page.</p><button type="button" class="pd-btn pd-btn--ghost" data-act="reset">Browse all titles</button>';
    } else {
      st.innerHTML = '<i class="fas fa-magnifying-glass" aria-hidden="true"></i><h3>No matches</h3><p>Try a different word, or clear your filters to see everything.</p><button type="button" class="pd-btn pd-btn--ghost" data-act="reset">Clear filters</button>';
    }
  }
  function noFilterExceptView() { return !S.q && S.cat === 'all'; }

  /* ---------------- data ---------------- */
  function isMissingTable(err) {
    return err && (err.code === '42P01' || err.code === 'PGRST205' || /does not exist|schema cache/i.test(err.message || ''));
  }
  async function loadLibrary() {
    var res = await Promise.all([
      sb.from('pdl_categories').select('*').order('sort_order', { ascending: true }).order('name', { ascending: true }),
      sb.from('pdl_resources').select('*').neq('status', 'archived').order('created_at', { ascending: false }).limit(1000)
    ]);
    if (res[0].error) throw res[0].error;
    if (res[1].error) throw res[1].error;
    S.cats = res[0].data || [];
    S.items = res[1].data || [];
  }
  async function loadAllForStaff() {
    var r = await sb.from('pdl_resources').select('*').order('updated_at', { ascending: false }).limit(1000);
    if (!r.error) S.items = r.data || [];
    return r;
  }
  function loadGuestProgress() {
    S.progress = new Map();
    try {
      var o = JSON.parse(ls(true, LS_PROGRESS) || '{}');
      Object.keys(o).forEach(function (id) { S.progress.set(id, o[id]); });
    } catch (e) { /* ignore corrupt storage */ }
  }
  async function loadUserData() {
    S.saved = new Set(); S.progress = new Map(); S.staff = false;
    if (!S.user) { loadGuestProgress(); return; }
    var out = await Promise.all([
      sb.from('pdl_bookmarks').select('resource_id').eq('user_id', S.user.id),
      sb.from('pdl_reading_progress').select('*').eq('user_id', S.user.id),
      typeof window.getUserProfile === 'function' ? window.getUserProfile(S.user.id) : Promise.resolve(null)
    ]);
    (out[0].data || []).forEach(function (r) { S.saved.add(r.resource_id); });
    (out[1].data || []).forEach(function (r) { S.progress.set(r.resource_id, r); });
    var p = out[2];
    S.staff = !!(p && p.success && p.profile && ['super_admin', 'admin', 'moderator'].indexOf(p.profile.role) > -1);
  }
  async function refreshSession() {
    var s = await sb.auth.getSession();
    S.user = s && s.data && s.data.session ? s.data.session.user : null;
  }

  /* ---------------- bookmarks ---------------- */
  async function toggleSave(id) {
    var item = S.items.find(function (i) { return i.id === id; });
    if (!item) return;
    if (!S.user) { needLogin('save books to your list'); return; }
    var was = S.saved.has(id);
    if (was) S.saved.delete(id); else S.saved.add(id);
    paintSaved();
    var r = was
      ? await sb.from('pdl_bookmarks').delete().eq('user_id', S.user.id).eq('resource_id', id)
      : await sb.from('pdl_bookmarks').insert({ user_id: S.user.id, resource_id: id });
    if (r.error && !(r.error.code === '23505')) {
      if (was) S.saved.add(id); else S.saved.delete(id);
      paintSaved();
      toast('Couldn\u2019t update your list. Please try again.');
      return;
    }
    toast(was ? 'Removed from your list' : 'Saved to your list');
    if (S.view === 'saved') render();
    else $('pdStatSaved').textContent = S.saved.size;
  }
  function paintSaved() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-save]'), function (b) {
      var on = S.saved.has(b.getAttribute('data-save'));
      b.setAttribute('aria-pressed', String(on));
      var i = b.querySelector('i'); if (i) i.className = (on ? 'fas' : 'far') + ' fa-bookmark';
    });
    var ds = $('pdDetailSave'), rs = $('pdReaderSave');
    var id = S.openId;
    var on2 = id && S.saved.has(id);
    ds.setAttribute('aria-pressed', String(!!on2));
    ds.querySelector('i').className = (on2 ? 'fas' : 'far') + ' fa-bookmark';
    ds.querySelector('span').textContent = on2 ? 'Saved' : 'Save';
    rs.setAttribute('aria-pressed', String(!!on2));
    rs.querySelector('i').className = (on2 ? 'fas' : 'far') + ' fa-bookmark';
    $('pdStatSaved').textContent = S.saved.size;
  }

  /* ---------------- progress ---------------- */
  var progTimer = null, progPending = null;
  function saveProgress(item, page, total, now) {
    var percent = total ? Math.min(100, Math.round((page / total) * 10000) / 100) : 0;
    var rec = { resource_id: item.id, last_page: page, total_pages: total, percent: percent, updated_at: new Date().toISOString(), completed_at: total && page >= total ? new Date().toISOString() : null };
    S.progress.set(item.id, rec);
    progPending = { item: item, rec: rec };
    clearTimeout(progTimer);
    if (now) return flushProgress();
    progTimer = setTimeout(flushProgress, 1200);
  }
  async function flushProgress() {
    clearTimeout(progTimer);
    if (!progPending) return;
    var p = progPending; progPending = null;
    if (!S.user) {
      try {
        var o = JSON.parse(ls(true, LS_PROGRESS) || '{}');
        o[p.item.id] = p.rec;
        ls(false, LS_PROGRESS, JSON.stringify(o));
      } catch (e) { /* storage unavailable */ }
      return;
    }
    var row = { user_id: S.user.id, resource_id: p.item.id, last_page: p.rec.last_page, total_pages: p.rec.total_pages, percent: p.rec.percent, completed_at: p.rec.completed_at, updated_at: p.rec.updated_at };
    try { await sb.from('pdl_reading_progress').upsert(row, { onConflict: 'user_id,resource_id' }); } catch (e) { /* progress is best-effort */ }
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flushProgress(); });
  window.addEventListener('pagehide', flushProgress);

  /* ---------------- modal plumbing ---------------- */
  function focusables(root) {
    return Array.prototype.filter.call(root.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
      function (n) { return n.offsetParent !== null || n === document.activeElement; });
  }
  function trapTab(e, root) {
    if (e.key !== 'Tab') return;
    var f = focusables(root); if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function lock(on) { document.body.classList.toggle('pd-lock', !!on); }
  function anyOverlayOpen() { return !$('pdDetail').hidden || !$('pdReader').hidden || !$('pdManage').hidden; }

  /* ---------------- detail ---------------- */
  function openDetail(id, fromUrl) {
    var item = S.items.find(function (i) { return i.id === id || i.slug === id; });
    if (!item || !isLive(item)) { if (fromUrl) { replaceFilters(); history.replaceState(history.state, '', buildUrl()); toast('That title is no longer available.'); } return; }
    if ($('pdDetail').hidden) S.lastFocus = document.activeElement;
    S.openId = item.id;
    var c = catOf(item), pr = progressOf(item);
    $('pdDetailCover').innerHTML = coverHTML(item);
    $('pdDetailCat').textContent = c ? c.name : 'Personal development';
    $('pdDetailTitle').textContent = item.title;
    $('pdDetailAuthor').textContent = item.author ? 'by ' + item.author : '';
    var meta = [];
    if (item.reading_minutes) meta.push('<li><i class="far fa-clock" aria-hidden="true"></i>' + esc(mins(item.reading_minutes)) + ' read</li>');
    if (item.page_count) meta.push('<li><i class="far fa-file-lines" aria-hidden="true"></i>' + item.page_count + ' pages</li>');
    if (item.view_count > 0) meta.push('<li><i class="far fa-eye" aria-hidden="true"></i>' + item.view_count.toLocaleString('en-NG') + ' reads</li>');
    if (item.status === 'draft') meta.push('<li><i class="fas fa-eye-slash" aria-hidden="true"></i>Draft</li>');
    $('pdDetailMeta').innerHTML = meta.join('');
    var paras = (item.description || item.summary || 'No description yet.').split(/\n{2,}/);
    $('pdDetailText').innerHTML = paras.map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
    $('pdDetailTags').innerHTML = (item.tags || []).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('');

    paintReadButton(item);

    paintSaved();
    $('pdDetail').hidden = false; lock(true);
    if (!fromUrl && !S.detailPushed) { history.pushState({ pdl: 1 }, '', buildUrl({ book: key(item) })); S.detailPushed = true; }
    else if (fromUrl) history.replaceState({ pdl: 1 }, '', buildUrl({ book: key(item) }));
    document.title = item.title + ' | Personal Development Library | Ace Varsity';
    setTimeout(function () { var p = $('pdDetail').querySelector('.pd-modal__panel'); if (p) p.focus(); }, 30);
  }
  function paintReadButton(item) {
    var pr = progressOf(item);
    var btn = $('pdDetailRead'), label = btn.querySelector('span'), ic = btn.querySelector('i');
    if (!item.pdf_path && item.external_url) { label.textContent = 'Open link'; ic.className = 'fas fa-arrow-up-right-from-square'; }
    else if (pr && pr.percent >= 100) { label.textContent = 'Read again'; ic.className = 'fas fa-rotate-right'; }
    else if (pr && pr.last_page > 1) { label.textContent = 'Continue from page ' + pr.last_page; ic.className = 'fas fa-book-open-reader'; }
    else { label.textContent = 'Start reading'; ic.className = 'fas fa-book-open'; }
  }
  function hideDetailUI() {
    $('pdDetail').hidden = true;
    S.openId = $('pdReader').hidden ? null : S.openId;
    if ($('pdReader').hidden && $('pdManage').hidden) lock(false);
    document.title = 'Personal Development Library - Books & Guides for Students | Ace Varsity';
    if (S.lastFocus && S.lastFocus.focus && document.contains(S.lastFocus)) S.lastFocus.focus();
  }
  function closeDetail() {
    if ($('pdDetail').hidden) return;
    if (S.detailPushed) { S.detailPushed = false; hideDetailUI(); history.back(); }
    else { hideDetailUI(); history.replaceState(history.state, '', buildUrl()); }
  }

  /* ---------------- reader ---------------- */
  var R = { token: 0, item: null, pdf: null, loading: null, page: 1, total: 0, z: 1, busy: false, pending: false, task: null, opener: null };

  function applyPaper(p) {
    $('pdReader').setAttribute('data-paper', p);
    ls(false, LS_PAPER, p);
  }
  function startReader(item) {
    if (!item.pdf_path) {
      if (item.external_url) { window.open(item.external_url, '_blank', 'noopener'); countView(item); }
      else toast('This title has no readable file yet.');
      return;
    }
    openReader(item);
  }
  function countView(item) {
    var k = 'avPdlSeen:' + item.id;
    try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch (e) { /* ignore */ }
    sb.rpc('pdl_record_view', { p_resource: item.id }).then(function () {}, function () {});
  }
  async function openReader(item) {
    var token = ++R.token;
    R.item = item; R.pdf = null; R.page = 1; R.total = 0; R.z = 1;
    S.openId = item.id;
    R.opener = document.activeElement;
    var saved = ls(true, LS_PAPER);
    applyPaper(saved || (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'));

    $('pdReaderTitle').textContent = item.title;
    $('pdReaderSub').textContent = item.author || '';
    var url = publicUrl(item.pdf_path);
    var dl = $('pdReaderDownload'); dl.href = url; dl.setAttribute('download', slugify(item.title) + '.pdf');
    $('pdReaderLoading').hidden = false; $('pdReaderError').hidden = true; $('pdPageWrap').hidden = true;
    $('pdReaderFill').style.width = '0%';
    $('pdPageTotal').textContent = '–'; $('pdPageInput').value = 1;
    updateZoomLabel();
    $('pdReader').hidden = false; lock(true);
    $('pdFullscreen').hidden = !$('pdReader').requestFullscreen;
    paintSaved();
    if (!S.readerPushed) { history.pushState({ pdl: 1 }, '', buildUrl({ book: key(item), read: 1 })); S.readerPushed = true; }
    $('pdStage').focus({ preventScroll: true });
    countView(item);

    var lib = await wait(function () { return window.pdfjsLib; }, 10000);
    if (token !== R.token) return;
    if (!lib) return readerError('The reader could not be loaded. Check your connection and try again.', url);
    lib.GlobalWorkerOptions.workerSrc = WORKER;
    try {
      var task = lib.getDocument({ url: url });
      R.loading = task;
      var pdf = await task.promise;
      if (token !== R.token) { release(task, pdf); return; }
      R.pdf = pdf; R.total = pdf.numPages;
      var pr = progressOf(item);
      var start = pr && pr.last_page > 0 && pr.percent < 100 ? Math.min(pr.last_page, R.total) : 1;
      R.page = start;
      $('pdPageTotal').textContent = R.total;
      $('pdPageInput').max = R.total;
      $('pdReaderLoading').hidden = true; $('pdPageWrap').hidden = false;
      if (start > 1) toast('Resumed at page ' + start);
      if (!item.page_count || item.page_count !== R.total) item.page_count = item.page_count || R.total;
      await renderPage();
    } catch (err) {
      if (token !== R.token) return;
      readerError('We couldn\u2019t open this file. It may be missing or damaged.', url);
    }
  }
  function readerError(msg, url) {
    $('pdReaderLoading').hidden = true; $('pdPageWrap').hidden = true; $('pdReaderError').hidden = false;
    $('pdReaderErrorMsg').textContent = msg;
    var a = $('pdReaderErrorLink'); a.hidden = !url; if (url) a.href = url;
  }
  async function renderPage() {
    if (!R.pdf) return;
    if (R.busy) { R.pending = true; return; }
    R.busy = true;
    var token = R.token;
    try {
      do {
        R.pending = false;
        var page = await R.pdf.getPage(R.page);
        if (token !== R.token) return;
        var stage = $('pdStage');
        var avail = Math.max(240, stage.clientWidth - (window.innerWidth < 600 ? 16 : 32));
        var base = page.getViewport({ scale: 1 });
        var fit = Math.min(avail, 960) / base.width;
        var css = fit * ZOOMS[R.z];
        var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        var vp = page.getViewport({ scale: css * dpr });
        var canvas = $('pdCanvas');
        canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
        canvas.style.width = Math.floor(vp.width / dpr) + 'px'; canvas.style.height = Math.floor(vp.height / dpr) + 'px';
        R.task = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
        await R.task.promise;
        if (token !== R.token) return;
      } while (R.pending);
    } catch (e) {
      if (!(e && e.name === 'RenderingCancelledException')) { /* leave the previous page visible */ }
    } finally { R.busy = false; }
    $('pdPageInput').value = R.page;
    $('pdPrev').disabled = R.page <= 1; $('pdNext').disabled = R.page >= R.total;
    $('pdReaderFill').style.width = (R.total ? (R.page / R.total) * 100 : 0) + '%';
  }
  function goPage(n, now) {
    if (!R.pdf) return;
    n = Math.max(1, Math.min(R.total, Math.round(n) || 1));
    if (n === R.page && !now) { $('pdPageInput').value = R.page; return; }
    R.page = n;
    $('pdStage').scrollTop = 0;
    renderPage();
    saveProgress(R.item, R.page, R.total, false);
  }
  function updateZoomLabel() {
    var z = ZOOMS[R.z];
    $('pdZoomFit').textContent = z === 1 ? 'Fit' : Math.round(z * 100) + '%';
    $('pdZoomOut').disabled = R.z <= 0; $('pdZoomIn').disabled = R.z >= ZOOMS.length - 1;
  }
  function zoom(delta) {
    var n = delta === 0 ? 1 : Math.max(0, Math.min(ZOOMS.length - 1, R.z + delta));
    if (n === R.z) return;
    R.z = n; updateZoomLabel(); renderPage();
  }
  function hideReaderUI() {
    R.token++;
    if (R.task) { try { R.task.cancel(); } catch (e) { /* ignore */ } }
    if (R.pdf || R.loading) release(R.loading, R.pdf);
    R.pdf = null; R.loading = null; R.busy = false; R.pending = false;
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
    $('pdReader').hidden = true;
    if ($('pdDetail').hidden) { S.openId = null; if ($('pdManage').hidden) lock(false); }
    flushProgress();
    render();
    if (!$('pdDetail').hidden && S.openId) { var cur = S.items.find(function (i) { return i.id === S.openId; }); if (cur) paintReadButton(cur); }
    if (R.opener && R.opener.focus && document.contains(R.opener)) R.opener.focus();
  }
  function closeReader() {
    if ($('pdReader').hidden) return;
    if (R.pdf && R.item) saveProgress(R.item, R.page, R.total, true);
    if (S.readerPushed) { S.readerPushed = false; hideReaderUI(); history.back(); }
    else { hideReaderUI(); history.replaceState(history.state, '', buildUrl(S.openId ? { book: key(R.item) } : null)); }
  }

  /* ---------------- manage (staff) ---------------- */
  var M = { editing: null };
  function showMsg(id, text, kind) {
    var el = $(id); el.textContent = text || ''; el.className = 'pd-form__msg' + (kind ? ' is-' + kind : '');
  }
  async function openManage() {
    if (!S.staff) return;
    S.lastFocus = document.activeElement;
    $('pdManage').hidden = false; lock(true);
    await loadAllForStaff();
    renderManage();
    setTimeout(function () { $('pdManage').querySelector('.pd-modal__panel').focus(); }, 30);
  }
  function closeManage() {
    if ($('pdManage').hidden) return;
    $('pdManage').hidden = true;
    $('pdResForm').hidden = true;
    if ($('pdDetail').hidden && $('pdReader').hidden) lock(false);
    loadLibrary().then(function () { render(); }).catch(function () {});
    if (S.lastFocus && S.lastFocus.focus) S.lastFocus.focus();
  }
  function renderManage() {
    var rows = S.items.slice().sort(function (a, b) { return new Date(b.updated_at) - new Date(a.updated_at); });
    $('pdResList').innerHTML = rows.length ? rows.map(function (i) {
      return '<div class="pd-mrow"><div class="pd-mrow__main"><strong>' + esc(i.title) + '</strong><small>' + esc(i.author || 'Unknown author') + '<span class="pd-status pd-status--' + esc(i.status) + '">' + esc(i.status) + '</span></small></div>' +
        '<button type="button" class="pd-btn pd-btn--ghost" data-m="toggle" data-id="' + esc(i.id) + '">' + (i.status === 'published' ? 'Unpublish' : 'Publish') + '</button>' +
        '<button type="button" class="pd-btn pd-btn--ghost" data-m="edit" data-id="' + esc(i.id) + '">Edit</button>' +
        '<button type="button" class="pd-btn pd-btn--danger" data-m="del" data-id="' + esc(i.id) + '" aria-label="Delete ' + esc(i.title) + '"><i class="fas fa-trash" aria-hidden="true"></i></button></div>';
    }).join('') : '<p class="pd-count">No titles yet. Use &ldquo;Add title&rdquo; to create the first one.</p>';
    $('pdCatList').innerHTML = S.cats.length ? S.cats.map(function (c) {
      return '<div class="pd-mrow"><div class="pd-mrow__main"><strong><i class="fas ' + icon(c.icon) + '" aria-hidden="true"></i> ' + esc(c.name) + '</strong><small>/' + esc(c.slug) + ' &middot; order ' + c.sort_order + '</small></div>' +
        '<button type="button" class="pd-btn pd-btn--ghost" data-c="edit" data-id="' + esc(c.id) + '">Edit</button>' +
        '<button type="button" class="pd-btn pd-btn--danger" data-c="del" data-id="' + esc(c.id) + '" aria-label="Delete ' + esc(c.name) + '"><i class="fas fa-trash" aria-hidden="true"></i></button></div>';
    }).join('') : '<p class="pd-count">No topics yet.</p>';
    var sel = $('fCategory');
    sel.innerHTML = '<option value="">No topic</option>' + S.cats.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>'; }).join('');
  }
  function openResForm(item) {
    M.editing = item || null;
    var f = $('pdResForm'); f.reset(); showMsg('pdFormMsg', '');
    $('pdFormTitle').textContent = item ? 'Edit title' : 'Add title';
    $('fPdfHint').textContent = item && item.pdf_path ? '(a file is attached; choose another to replace it. Max 50 MB)' : '(max 50 MB)';
    if (item) {
      $('fTitle').value = item.title || ''; $('fAuthor').value = item.author || ''; $('fCategory').value = item.category_id || '';
      $('fSummary').value = item.summary || ''; $('fDescription').value = item.description || ''; $('fTags').value = (item.tags || []).join(', ');
      $('fStatus').value = item.status; $('fPages').value = item.page_count || ''; $('fMinutes').value = item.reading_minutes || '';
      $('fExternal').value = item.external_url || ''; $('fFeatured').checked = !!item.is_featured;
    } else { $('fStatus').value = 'draft'; }
    f.hidden = false; f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('fTitle').focus({ preventScroll: true });
  }
  function cleanTags(v) {
    var seen = {}, out = [];
    String(v || '').split(',').forEach(function (t) {
      t = t.trim().toLowerCase().slice(0, 30);
      if (t && !seen[t] && out.length < 10) { seen[t] = 1; out.push(t); }
    });
    return out;
  }
  async function countPdfPages(file) {
    try {
      var lib = await wait(function () { return window.pdfjsLib; }, 4000);
      if (!lib) return null;
      lib.GlobalWorkerOptions.workerSrc = WORKER;
      var task = lib.getDocument({ data: await file.arrayBuffer() });
      var doc = await task.promise;
      var n = doc.numPages; release(task, doc); return n;
    } catch (e) { return null; }
  }
  async function saveResource(e) {
    e.preventDefault();
    var btn = $('pdFormSave');
    var title = $('fTitle').value.trim();
    var ext = $('fExternal').value.trim();
    var pdf = $('fPdf').files[0], cover = $('fCover').files[0];
    var cur = M.editing;
    if (!title) return showMsg('pdFormMsg', 'Please enter a title.', 'error');
    if (ext) { try { var u = new URL(ext); if (!/^https?:$/.test(u.protocol)) throw 0; } catch (x) { return showMsg('pdFormMsg', 'The external link must start with http:// or https://', 'error'); } }
    if (pdf && (pdf.type !== 'application/pdf' && !/\.pdf$/i.test(pdf.name))) return showMsg('pdFormMsg', 'The book file must be a PDF.', 'error');
    if (pdf && pdf.size > MAX_PDF) return showMsg('pdFormMsg', 'That PDF is larger than 50 MB. Please compress it first.', 'error');
    if (cover && !/^image\/(png|jpeg|webp)$/.test(cover.type)) return showMsg('pdFormMsg', 'The cover must be a PNG, JPG or WebP image.', 'error');
    if (cover && cover.size > MAX_COVER) return showMsg('pdFormMsg', 'The cover image is larger than 5 MB.', 'error');
    if (!pdf && !ext && !(cur && cur.pdf_path)) return showMsg('pdFormMsg', 'Add a PDF file or an external link.', 'error');

    btn.disabled = true; showMsg('pdFormMsg', 'Saving\u2026');
    var id = cur ? cur.id : uuid(), stamp = Date.now(), uploaded = [], oldToRemove = [];
    try {
      var pdfPath = cur ? cur.pdf_path : null, coverPath = cur ? cur.cover_path : null;
      var pages = parseInt($('fPages').value, 10) || null;
      if (pdf) {
        showMsg('pdFormMsg', 'Uploading PDF\u2026');
        var path = 'pdf/' + id + '-' + stamp + '.pdf';
        var up = await sb.storage.from(BUCKET).upload(path, pdf, { contentType: 'application/pdf', upsert: false });
        if (up.error) throw up.error;
        uploaded.push(path); if (pdfPath) oldToRemove.push(pdfPath); pdfPath = path;
        if (!pages) { pages = await countPdfPages(pdf); }
      }
      if (cover) {
        showMsg('pdFormMsg', 'Uploading cover\u2026');
        var ex = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[cover.type];
        var cpath = 'cover/' + id + '-' + stamp + '.' + ex;
        var cu = await sb.storage.from(BUCKET).upload(cpath, cover, { contentType: cover.type, upsert: false });
        if (cu.error) throw cu.error;
        uploaded.push(cpath); if (coverPath) oldToRemove.push(coverPath); coverPath = cpath;
      }
      var minutes = parseInt($('fMinutes').value, 10) || (pages ? Math.max(1, Math.round(pages * 2)) : null);
      var row = {
        title: title, author: $('fAuthor').value.trim() || null, category_id: $('fCategory').value || null,
        summary: $('fSummary').value.trim() || null, description: $('fDescription').value.trim() || null,
        tags: cleanTags($('fTags').value), status: $('fStatus').value, page_count: pages, reading_minutes: minutes,
        external_url: ext || null, is_featured: $('fFeatured').checked, pdf_path: pdfPath, cover_path: coverPath
      };
      var r;
      if (cur) r = await sb.from('pdl_resources').update(row).eq('id', id);
      else {
        row.id = id; row.created_by = S.user.id;
        row.slug = (slugify(title) || 'title') + '-' + id.slice(0, 6);
        r = await sb.from('pdl_resources').insert(row);
      }
      if (r.error) throw r.error;
      if (oldToRemove.length) sb.storage.from(BUCKET).remove(oldToRemove).then(function () {}, function () {});
      await loadAllForStaff(); renderManage(); render();
      $('pdResForm').hidden = true; M.editing = null;
      toast(cur ? 'Title updated' : 'Title added');
    } catch (err) {
      if (uploaded.length) sb.storage.from(BUCKET).remove(uploaded).then(function () {}, function () {});
      var m = err && err.message ? err.message : 'Something went wrong.';
      if (/row-level security|permission|not authorized/i.test(m)) m = 'You don\u2019t have permission to do that. Staff accounts only.';
      showMsg('pdFormMsg', m, 'error');
    } finally { btn.disabled = false; }
  }
  async function manageAction(act, id) {
    var item = S.items.find(function (i) { return i.id === id; });
    if (!item) return;
    if (act === 'edit') return openResForm(item);
    if (act === 'toggle') {
      var next = item.status === 'published' ? 'draft' : 'published';
      var r = await sb.from('pdl_resources').update({ status: next }).eq('id', id);
      if (r.error) return toast('Couldn\u2019t change the status.');
      item.status = next; renderManage(); render(); toast(next === 'published' ? 'Published' : 'Moved to draft');
    }
    if (act === 'del') {
      if (!window.confirm('Delete \u201c' + item.title + '\u201d? This also removes its files and cannot be undone.')) return;
      var d = await sb.from('pdl_resources').delete().eq('id', id);
      if (d.error) return toast('Couldn\u2019t delete that title.');
      var files = [item.pdf_path, item.cover_path].filter(Boolean);
      if (files.length) sb.storage.from(BUCKET).remove(files).then(function () {}, function () {});
      S.items = S.items.filter(function (i) { return i.id !== id; });
      S.saved.delete(id); S.progress.delete(id);
      renderManage(); render(); toast('Title deleted');
    }
  }

  var CM = { editing: null };
  function openCatForm(c) {
    CM.editing = c || null;
    $('cName').value = c ? c.name : ''; $('cSlug').value = c ? c.slug : ''; $('cIcon').value = c ? c.icon : 'fa-book-open';
    $('cOrder').value = c ? c.sort_order : (S.cats.length + 1) * 10; $('cDesc').value = c ? (c.description || '') : '';
    $('pdCatFormTitle').textContent = c ? 'Edit topic' : 'Add topic';
    $('pdCatCancel').hidden = !c; showMsg('pdCatMsg', '');
    $('cName').focus();
  }
  async function saveCat(e) {
    e.preventDefault();
    var name = $('cName').value.trim();
    if (!name) return showMsg('pdCatMsg', 'Please enter a name.', 'error');
    var slug = slugify($('cSlug').value || name);
    if (!slug) return showMsg('pdCatMsg', 'Link name needs letters or numbers.', 'error');
    var ic = icon($('cIcon').value.trim());
    var row = { name: name, slug: slug, icon: ic, sort_order: parseInt($('cOrder').value, 10) || 0, description: $('cDesc').value.trim() || null };
    var btn = $('pdCatSave'); btn.disabled = true; showMsg('pdCatMsg', 'Saving\u2026');
    var r = CM.editing ? await sb.from('pdl_categories').update(row).eq('id', CM.editing.id) : await sb.from('pdl_categories').insert(row);
    btn.disabled = false;
    if (r.error) return showMsg('pdCatMsg', r.error.code === '23505' ? 'That link name is already used.' : (r.error.message || 'Could not save.'), 'error');
    var c = await sb.from('pdl_categories').select('*').order('sort_order').order('name');
    if (!c.error) S.cats = c.data || [];
    openCatForm(null); renderManage(); render(); showMsg('pdCatMsg', 'Saved.', 'ok');
  }
  async function catAction(act, id) {
    var c = S.cats.find(function (x) { return x.id === id; });
    if (!c) return;
    if (act === 'edit') return openCatForm(c);
    if (!window.confirm('Delete the topic \u201c' + c.name + '\u201d? Its titles stay in the library without a topic.')) return;
    var d = await sb.from('pdl_categories').delete().eq('id', id);
    if (d.error) return toast('Couldn\u2019t delete that topic.');
    S.cats = S.cats.filter(function (x) { return x.id !== id; });
    S.items.forEach(function (i) { if (i.category_id === id) i.category_id = null; });
    if (S.cat === c.slug) S.cat = 'all';
    renderManage(); render(); toast('Topic deleted');
  }

  /* ---------------- events ---------------- */
  function bind() {
    var searchTimer;
    $('pdSearch').addEventListener('input', function (e) {
      clearTimeout(searchTimer);
      var v = e.target.value;
      searchTimer = setTimeout(function () { S.q = v.trim(); replaceFilters(); render(); }, 150);
      $('pdSearchClear').hidden = !v;
    });
    $('pdSearchClear').addEventListener('click', function () { $('pdSearch').value = ''; S.q = ''; replaceFilters(); render(); $('pdSearch').focus(); });
    $('pdSort').addEventListener('change', function (e) { S.sort = e.target.value; render(); });
    $('pdCats').addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]'); if (!b) return;
      S.cat = b.getAttribute('data-cat'); replaceFilters(); render();
    });
    $('pdView').addEventListener('click', function (e) {
      var b = e.target.closest('[data-view]'); if (!b) return;
      S.view = b.getAttribute('data-view'); render();
    });
    $('pdReset').addEventListener('click', resetFilters);
    $('pdManageBtn').addEventListener('click', openManage);

    document.addEventListener('click', function (e) {
      var save = e.target.closest('[data-save]');
      if (save) { e.preventDefault(); toggleSave(save.getAttribute('data-save')); return; }
      var open = e.target.closest('[data-open]');
      if (open) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault(); openDetail(open.getAttribute('data-open')); return;
      }
      var act = e.target.closest('[data-act]');
      if (act) {
        var a = act.getAttribute('data-act');
        if (a === 'reset') resetFilters();
        if (a === 'manage') openManage().then(function () { openResForm(null); });
      }
    });

    // detail
    $('pdDetail').addEventListener('click', function (e) { if (e.target.closest('[data-close]')) closeDetail(); });
    $('pdDetailSave').addEventListener('click', function () { toggleSave(S.openId); });
    $('pdDetailRead').addEventListener('click', function () {
      var item = S.items.find(function (i) { return i.id === S.openId; });
      if (item) startReader(item);
    });
    $('pdDetailShare').addEventListener('click', function () {
      var item = S.items.find(function (i) { return i.id === S.openId; }); if (!item) return;
      var url = location.origin + location.pathname + '?book=' + encodeURIComponent(key(item));
      if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) { navigator.share({ title: item.title, url: url }).catch(function () {}); return; }
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(function () { toast('Link copied'); }, function () { toast(url); });
      else toast(url);
    });

    // reader
    $('pdReaderClose').addEventListener('click', closeReader);
    $('pdPrev').addEventListener('click', function () { goPage(R.page - 1); });
    $('pdNext').addEventListener('click', function () { goPage(R.page + 1); });
    $('pdPageInput').addEventListener('change', function (e) { goPage(parseInt(e.target.value, 10)); });
    $('pdPageInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); goPage(parseInt(e.target.value, 10)); $('pdStage').focus(); } });
    $('pdZoomIn').addEventListener('click', function () { zoom(1); });
    $('pdZoomOut').addEventListener('click', function () { zoom(-1); });
    $('pdZoomFit').addEventListener('click', function () { zoom(0); });
    $('pdReaderSave').addEventListener('click', function () { toggleSave(S.openId); });
    $('pdPaper').addEventListener('click', function () {
      var order = ['light', 'sepia', 'dark'], cur = $('pdReader').getAttribute('data-paper');
      applyPaper(order[(order.indexOf(cur) + 1) % order.length]);
    });
    $('pdFullscreen').addEventListener('click', function () {
      if (document.fullscreenElement) document.exitFullscreen(); else $('pdReader').requestFullscreen().catch(function () {});
    });
    var tx = 0, ty = 0;
    $('pdStage').addEventListener('touchstart', function (e) { if (e.touches.length === 1) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; } }, { passive: true });
    $('pdStage').addEventListener('touchend', function (e) {
      if (R.z > 1 || !e.changedTouches.length) return;
      var dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
      if (Math.abs(dx) > 70 && Math.abs(dy) < 50) goPage(R.page + (dx < 0 ? 1 : -1));
    }, { passive: true });
    var rs;
    window.addEventListener('resize', function () { clearTimeout(rs); rs = setTimeout(function () { if (!$('pdReader').hidden) renderPage(); }, 200); });

    // keyboard
    document.addEventListener('keydown', function (e) {
      var reader = !$('pdReader').hidden, detail = !$('pdDetail').hidden, manage = !$('pdManage').hidden;
      if (reader) {
        trapTab(e, $('pdReader'));
        if (e.key === 'Escape' && !document.fullscreenElement) { closeReader(); return; }
        var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
        if (typing) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey && e.target.id !== 'pdStage')) { e.preventDefault(); goPage(R.page + 1); }
        else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goPage(R.page - 1); }
        else if (e.key === 'Home') { e.preventDefault(); goPage(1); }
        else if (e.key === 'End') { e.preventDefault(); goPage(R.total); }
        else if (e.key === '+' || e.key === '=') zoom(1);
        else if (e.key === '-') zoom(-1);
        else if (e.key === '0') zoom(0);
        return;
      }
      if (manage) { trapTab(e, $('pdManage')); if (e.key === 'Escape') closeManage(); return; }
      if (detail) { trapTab(e, $('pdDetail')); if (e.key === 'Escape') closeDetail(); }
    });

    // manage
    $('pdManage').addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) return closeManage();
      var m = e.target.closest('[data-m]'); if (m) return manageAction(m.getAttribute('data-m'), m.getAttribute('data-id'));
      var c = e.target.closest('[data-c]'); if (c) return catAction(c.getAttribute('data-c'), c.getAttribute('data-id'));
    });
    $('tabRes').addEventListener('click', function () { setTab('res'); });
    $('tabCat').addEventListener('click', function () { setTab('cat'); });
    $('pdNewRes').addEventListener('click', function () { openResForm(null); });
    $('pdFormCancel').addEventListener('click', function () { $('pdResForm').hidden = true; M.editing = null; });
    $('pdResForm').addEventListener('submit', saveResource);
    $('pdCatForm').addEventListener('submit', saveCat);
    $('pdCatCancel').addEventListener('click', function () { openCatForm(null); });
    $('fPdf').addEventListener('change', async function (e) {
      var f = e.target.files[0]; if (!f || $('fPages').value) return;
      var n = await countPdfPages(f);
      if (n) { $('fPages').value = n; if (!$('fMinutes').value) $('fMinutes').value = Math.max(1, n * 2); }
    });

    window.addEventListener('popstate', syncFromUrl);
    if (sb && sb.auth && sb.auth.onAuthStateChange) {
      sb.auth.onAuthStateChange(function (event, session) {
        var uid = session && session.user ? session.user.id : null;
        if ((S.user ? S.user.id : null) === uid) return;
        S.user = session ? session.user : null;
        setTimeout(function () { loadUserData().then(function () { render(); }); }, 0);
      });
    }
  }
  function setTab(which) {
    var res = which === 'res';
    $('tabRes').setAttribute('aria-selected', String(res)); $('tabCat').setAttribute('aria-selected', String(!res));
    $('panelRes').hidden = !res; $('panelCat').hidden = res;
    if (!res) openCatForm(null);
  }
  function resetFilters() {
    S.q = ''; S.cat = 'all'; S.view = 'all'; $('pdSearch').value = '';
    replaceFilters(); render();
  }
  function syncFromUrl() {
    var p = new URLSearchParams(location.search);
    var book = p.get('book'), read = p.get('read');
    if (!read && !$('pdReader').hidden) { S.readerPushed = false; if (R.pdf && R.item) saveProgress(R.item, R.page, R.total, true); hideReaderUI(); }
    if (!book && !$('pdDetail').hidden) { S.detailPushed = false; hideDetailUI(); }
    if (book && $('pdDetail').hidden && $('pdReader').hidden) openDetail(book, true);
    if (book && read && $('pdReader').hidden) {
      var item = S.items.find(function (i) { return i.id === book || i.slug === book; });
      if (item && item.pdf_path) { S.readerPushed = false; openReader(item); }
    }
  }

  /* ---------------- boot ---------------- */
  function showLoadError(err) {
    $('pdGrid').setAttribute('aria-busy', 'false'); $('pdGrid').hidden = true;
    $('pdCount').textContent = '';
    var st = $('pdState'); st.hidden = false;
    var missing = isMissingTable(err);
    st.innerHTML = '<i class="fas fa-triangle-exclamation" aria-hidden="true"></i><h3>' + (missing ? 'The library isn\u2019t set up yet' : 'We couldn\u2019t load the library') + '</h3>' +
      '<p>' + (missing ? 'An administrator needs to run the library migration (docs/migrations/006_personal_development_library.sql) in Supabase.' : 'Check your connection and try again.') + '</p>' +
      '<button type="button" class="pd-btn pd-btn--primary" id="pdRetry"><i class="fas fa-rotate-right" aria-hidden="true"></i> Try again</button>';
    $('pdRetry').addEventListener('click', function () { location.reload(); });
  }
  function skeletons() {
    $('pdGrid').innerHTML = new Array(8).join('<div class="pd-skel" aria-hidden="true"></div>') + '<div class="pd-skel" aria-hidden="true"></div>';
  }
  async function boot() {
    skeletons();
    try { await window.supabaseReady; sb = window.supabase; }
    catch (e) { return showLoadError(e); }
    var p = new URLSearchParams(location.search);
    S.q = (p.get('q') || '').slice(0, 100); S.cat = p.get('cat') || 'all';
    $('pdSearch').value = S.q;
    bind();
    try {
      await refreshSession();
      await Promise.all([loadLibrary(), loadUserData()]);
    } catch (err) { return showLoadError(err); }
    if (S.staff) await loadAllForStaff();
    if (S.cat !== 'all' && !S.cats.some(function (c) { return c.slug === S.cat; })) S.cat = 'all';
    render();
    renderManage();
    var book = p.get('book');
    if (book) {
      openDetail(book, true);
      if (p.get('read')) { var it = S.items.find(function (i) { return i.id === book || i.slug === book; }); if (it && it.pdf_path) openReader(it); }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
