/* ============================================================
   Ace Articles — shared client library  (window.AceArticles)
   Requires: js/core/supabase-config.js + js/core/auth.js first.
   No frameworks. Everything user-supplied is escaped or sanitised.
   ============================================================ */
(function () {
  'use strict';
  if (window.AceArticles) return;

  var SITE = 'https://acevarsity.com.ng';
  var IMG_BUCKET = 'article-images';
  var RESERVED = ['write', 'dashboard', 'search', 'topic', 'author', 'saved', 'moderation', 'new', 'edit', 'index', 'read'];

  /* URL style for articles, topics and authors.
     'query' (default) works on plain static hosting:   /articles/read?s=<slug>
     'path'  gives pretty URLs:                          /articles/<slug>
     Use 'path' ONLY after the host rewrites /articles/<slug> to articles/read.html (needs a Worker; see docs/ACE_ARTICLES.md). */
  var URL_MODE = 'query';

  /* Curated, approved fonts only (no uploads, no arbitrary URLs). */
  var FONTS = [
    { id: 'inter',      label: 'Inter',          group: 'Sans-serif', css: "'Inter', system-ui, sans-serif" },
    { id: 'poppins',    label: 'Poppins',        group: 'Sans-serif', css: "'Poppins', system-ui, sans-serif" },
    { id: 'lora',       label: 'Lora',           group: 'Serif',      css: "'Lora', Georgia, serif" },
    { id: 'merriweather', label: 'Merriweather', group: 'Serif',      css: "'Merriweather', Georgia, serif" },
    { id: 'georgia',    label: 'Georgia',        group: 'Serif',      css: "Georgia, 'Times New Roman', serif" },
    { id: 'jetbrains',  label: 'JetBrains Mono', group: 'Monospace',  css: "'JetBrains Mono', ui-monospace, Consolas, monospace" }
  ];

  var $ = function (id) { return document.getElementById(id); };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) {                       // https or same-site relative only
    u = String(u || '');
    return (/^https:\/\//i.test(u) || /^\/(?!\/)/.test(u)) ? u : '';
  }
  function hash(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }
  function store(op, key, val) {
    try {
      if (op === 'get') return localStorage.getItem(key);
      if (op === 'set') localStorage.setItem(key, val);
      if (op === 'del') localStorage.removeItem(key);
    } catch (e) { /* private mode */ }
    return null;
  }

  /* ---------------- dates ---------------- */
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function timeAgo(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var s = Math.max(1, Math.floor((Date.now() - d.getTime()) / 1000));
    if (s < 60) return 'just now';
    var m = Math.floor(s / 60); if (m < 60) return m + ' min ago';
    var h = Math.floor(m / 60); if (h < 24) return h + ' hr ago';
    var dd = Math.floor(h / 24); if (dd < 7) return dd + (dd === 1 ? ' day ago' : ' days ago');
    return fmtDate(iso);
  }
  function compact(n) {
    n = Number(n) || 0;
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
    return String(n);
  }

  /* ---------------- hashtags ---------------- */
  function tagKey(s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); }
  function cleanTag(s) {
    return String(s || '').replace(/^[#\s]+/, '').replace(/[^\p{L}\p{N} \-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  }
  function tagLabel(name) {                   // "corporate law" -> #CorporateLaw
    return '#' + String(name || '').split(/[\s-]+/).filter(Boolean).map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join('');
  }
  function tagUrl(slug) { return URL_MODE === 'path' ? '/articles/topic/' + encodeURIComponent(slug) : '/articles/topic?t=' + encodeURIComponent(slug); }
  function tagsHTML(tags, max) {
    tags = Array.isArray(tags) ? tags : [];
    return tags.slice(0, max || 5).map(function (t) {
      return '<a class="ar-tag" href="' + esc(tagUrl(t.slug)) + '">' + esc(tagLabel(t.name)) + '</a>';
    }).join('');
  }

  /* ---------------- urls ---------------- */
  function articleUrl(slug) { return URL_MODE === 'path' ? '/articles/' + encodeURIComponent(slug) : '/articles/read?s=' + encodeURIComponent(slug); }
  function authorUrl(row) {
    var ref = encodeURIComponent(row.author_username || row.username || row.author_id || row.id);
    return URL_MODE === 'path' ? '/articles/author/' + ref : '/articles/author?u=' + ref;
  }
  // Works in both modes, so old shared links keep working if the mode is changed later.
  function routeParam(pathRe, key) {
    var q = new URLSearchParams(location.search).get(key);
    if (q) return q.trim();
    var m = location.pathname.replace(/\.html$/, '').match(pathRe);
    return m && !/^(read|topic|author)$/.test(m[1]) ? decodeURIComponent(m[1]) : '';
  }
  function slugFromPath() { return routeParam(/^\/articles\/([^\/]+)\/?$/, 's'); }

  /* ---------------- supabase ---------------- */
  var _sb = null, _user, _role;
  async function sb() {
    if (_sb) return _sb;
    try { await window.supabaseReady; } catch (e) { throw new Error('The service is unavailable. Please refresh and try again.'); }
    if (!window.supabase || typeof window.supabase.from !== 'function') throw new Error('The service is unavailable. Please refresh and try again.');
    _sb = window.supabase;
    return _sb;
  }
  async function user() {
    if (_user !== undefined) return _user;
    try {
      var r = await window.getCurrentUser();
      _user = (r && r.success && r.user) ? r.user : null;
    } catch (e) { _user = null; }
    return _user;
  }
  async function role() {
    if (_role !== undefined) return _role;
    var u = await user();
    _role = null;
    if (u) {
      try {
        var p = await window.getUserProfile(u.id);
        _role = (p && p.success && p.profile && p.profile.role) || 'student';
      } catch (e) { _role = 'student'; }
    }
    return _role;
  }
  async function isStaff() { var r = await role(); return r === 'super_admin' || r === 'admin' || r === 'moderator'; }
  async function rpc(name, args) {
    var c = await sb();
    var r = await c.rpc(name, args || {});
    if (r.error) throw r.error;
    return r.data;
  }
  function humanError(err, fallback) {
    var m = (err && err.message) || '';
    if (/jwt|not authenticated|log in/i.test(m)) return 'Please log in to continue.';
    if (/row-level security|permission denied|42501/i.test(m + (err && err.code))) return 'You do not have permission to do that.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Network problem. Check your connection and try again.';
    if (err && err.code === 'P0001' && m) return m;                       // our own readable rule messages
    if (/relation .* does not exist|function .* does not exist|Could not find the function/i.test(m)) return 'Ace Articles is not set up yet. (Run migration 007 in Supabase.)';
    return fallback || 'Something went wrong. Please try again.';
  }
  function loginUrl() {
    try { sessionStorage.setItem('redirectAfterLogin', location.pathname + location.search); } catch (e) { /* ignore */ }
    return '/pages/auth/login.html';
  }

  /* ---------------- toast ---------------- */
  function toast(msg, kind) {
    var host = $('arToastHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'arToastHost'; host.className = 'ar-toasts';
      host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    var t = document.createElement('div');
    t.className = 'ar-toast' + (kind ? ' is-' + kind : '');
    t.textContent = msg;
    host.appendChild(t);
    setTimeout(function () { t.classList.add('is-out'); }, 3600);
    setTimeout(function () { t.remove(); }, 4100);
  }

  /* ---------------- confirm dialog (replaces window.confirm) ---------------- */
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var wrap = document.createElement('div');
      wrap.className = 'ar-modal';
      wrap.innerHTML =
        '<div class="ar-modal__scrim"></div>' +
        '<div class="ar-modal__box" role="alertdialog" aria-modal="true" aria-labelledby="arCfT" aria-describedby="arCfB">' +
        '<h2 id="arCfT">' + esc(opts.title || 'Are you sure?') + '</h2>' +
        '<p id="arCfB">' + esc(opts.body || '') + '</p>' +
        (opts.input ? '<label class="ar-field"><span>' + esc(opts.input) + '</span><textarea id="arCfIn" rows="3" maxlength="500"></textarea></label>' : '') +
        '<div class="ar-modal__actions">' +
        '<button type="button" class="ar-btn ar-btn--ghost" data-x="no">' + esc(opts.cancel || 'Cancel') + '</button>' +
        '<button type="button" class="ar-btn ' + (opts.danger ? 'ar-btn--danger' : 'ar-btn--primary') + '" data-x="yes">' + esc(opts.confirm || 'Confirm') + '</button>' +
        '</div></div>';
      var prev = document.activeElement;
      document.body.appendChild(wrap);
      document.body.classList.add('ar-lock');
      var yes = wrap.querySelector('[data-x="yes"]'), no = wrap.querySelector('[data-x="no"]');
      (wrap.querySelector('#arCfIn') || no).focus();
      function done(v) {
        var val = wrap.querySelector('#arCfIn') ? wrap.querySelector('#arCfIn').value.trim() : '';
        wrap.remove(); document.body.classList.remove('ar-lock');
        document.removeEventListener('keydown', onKey, true);
        if (prev && prev.focus) prev.focus();
        resolve(opts.input ? { ok: !!v, value: val } : !!v);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); done(false); }
        if (e.key === 'Tab') {                                // focus trap
          var f = wrap.querySelectorAll('button, textarea');
          var first = f[0], last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      }
      document.addEventListener('keydown', onKey, true);
      yes.addEventListener('click', function () { done(true); });
      no.addEventListener('click', function () { done(false); });
      wrap.querySelector('.ar-modal__scrim').addEventListener('click', function () { done(false); });
    });
  }

  /* ---------------- images ---------------- */
  var IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var MAX_INPUT = 30 * 1024 * 1024;                           // before compression
  function loadBitmap(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That file could not be read as an image.')); };
      img.src = url;
    });
  }
  function toBlob(canvas, type, q) {
    return new Promise(function (res) { canvas.toBlob(function (b) { res(b); }, type, q); });
  }
  async function encode(img, maxW, q) {
    var w = img.naturalWidth, h = img.naturalHeight;
    var s = Math.min(1, maxW / w, maxW * 2 / h);   // also cap very tall images
    var cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(h * s));
    var c = document.createElement('canvas'); c.width = cw; c.height = ch;
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch);     // flatten transparency for JPEG fallback
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, cw, ch);
    var b = await toBlob(c, 'image/webp', q);
    if (!b || b.type !== 'image/webp') b = await toBlob(c, 'image/jpeg', q);   // Safari < 14 fallback
    if (!b) throw new Error('Image compression failed in this browser.');
    return { blob: b, width: cw, height: ch, ext: b.type === 'image/webp' ? 'webp' : 'jpg' };
  }
  function validateImage(file) {
    if (!file) return 'Choose an image first.';
    if (IMG_TYPES.indexOf(file.type) === -1) return 'Only JPG, PNG or WebP images are allowed.';
    if (file.size > MAX_INPUT) return 'That image is larger than 30 MB. Choose a smaller one.';
    return '';
  }
  // Re-encodes every upload (strips EXIF/location data, caps dimensions, compresses).
  async function processImage(file, opts) {
    var err = validateImage(file); if (err) throw new Error(err);
    var img = await loadBitmap(file);
    var main = await encode(img, (opts && opts.maxW) || 1600, 0.82);
    var thumb = (opts && opts.thumbW) ? await encode(img, opts.thumbW, 0.78) : null;
    return { main: main, thumb: thumb };
  }
  async function uploadImage(userId, articleId, enc, label) {
    var c = await sb();
    var path = userId + '/' + articleId + '/' + (label || 'img') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + enc.ext;
    var up = await c.storage.from(IMG_BUCKET).upload(path, enc.blob, { contentType: enc.blob.type, cacheControl: '31536000', upsert: false });
    if (up.error) throw up.error;
    var url = c.storage.from(IMG_BUCKET).getPublicUrl(path).data.publicUrl;
    return { path: path, url: url, width: enc.width, height: enc.height };
  }
  function storagePrefix() {
    return (window.SUPABASE_URL || (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '')) + '/storage/v1/object/public/' + IMG_BUCKET + '/';
  }

  /* ---------------- cover fallback ---------------- */
  var HUES = [222, 262, 188, 24, 340, 150, 42];
  function coverFallback(row) {
    var h = HUES[hash(row.title || row.slug || 'a') % HUES.length];
    var t = row.tags && row.tags[0] ? tagLabel(row.tags[0].name) : 'Ace';
    return '<div class="ar-cover ar-cover--gen" style="--h:' + h + '" aria-hidden="true"><span>' + esc(t) + '</span></div>';
  }
  function coverHTML(row, sizes, eager) {
    var thumb = safeUrl(row.featured_thumb_url), full = safeUrl(row.featured_image_url);
    if (!thumb && !full) return coverFallback(row);
    var src = thumb || full;
    var srcset = (thumb && full) ? ' srcset="' + esc(thumb) + ' 480w, ' + esc(full) + ' 1280w" sizes="' + esc(sizes || '(min-width: 900px) 360px, 100vw') + '"' : '';
    return '<img class="ar-cover" src="' + esc(src) + '"' + srcset + ' alt="' + esc(row.featured_alt || '') + '" ' +
           (eager ? 'fetchpriority="high"' : 'loading="lazy"') + ' decoding="async" width="640" height="360">';
  }

  /* ---------------- cards ---------------- */
  function avatarHTML(row, size) {
    var a = safeUrl(row.author_avatar || row.avatar_url || row.avatar);
    var name = row.author_name || row.full_name || row.name || '';
    size = size || 28;
    if (a) return '<img class="ar-avatar" src="' + esc(a) + '" alt="" width="' + size + '" height="' + size + '" loading="lazy" decoding="async">';
    return '<span class="ar-avatar ar-avatar--fb" style="width:' + size + 'px;height:' + size + 'px" aria-hidden="true">' + esc((name.trim().charAt(0) || 'A').toUpperCase()) + '</span>';
  }
  function statsHTML(r) {
    var bits = [];
    if (r.views_count > 0) bits.push('<span title="Views"><i class="fas fa-eye" aria-hidden="true"></i>' + compact(r.views_count) + '<span class="ar-sr"> views</span></span>');
    if (r.likes_count > 0) bits.push('<span title="Likes"><i class="fas fa-heart" aria-hidden="true"></i>' + compact(r.likes_count) + '<span class="ar-sr"> likes</span></span>');
    if (r.comments_count > 0) bits.push('<span title="Comments"><i class="fas fa-comment" aria-hidden="true"></i>' + compact(r.comments_count) + '<span class="ar-sr"> comments</span></span>');
    return bits.join('');
  }
  function metaHTML(r) {
    return '<div class="ar-meta">' + avatarHTML(r, 24) +
      '<a class="ar-meta__author" href="' + esc(authorUrl(r)) + '"' + (r.author_id ? ' data-av-uid="' + esc(r.author_id) + '"' : (r.author_username ? ' data-av-user="' + esc(r.author_username) + '"' : '')) + '>' + esc(r.author_name || 'Ace Varsity writer') + '</a>' +
      '<span class="ar-dot" aria-hidden="true">·</span><time datetime="' + esc(r.published_at || '') + '">' + esc(fmtDate(r.published_at)) + '</time>' +
      '<span class="ar-dot" aria-hidden="true">·</span><span>' + (r.reading_minutes || 1) + ' min read</span></div>';
  }
  /* variants: card (grid) | hero | row (list with thumb) | rank (numbered text) */
  function cardHTML(r, o) {
    o = o || {}; var v = o.variant || 'card';
    var href = esc(articleUrl(r.slug));
    var tags = '<div class="ar-tags">' + tagsHTML(r.tags, v === 'hero' ? 4 : 3) + '</div>';
    if (v === 'rank') {
      return '<article class="ar-rank"><span class="ar-rank__n" aria-hidden="true">' + (o.n < 10 ? '0' : '') + o.n + '</span><div>' +
        metaHTML(r) + '<h3 class="ar-rank__t"><a href="' + href + '">' + esc(r.title) + '</a></h3>' +
        '<div class="ar-stats">' + statsHTML(r) + '</div></div></article>';
    }
    if (v === 'row') {
      return '<article class="ar-row"><div class="ar-row__body">' + metaHTML(r) +
        '<h3 class="ar-row__t"><a href="' + href + '">' + esc(r.title) + '</a></h3>' +
        (r.subtitle ? '<p class="ar-row__d">' + esc(r.subtitle) + '</p>' : '') + tags +
        '<div class="ar-stats">' + statsHTML(r) + '</div></div>' +
        '<a class="ar-row__img" href="' + href + '" tabindex="-1" aria-hidden="true">' + coverHTML(r, '(min-width: 700px) 220px, 120px') + '</a></article>';
    }
    if (v === 'hero') {
      return '<article class="ar-hero-card"><a class="ar-hero-card__img" href="' + href + '" tabindex="-1" aria-hidden="true">' + coverHTML(r, '(min-width: 900px) 640px, 100vw', true) + '</a>' +
        '<div class="ar-hero-card__body">' + tags + '<h3><a href="' + href + '">' + esc(r.title) + '</a></h3>' +
        (r.subtitle ? '<p>' + esc(r.subtitle) + '</p>' : '') + metaHTML(r) + '</div></article>';
    }
    return '<article class="ar-card"><a class="ar-card__img" href="' + href + '" tabindex="-1" aria-hidden="true">' + coverHTML(r) + '</a>' +
      '<div class="ar-card__body">' + tags + '<h3 class="ar-card__t"><a href="' + href + '">' + esc(r.title) + '</a></h3>' +
      (r.subtitle ? '<p class="ar-card__d">' + esc(r.subtitle) + '</p>' : '') + metaHTML(r) +
      '<div class="ar-stats">' + statsHTML(r) + '</div></div></article>';
  }
  function skeleton(kind, n) {
    var out = '';
    for (var i = 0; i < (n || 3); i++) out += kind === 'row'
      ? '<div class="ar-skel ar-skel--row" aria-hidden="true"></div>' : '<div class="ar-skel ar-skel--card" aria-hidden="true"></div>';
    return out;
  }
  function emptyHTML(icon, title, text, action) {
    return '<div class="ar-empty"><i class="fas ' + esc(icon) + '" aria-hidden="true"></i><h3>' + esc(title) + '</h3>' +
      (text ? '<p>' + esc(text) + '</p>' : '') + (action || '') + '</div>';
  }
  function errorHTML(msg) {
    return '<div class="ar-empty ar-empty--error" role="alert"><i class="fas fa-triangle-exclamation" aria-hidden="true"></i><h3>Could not load</h3><p>' + esc(msg) +
      '</p><button type="button" class="ar-btn ar-btn--ghost" data-retry>Try again</button></div>';
  }

  /* ---------------- data helpers ---------------- */
  function search(p) {
    return rpc('articles_search', {
      p_query: p.q || null, p_tag: p.tag || null, p_author: p.author || null,
      p_sort: p.sort || 'relevance', p_limit: p.limit || 12, p_offset: p.offset || 0
    });
  }
  function rail(kind, n) { return rpc('articles_rail', { p_kind: kind, p_limit: n || 6 }); }

  /* ---------------- page chrome (navbar, footer, bottom nav) ---------------- */
  function mountChrome() {
    function inject(url, hostId, script) {
      return fetch(url).then(function (r) { return r.text(); }).then(function (html) {
        var host = $(hostId); if (!host) return;
        host.innerHTML = html;
        var s = document.createElement('script'); s.src = script; document.body.appendChild(s);
      }).catch(function () { /* page still works without chrome */ });
    }
    inject('/components/navbar.html', 'nav-bar', '/js/components/navbar.js');
    inject('/components/footer.html', 'footer', '/js/components/footer.js');
    var b = document.createElement('script'); b.src = '/js/components/bottom-nav.js'; b.defer = true; document.body.appendChild(b);
  }

  /* ---------------- meta helpers (client-side mirror of the server meta) ---------------- */
  function setMeta(m) {
    function set(sel, attr, val, create) {
      var el = document.head.querySelector(sel);
      if (!el && create) { el = document.createElement(create.tag); Object.keys(create.attrs).forEach(function (k) { el.setAttribute(k, create.attrs[k]); }); document.head.appendChild(el); }
      if (el) el.setAttribute(attr, val);
    }
    if (m.title) document.title = m.title;
    if (m.description != null) {
      set('meta[name="description"]', 'content', m.description, { tag: 'meta', attrs: { name: 'description' } });
      set('meta[property="og:description"]', 'content', m.description, { tag: 'meta', attrs: { property: 'og:description' } });
      set('meta[name="twitter:description"]', 'content', m.description, { tag: 'meta', attrs: { name: 'twitter:description' } });
    }
    if (m.title) {
      set('meta[property="og:title"]', 'content', m.title, { tag: 'meta', attrs: { property: 'og:title' } });
      set('meta[name="twitter:title"]', 'content', m.title, { tag: 'meta', attrs: { name: 'twitter:title' } });
    }
    if (m.url) {
      set('link[rel="canonical"]', 'href', m.url, { tag: 'link', attrs: { rel: 'canonical' } });
      set('meta[property="og:url"]', 'content', m.url, { tag: 'meta', attrs: { property: 'og:url' } });
    }
    if (m.image) {
      set('meta[property="og:image"]', 'content', m.image, { tag: 'meta', attrs: { property: 'og:image' } });
      set('meta[name="twitter:image"]', 'content', m.image, { tag: 'meta', attrs: { name: 'twitter:image' } });
    }
    if (m.robots) set('meta[name="robots"]', 'content', m.robots, { tag: 'meta', attrs: { name: 'robots' } });
    if (m.type) set('meta[property="og:type"]', 'content', m.type, { tag: 'meta', attrs: { property: 'og:type' } });
  }
  function setJsonLd(obj) {
    var el = $('arJsonLd');
    if (!el) { el = document.createElement('script'); el.type = 'application/ld+json'; el.id = 'arJsonLd'; document.head.appendChild(el); }
    el.textContent = JSON.stringify(obj).replace(/</g, '\\u003c');
  }

  /* ---------------- follow author (reuses existing `follows` table + rules) ---------------- */
  async function isFollowing(authorId) {
    var u = await user(); if (!u) return false;
    var c = await sb();
    var r = await c.from('follows').select('follower_id', { count: 'exact', head: true }).eq('follower_id', u.id).eq('following_id', authorId);
    return !r.error && (r.count || 0) > 0;
  }
  async function setFollow(authorId, on) {
    var u = await user(); if (!u) { location.href = loginUrl(); return; }
    var c = await sb();
    if (on) {
      var ins = await c.from('follows').insert({ follower_id: u.id, following_id: authorId });
      if (ins.error && ins.error.code !== '23505') throw ins.error;
    } else {
      var del = await c.from('follows').delete().eq('follower_id', u.id).eq('following_id', authorId);
      if (del.error) throw del.error;
    }
  }

  /* ---------------- generic retry delegate ---------------- */
  function onRetry(root, fn) {
    root.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-retry]')) fn(); });
  }

  window.AceArticles = {
    SITE: SITE, IMG_BUCKET: IMG_BUCKET, RESERVED: RESERVED, FONTS: FONTS,
    $: $, esc: esc, safeUrl: safeUrl, hash: hash, debounce: debounce, uuid: uuid, store: store,
    fmtDate: fmtDate, timeAgo: timeAgo, compact: compact,
    tagKey: tagKey, cleanTag: cleanTag, tagLabel: tagLabel, tagUrl: tagUrl, tagsHTML: tagsHTML,
    articleUrl: articleUrl, authorUrl: authorUrl, slugFromPath: slugFromPath, routeParam: routeParam, URL_MODE: URL_MODE,
    sb: sb, user: user, role: role, isStaff: isStaff, rpc: rpc, humanError: humanError, loginUrl: loginUrl,
    toast: toast, confirm: confirmDialog,
    validateImage: validateImage, processImage: processImage, uploadImage: uploadImage, storagePrefix: storagePrefix,
    coverHTML: coverHTML, avatarHTML: avatarHTML, cardHTML: cardHTML, metaHTML: metaHTML, skeleton: skeleton,
    emptyHTML: emptyHTML, errorHTML: errorHTML, search: search, rail: rail,
    mountChrome: mountChrome, setMeta: setMeta, setJsonLd: setJsonLd,
    isFollowing: isFollowing, setFollow: setFollow, onRetry: onRetry
  };
})();
