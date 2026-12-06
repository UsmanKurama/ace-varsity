/* Full search results page — same engine as the navbar search. */
(function () {
  'use strict';
  var S = window.AVSearch;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var q = (params.get('q') || '').trim();
  var type = params.get('type') || 'all';
  var seq = 0, signedIn = false;

  function esc(s) { return S.escHtml(s); }
  function tabsFor(counts) {
    var list = [{ key: 'all', label: 'All', icon: 'fa-layer-group' }].concat(S.TYPES.map(function (t) { return { key: t.key, label: t.label, icon: t.icon }; }));
    return list.filter(function (t) { return signedIn || (t.key !== 'person' && t.key !== 'mine'); }).map(function (t) {
      var n = t.key === 'all' ? Object.keys(counts).reduce(function (a, k) { return a + counts[k]; }, 0) : counts[t.key];
      return '<button type="button" class="sp-tab" data-type="' + t.key + '" aria-pressed="' + (type === t.key) + '"><i class="fas ' + t.icon + '" aria-hidden="true"></i>' + esc(t.label) + (n ? '<b>' + n + '</b>' : '') + '</button>';
    }).join('');
  }
  function card(it) {
    var lead = it.avatar ? '<img class="sp-avatar" src="' + esc(it.avatar) + '" alt="" loading="lazy" width="44" height="44">'
      : '<span class="sp-ico sp-' + it.type + '"><i class="fas ' + esc(it.icon) + '" aria-hidden="true"></i></span>';
    return '<li><a class="sp-item" href="' + esc(it.url) + '"' + (it.ext ? ' target="_blank" rel="noopener"' : '') + '>' + lead +
      '<span class="sp-text"><span class="sp-title">' + S.highlight(it.title, q) + '</span>' + (it.sub ? '<span class="sp-sub">' + S.highlight(it.sub, q) + '</span>' : '') + '</span>' +
      '<i class="fas ' + (it.ext ? 'fa-arrow-up-right-from-square' : 'fa-chevron-right') + ' sp-go-i" aria-hidden="true"></i></a></li>';
  }
  function render(groups, done) {
    var counts = {};
    groups.forEach(function (g) { counts[g.type] = g.total; });
    var shown = groups.filter(function (g) { return type === 'all' || g.type === type; });
    $('spTabs').innerHTML = tabsFor(counts);
    var total = shown.reduce(function (a, g) { return a + g.items.length; }, 0);
    $('spSummary').textContent = done ? (total ? total + ' result' + (total === 1 ? '' : 's') + ' for “' + q + '”' : '') : 'Searching…';
    if (done && !total) {
      $('spResults').innerHTML = '<div class="sp-empty"><span><i class="fas fa-magnifying-glass-minus" aria-hidden="true"></i></span><h2>No results for “' + esc(q) + '”</h2><p>Check the spelling, use fewer words, or try a course code like <b>CSC 101</b>.</p>' +
        '<div class="sp-cta"><a class="sp-btn" href="/pages/company/course-request.html"><i class="fas fa-square-plus" aria-hidden="true"></i> Request a course</a><a class="sp-btn ghost" href="/pages/support/help.html"><i class="fas fa-circle-question" aria-hidden="true"></i> Visit Help Center</a></div></div>';
      return;
    }
    $('spResults').innerHTML = shown.map(function (g) {
      var more = type === 'all' && g.total > g.items.length ? '<a class="sp-more" href="/pages/search.html?q=' + encodeURIComponent(q) + '&type=' + g.type + '">Show all ' + g.total + '</a>' : '';
      return '<section class="sp-group" aria-label="' + esc(g.label) + '"><h2><span class="sp-h-ico"><i class="fas ' + esc(g.icon) + '" aria-hidden="true"></i></span>' + esc(g.label) + more + '</h2><ul class="sp-list">' + g.items.map(card).join('') + '</ul></section>';
    }).join('');
  }
  function idle() {
    $('spTabs').innerHTML = ''; $('spSummary').textContent = '';
    var recent = S.recent.get();
    S.suggestions().then(function (quick) {
      var html = '';
      if (recent.length) html += '<section class="sp-group"><h2><span class="sp-h-ico"><i class="fas fa-clock-rotate-left" aria-hidden="true"></i></span>Recent searches</h2><div class="sp-chips">' +
        recent.map(function (r) { return '<a class="sp-chip" href="/pages/search.html?q=' + encodeURIComponent(r) + '">' + esc(r) + '</a>'; }).join('') + '</div></section>';
      html += '<section class="sp-group"><h2><span class="sp-h-ico"><i class="fas fa-bolt" aria-hidden="true"></i></span>Popular</h2><ul class="sp-list">' + quick.map(card).join('') + '</ul></section>';
      $('spResults').innerHTML = html;
    });
  }
  function run() {
    $('spInput').value = q;
    document.title = q ? q + ' – Search | Ace Varsity' : 'Search | Ace Varsity';
    if (q.length < 1) { idle(); return; }
    var my = ++seq;
    $('spResults').innerHTML = '<div class="sp-skel"></div><div class="sp-skel"></div><div class="sp-skel"></div>';
    $('spSummary').textContent = 'Searching…';
    S.run(q, { limit: type === 'all' ? 6 : 40, types: type === 'all' ? null : [type], onUpdate: function (g) { if (my === seq && g.length) render(g, false); } })
      .then(function (g) { if (my === seq) render(g, true); });
    S.recent.add(q);
  }

  $('spTabs').addEventListener('click', function (e) {
    var b = e.target.closest('.sp-tab'); if (!b) return;
    type = b.dataset.type;
    var u = new URL(location.href); if (type === 'all') u.searchParams.delete('type'); else u.searchParams.set('type', type);
    history.replaceState(null, '', u); run();
  });
  $('spForm').addEventListener('submit', function (e) {
    e.preventDefault();
    q = $('spInput').value.trim();
    var u = new URL(location.href); u.searchParams.set('q', q); if (type === 'all') u.searchParams.delete('type');
    history.pushState(null, '', u); run();
  });
  window.addEventListener('popstate', function () { params = new URLSearchParams(location.search); q = (params.get('q') || '').trim(); type = params.get('type') || 'all'; run(); });

  document.addEventListener('DOMContentLoaded', function () {
    (typeof window.getCurrentUser === 'function' ? Promise.resolve(window.getCurrentUser()).catch(function () { return null; }) : Promise.resolve(null))
      .then(function (r) { signedIn = !!(r && r.success && r.user); run(); });
  });
})();
