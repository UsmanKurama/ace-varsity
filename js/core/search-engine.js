/* Ace Varsity — global search engine (window.AVSearch)
 *
 * One engine behind the navbar search and /pages/search.html. It searches:
 *   page      static index: every page, its headings, tools            (js/data/search-index.json)
 *   article   published Ace Articles, searched by title and hashtags   (Supabase `articles_search`)
 *   help      static index: every Help-centre answer
 *   course    Supabase `courses`
 *   material  Supabase `past_questions`, `lecture_notes`, `handouts`, `resources`
 *   news      Supabase `newspaper_directory`
 *   person    Supabase RPC `search_students`                            (signed-in only)
 *   mine      the signed-in user's own saved resources, CBT attempts, goals, notifications
 *
 * Sources load independently and report as they finish, so instant (static)
 * results are never held back by a slow network source. A source whose table
 * does not exist is remembered for the session and skipped silently.
 */
(function () {
  'use strict';
  if (window.AVSearch) return;

  var INDEX_URL = '/js/data/search-index.json';
  var RECENT_KEY = 'avRecentSearches';
  var FAILED_KEY = 'avSearchFailedSources';

  var TYPES = [
    { key: 'page', label: 'Pages & tools', icon: 'fa-compass' },
    { key: 'article', label: 'Articles', icon: 'fa-newspaper' },
    { key: 'course', label: 'Courses', icon: 'fa-graduation-cap' },
    { key: 'material', label: 'Materials', icon: 'fa-file-pdf' },
    { key: 'person', label: 'People', icon: 'fa-user-group' },
    { key: 'help', label: 'Help answers', icon: 'fa-circle-question' },
    { key: 'news', label: 'Newspapers', icon: 'fa-newspaper' },
    { key: 'mine', label: 'My study', icon: 'fa-bookmark' }
  ];

  // ---------- helpers ----------
  function norm(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function safeUrl(u) { return typeof u === 'string' && (/^https?:\/\//i.test(u) || (u.charAt(0) === '/' && u.charAt(1) !== '/')) ? u : ''; }
  function tokensOf(q) { return norm(q).split(/\s+/).filter(Boolean); }
  // Value that can sit safely inside a PostgREST ilike filter
  function cleanTerm(s) { return String(s).replace(/[%,()*:"'\\_]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function store(get, key, val) {
    try { if (get) return JSON.parse(sessionStorage.getItem(key)); sessionStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage unavailable */ }
    return null;
  }

  // 0–100: how well `text` matches the query
  function scoreText(text, q, tokens) {
    var t = norm(text);
    if (!t) return 0;
    var tc = t.replace(/\s+/g, ''), qc = q.replace(/\s+/g, '');
    if (t === q || tc === qc) return 100;
    if (t.indexOf(q) === 0 || tc.indexOf(qc) === 0) return 82;
    if (new RegExp('(^|[^a-z0-9])' + escRe(q)).test(t)) return 66;
    if (t.indexOf(q) > -1 || tc.indexOf(qc) > -1) return 52;
    var all = tokens.length > 1 && tokens.every(function (k) { return t.indexOf(k) > -1; });
    return all ? 38 : 0;
  }
  // Score an item from weighted fields; every query word must appear somewhere
  function scoreItem(fields, q, tokens) {
    var hay = norm(fields.map(function (f) { return f.v; }).join(' '));
    var hayc = hay.replace(/\s+/g, '');
    var ok = tokens.every(function (k) { return hay.indexOf(k) > -1 || hayc.indexOf(k) > -1; });
    if (!ok && hayc.indexOf(q.replace(/\s+/g, '')) === -1) return 0;
    var best = 0;
    fields.forEach(function (f) { if (f.v) best = Math.max(best, scoreText(f.v, q, tokens) * f.w); });
    return best || 20;
  }

  // ---------- environment ----------
  var userCache = { at: 0, user: null };
  function getUser() {
    if (Date.now() - userCache.at < 60000) return Promise.resolve(userCache.user);
    if (typeof window.getCurrentUser !== 'function') return Promise.resolve(null);
    return Promise.resolve(window.getCurrentUser()).then(function (r) {
      userCache = { at: Date.now(), user: r && r.success && r.user ? r.user : null };
      return userCache.user;
    }).catch(function () { return null; });
  }
  function getClient() {
    var ready = window.supabaseReady && window.supabaseReady.catch ? window.supabaseReady.catch(function () {}) : Promise.resolve();
    return ready.then(function () { return window.supabase && typeof window.supabase.from === 'function' ? window.supabase : null; });
  }
  var failed = store(true, FAILED_KEY) || {};
  function markFailed(name, err) {
    var msg = String((err && (err.message || err.code)) || '');
    // Only a missing table/relation is permanent; network blips are retried next time
    if (/does not exist|schema cache|PGRST205|42P01|Could not find/i.test(msg)) { failed[name] = 1; store(false, FAILED_KEY, failed); }
  }

  // ---------- static index ----------
  var indexPromise = null;
  function loadIndex() {
    if (!indexPromise) indexPromise = fetch(INDEX_URL, { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { return d.entries || []; })
      .catch(function (e) { console.warn('Search index unavailable:', e); indexPromise = null; return []; });
    return indexPromise;
  }

  function staticSource(q, tokens, user) {
    return loadIndex().then(function (entries) {
      var out = [];
      entries.forEach(function (e) {
        if (e.a === 1 && !user) return;   // signed-in pages stay hidden from guests
        if (e.a === 2 && user) return;    // log in / sign up are pointless once signed in
        var s = scoreItem([{ v: e.t, w: 1 }, { v: e.kw, w: 0.6 }, { v: e.h, w: 0.5 }, { v: e.d, w: 0.4 }], q, tokens);
        if (!s) return;
        var sub = e.d;
        if (!sub && e.h) {
          var m = e.h.split(' | ').filter(function (h) { return norm(h).indexOf(q) > -1; })[0];
          sub = m || '';
        }
        out.push({ type: e.k, title: e.t, sub: sub, url: e.u, icon: e.i, ext: !!e.x, score: s + (e.k === 'page' ? 2 : 0) });
      });
      return out;
    });
  }

  // ---------- Supabase sources ----------
  function guard(name, fn) {
    return function (q, tokens, user, limit) {
      if (failed[name]) return Promise.resolve([]);
      return getClient().then(function (sb) {
        if (!sb) return [];
        return fn(sb, q, tokens, user, limit);
      }).catch(function (err) { markFailed(name, err); return []; });
    };
  }
  function longest(tokens) { return tokens.slice().sort(function (a, b) { return b.length - a.length; })[0] || ''; }
  function orIlike(cols, terms) {
    var parts = [];
    cols.forEach(function (c) { terms.forEach(function (t) { parts.push(c + '.ilike.%' + t + '%'); }); });
    return parts.join(',');
  }
  function check(res) { if (res.error) throw res.error; return res.data || []; }

  var courseSource = guard('courses', function (sb, q, tokens, user, limit) {
    var term = cleanTerm(longest(tokens));
    var codeLike = /^[a-z]{2,5}\s*\d{2,4}[a-z]?$/i.test(q);
    var terms = codeLike ? [cleanTerm(q), cleanTerm(q).replace(/\s+/g, '')] : [term];
    var cols = codeLike ? ['code'] : ['code', 'title', 'description'];
    if (!terms[0]) return [];
    return sb.from('courses')
      .select('code, title, description, level:levels(name), department:academic_departments(name, faculty:faculties(name))')
      .is('deleted_at', null).or(orIlike(cols, terms)).limit(limit * 3).then(check).then(function (rows) {
        return rows.map(function (c) {
          var fields = [{ v: c.code, w: 1 }, { v: c.title, w: 1 }, { v: c.department && c.department.name, w: 0.4 }, { v: c.description, w: 0.35 }];
          var s = scoreItem(fields, q, tokens); if (!s) return null;
          var meta = [c.level && c.level.name ? c.level.name + ' Level' : '', c.department && c.department.name].filter(Boolean).join(' · ');
          return { type: 'course', title: (c.code ? c.code + ' — ' : '') + c.title, sub: meta, url: '/pages/tools/resources.html?q=' + encodeURIComponent(c.code || c.title), icon: 'fa-graduation-cap', score: s + 4 };
        }).filter(Boolean);
      });
  });

  function materialSource(name, table, label, icon, withCourse) {
    return guard(name, function (sb, q, tokens, user, limit) {
      var term = cleanTerm(longest(tokens)); if (!term) return [];
      var sel = withCourse ? 'id, title, file_url, course:courses(code, title)' : 'id, title, description, file_url, external_url';
      var qb = sb.from(table).select(sel).is('deleted_at', null).eq('status', 'published').or(orIlike(['title'], [term])).limit(limit * 2);
      return qb.then(check).then(function (rows) {
        return rows.map(function (r) {
          var s = scoreItem([{ v: r.title, w: 1 }, { v: r.course && r.course.code, w: 0.6 }, { v: r.description, w: 0.3 }], q, tokens); if (!s) return null;
          var file = safeUrl(r.file_url) || safeUrl(r.external_url); if (!file) return null;
          var code = r.course && r.course.code ? r.course.code : '';
          var url = /^https?:\/\//i.test(file) && !withCourse ? file : '/pages/tools/view-Pdf.html?file=' + encodeURIComponent(file) + '&title=' + encodeURIComponent(r.title) + (code ? '&code=' + encodeURIComponent(code) : '');
          return { type: 'material', title: r.title, sub: [label, code].filter(Boolean).join(' · '), url: url, icon: icon, score: s + 3 };
        }).filter(Boolean);
      });
    });
  }
  var materialSources = [
    materialSource('past_questions', 'past_questions', 'Past question', 'fa-file-circle-question', true),
    materialSource('lecture_notes', 'lecture_notes', 'Lecture note', 'fa-file-lines', true),
    materialSource('handouts', 'handouts', 'Handout', 'fa-file-pdf', true),
    materialSource('resources', 'resources', 'Resource', 'fa-book', false)
  ];

  var newsSource = guard('newspaper_directory', function (sb, q, tokens, user, limit) {
    var term = cleanTerm(longest(tokens)); if (!term) return [];
    return sb.from('newspaper_directory').select('name, focus, summary, link').or(orIlike(['name', 'focus', 'summary'], [term])).limit(limit * 2)
      .then(check).then(function (rows) {
        return rows.map(function (n) {
          var s = scoreItem([{ v: n.name, w: 1 }, { v: n.focus, w: 0.5 }, { v: n.summary, w: 0.35 }], q, tokens); if (!s) return null;
          var url = safeUrl(n.link); if (!url) return null;
          return { type: 'news', title: n.name, sub: n.focus || n.summary || '', url: url, icon: 'fa-newspaper', ext: /^https?:/i.test(url), score: s + 3 };
        }).filter(Boolean);
      });
  });

  var articleSource = guard('articles_search', function (sb, q, tokens, user, limit) {
    var hashtags = Array.from(q.matchAll(/#([\p{L}\p{N}-]+)/gu)).map(function (m) {
      return norm(m[1]).replace(/[^\p{L}\p{N}]/gu, '');
    }).filter(Boolean);
    var textQuery = q.replace(/#[\p{L}\p{N}-]+/gu, ' ').replace(/\s+/g, ' ').trim();
    var tagQueries = hashtags.length ? hashtags : [norm(q).replace(/[^\p{L}\p{N}]/gu, '')];
    tagQueries = Array.from(new Set(tagQueries)).filter(Boolean).slice(0, 3);
    var requests = [];
    if (textQuery) {
      requests.push(sb.rpc('articles_search', {
        p_query: textQuery, p_tag: null, p_author: null,
        p_sort: 'relevance', p_limit: Math.max(limit * 2, 8), p_offset: 0
      }).then(check));
    }
    tagQueries.forEach(function (tag) {
      requests.push(sb.rpc('articles_search', {
        p_query: null, p_tag: tag, p_author: null,
        p_sort: 'relevance', p_limit: Math.max(limit * 2, 8), p_offset: 0
      }).then(check));
    });
    return Promise.all(requests).then(function (sets) {
      var rows = [], seen = {};
      sets.forEach(function (set) {
        set.forEach(function (row) {
          var key = String(row.id || row.slug || row.title || '');
          if (!key || seen[key]) return;
          seen[key] = true;
          rows.push(row);
        });
      });
      return rows.map(function (row) {
        if (!row.slug || !row.title) return null;
        var tags = (Array.isArray(row.tags) ? row.tags : []).map(function (tag) {
          var name = typeof tag === 'string' ? tag : tag && tag.name;
          return name ? '#' + name : '';
        }).filter(Boolean);
        var author = row.author_name || (row.author && row.author.name) || '';
        var description = row.subtitle || row.excerpt || row.summary || '';
        var fields = [
          { v: row.title, w: 1.2 },
          { v: description, w: 0.6 },
          { v: tags.join(' '), w: 1 },
          { v: author, w: 0.35 }
        ];
        var score = scoreItem(fields, q, tokens);
        var sub = [description, tags.join(' '), author ? 'By ' + author : ''].filter(Boolean).join(' · ');
        return {
          type: 'article',
          title: row.title,
          sub: sub || 'Ace Article',
          url: '/articles/read?s=' + encodeURIComponent(row.slug),
          icon: 'fa-newspaper',
          score: score || 20
        };
      }).filter(Boolean);
    });
  });

  var peopleSource = guard('search_students', function (sb, q, tokens, user, limit) {
    if (!user || q.length < 2) return [];
    return sb.rpc('search_students', { p_query: q, p_limit: limit * 2, p_offset: 0 }).then(check).then(function (rows) {
      return rows.filter(function (u) { return u.id !== user.id; }).map(function (u, i) {
        var name = u.full_name || u.username || 'Ace Varsity Student';
        var meta = [u.username ? '@' + u.username : '', u.university, u.department, u.level].filter(Boolean).join(' · ');
        return { type: 'person', title: name, sub: meta, url: u.username ? '/pages/profile/view.html?u=' + encodeURIComponent(u.username) : '', avatar: safeUrl(u.avatar_url), icon: 'fa-user', score: 70 - i };
      }).filter(function (x) { return x.url; });
    });
  });

  function mineSource(name, build) {
    return guard(name, function (sb, q, tokens, user, limit) {
      if (!user) return [];
      return build(sb, q, tokens, user, limit);
    });
  }
  function mineQuery(sb, table, cols, term, user, select, limit) {
    return sb.from(table).select(select).eq('user_id', user.id).or(orIlike(cols, [term])).limit(limit * 2).then(check);
  }
  var mineSources = [
    mineSource('saved_resources', function (sb, q, tokens, user, limit) {
      var term = cleanTerm(longest(tokens)); if (!term) return [];
      return mineQuery(sb, 'saved_resources', ['title', 'course_code'], term, user, 'id, url, title, course_code, kind', limit).then(function (rows) {
        return rows.map(function (r) {
          var s = scoreItem([{ v: r.title, w: 1 }, { v: r.course_code, w: 0.6 }], q, tokens); if (!s) return null;
          return { type: 'mine', title: r.title || 'Saved resource', sub: ['Saved', r.course_code].filter(Boolean).join(' · '), url: safeUrl(r.url) || '/pages/auth/dashboard.html#saved', icon: 'fa-bookmark', score: s + 5 };
        }).filter(Boolean);
      });
    }),
    mineSource('cbt_attempts', function (sb, q, tokens, user, limit) {
      var term = cleanTerm(longest(tokens)); if (!term) return [];
      return mineQuery(sb, 'cbt_attempts', ['subject'], term, user, 'id, subject, score, total_questions, created_at', limit).then(function (rows) {
        return rows.map(function (r) {
          var s = scoreItem([{ v: r.subject, w: 1 }], q, tokens); if (!s) return null;
          var when = r.created_at ? new Date(r.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' }) : '';
          return { type: 'mine', title: (r.subject || 'CBT') + ' attempt', sub: ['CBT history', r.total_questions ? r.score + '/' + r.total_questions : '', when].filter(Boolean).join(' · '), url: '/pages/auth/cbt-history.html', icon: 'fa-clock-rotate-left', score: s + 4 };
        }).filter(Boolean);
      });
    }),
    mineSource('study_goals', function (sb, q, tokens, user, limit) {
      var term = cleanTerm(longest(tokens)); if (!term) return [];
      return mineQuery(sb, 'study_goals', ['title'], term, user, 'id, title, is_done', limit).then(function (rows) {
        return rows.map(function (r) {
          var s = scoreItem([{ v: r.title, w: 1 }], q, tokens); if (!s) return null;
          return { type: 'mine', title: r.title, sub: r.is_done ? 'Study goal · done' : 'Study goal', url: '/pages/auth/dashboard.html#goals', icon: 'fa-bullseye', score: s + 4 };
        }).filter(Boolean);
      });
    }),
    mineSource('notifications', function (sb, q, tokens, user, limit) {
      var term = cleanTerm(longest(tokens)); if (!term) return [];
      return mineQuery(sb, 'notifications', ['title', 'body'], term, user, 'id, title, body', limit).then(function (rows) {
        return rows.map(function (r) {
          var s = scoreItem([{ v: r.title, w: 1 }, { v: r.body, w: 0.5 }], q, tokens); if (!s) return null;
          return { type: 'mine', title: r.title, sub: 'Notification', url: '/pages/auth/notifications.html', icon: 'fa-bell', score: s + 2 };
        }).filter(Boolean);
      });
    })
  ];

  // ---------- run ----------
  var runId = 0;
  /**
   * AVSearch.run(query, { limit, types, onUpdate }) → Promise<groups>
   * groups: [{ type, label, icon, items:[…], total }] in display order, empty groups omitted.
   * onUpdate fires after every source finishes so the UI can fill in progressively.
   */
  function run(query, opts) {
    opts = opts || {};
    var limit = opts.limit || 5;
    var only = opts.types && opts.types.length ? opts.types : null;
    var id = ++runId;
    var q = norm(query).replace(/\s+/g, ' ').trim();
    var tokens = tokensOf(q);
    var buckets = {};
    TYPES.forEach(function (t) { buckets[t.key] = []; });

    function snapshot() {
      var groups = [];
      TYPES.forEach(function (t) {
        if (only && only.indexOf(t.key) < 0) return;
        var seen = {}, items = buckets[t.key].filter(function (it) { var k = it.url + '|' + it.title; if (seen[k]) return false; seen[k] = 1; return true; });
        items.sort(function (a, b) { return b.score - a.score; });
        if (items.length) groups.push({ type: t.key, label: t.label, icon: t.icon, items: items.slice(0, limit), total: items.length });
      });
      return groups;
    }
    function want(key) { return !only || only.indexOf(key) > -1; }
    function add(items) { items.forEach(function (it) { (buckets[it.type] || (buckets[it.type] = [])).push(it); }); if (opts.onUpdate) opts.onUpdate(snapshot(), id); }

    if (!q) return Promise.resolve([]);
    return getUser().then(function (user) {
      var jobs = [];
      if (want('page') || want('help')) jobs.push(staticSource(q, tokens, user).then(add));
      if (want('article')) jobs.push(articleSource(q, tokens, user, limit).then(add));
      if (want('course')) jobs.push(courseSource(q, tokens, user, limit).then(add));
      if (want('material')) materialSources.forEach(function (s) { jobs.push(s(q, tokens, user, limit).then(add)); });
      if (want('news')) jobs.push(newsSource(q, tokens, user, limit).then(add));
      if (want('person')) jobs.push(peopleSource(q, tokens, user, limit).then(add));
      if (want('mine')) mineSources.forEach(function (s) { jobs.push(s(q, tokens, user, limit).then(add)); });
      return Promise.all(jobs).then(snapshot);
    });
  }

  // ---------- recent searches ----------
  var recent = {
    get: function () { try { var r = JSON.parse(localStorage.getItem(RECENT_KEY)); return Array.isArray(r) ? r : []; } catch (e) { return []; } },
    add: function (q) {
      q = String(q || '').trim(); if (q.length < 2) return;
      var list = recent.get().filter(function (x) { return norm(x) !== norm(q); });
      list.unshift(q);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6))); } catch (e) { /* private mode */ }
    },
    remove: function (q) { try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent.get().filter(function (x) { return x !== q; }))); } catch (e) { /* private mode */ } },
    clear: function () { try { localStorage.removeItem(RECENT_KEY); } catch (e) { /* private mode */ } }
  };

  // Escapes `text`, wrapping query words in <mark>
  function highlight(text, query) {
    text = String(text == null ? '' : text);
    var toks = Array.from(new Set(tokensOf(query).filter(function (t) { return t.length > 1; })));
    if (!toks.length) return escHtml(text);
    var re = new RegExp('(' + toks.map(escRe).join('|') + ')', 'ig');
    return text.split(re).map(function (part, i) { return i % 2 ? '<mark>' + escHtml(part) + '</mark>' : escHtml(part); }).join('');
  }

  // Popular starting points for the empty state (guest-safe unless signed in)
  function suggestions() {
    return loadIndex().then(function (entries) { return getUser().then(function (user) {
      var want = ['/pages/tools/resources.html', '/cbt/cbt-practice.html', '/pages/tools/gpa-calculator.html', '/pages/tools/academic-calendar.html', '/pages/content/newspaper.html', '/pages/support/help.html'];
      var picks = want.map(function (u) { return entries.filter(function (e) { return e.u === u; })[0]; }).filter(Boolean);
      if (user) { var s = entries.filter(function (e) { return e.u === '/pages/profile/find-students.html'; })[0]; if (s) picks.splice(3, 0, s); }
      return picks.map(function (e) { return { type: e.k, title: e.t, sub: '', url: e.u, icon: e.i, ext: !!e.x }; });
    }); });
  }

  window.AVSearch = { TYPES: TYPES, run: run, recent: recent, highlight: highlight, suggestions: suggestions, safeUrl: safeUrl, escHtml: escHtml, preload: loadIndex };
})();
