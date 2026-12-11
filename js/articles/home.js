/* Ace Articles — homepage */
(function () {
  'use strict';
  var AA = window.AceArticles, esc = AA.esc, $ = AA.$;

  function sec(id, title, inner, more, alt) {
    return '<section class="ar-section' + (alt ? ' ar-section--alt' : '') + '" aria-labelledby="' + id + '"><div class="ar-wrap"><div class="ar-sec-head"><h2 id="' + id + '">' + esc(title) + '</h2>' +
      (more ? '<a href="' + esc(more[1]) + '">' + esc(more[0]) + ' <i class="fas fa-arrow-right" aria-hidden="true"></i></a>' : '') + '</div>' + inner + '</div></section>';
  }
  var grid = function (rows, v) { return '<div class="ar-grid">' + rows.map(function (r) { return AA.cardHTML(r, { variant: v || 'card' }); }).join('') + '</div>'; };
  var ranked = function (rows) { return rows.map(function (r, i) { return AA.cardHTML(r, { variant: 'rank', n: i + 1 }); }).join(''); };
  function safe(p) { return p.catch(function (e) { console.warn(e); return null; }); }

  async function build() {
    var root = $('arHome');
    var u = await AA.user();
    if (u) $('arMineLink').hidden = false;
    var R = await Promise.all([
      safe(AA.rail('latest', 14)), safe(AA.rail('featured', 3)), safe(AA.rail('trending', 6)),
      safe(AA.rpc('articles_for_you', { p_limit: 6 })), safe(AA.rail('most_read', 6)), safe(AA.rail('picks', 3)),
      safe(AA.rpc('article_popular_tags', { p_limit: 14 })), safe(AA.rpc('article_featured_authors', { p_limit: 6 }))
    ]);
    var latest = R[0], featured = R[1] || [], trending = R[2] || [], forYou = R[3] || [], mostRead = R[4] || [], picks = R[5] || [], tags = R[6] || [], authors = R[7] || [];
    if (latest === null) { root.innerHTML = '<div class="ar-wrap ar-section">' + AA.errorHTML('We could not reach Ace Articles. Check your connection.') + '</div>'; return; }
    if (!latest.length) {
      root.innerHTML = '<div class="ar-wrap ar-section">' + AA.emptyHTML('fa-feather-pointed', 'No articles yet', 'Be the first to publish on Ace Articles.', '<a class="ar-btn ar-btn--primary" href="/articles/write">Write the first article</a>') + '</div>';
      return;
    }
    if (tags.length) {
      $('arTopicsBar').hidden = false;
      $('arTopChips').innerHTML = tags.map(function (t) { return '<a class="ar-chip" href="' + esc(AA.tagUrl(t.slug)) + '">' + esc(AA.tagLabel(t.name)) + ' <small>' + t.article_count + '</small></a>'; }).join('');
    }
    var h = '';
    if (featured.length) {
      h += sec('hFeat', 'Featured articles', '<div class="ar-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))">' + AA.cardHTML(featured[0], { variant: 'hero' }).replace('ar-hero-card', 'ar-hero-card" style="grid-column:1/-1;margin-bottom:0') + featured.slice(1).map(function (r) { return AA.cardHTML(r); }).join('') + '</div>');
    }
    var shown = {}; featured.forEach(function (r) { shown[r.id] = 1; });
    var fresh = latest.filter(function (r) { return !shown[r.id]; });
    var side = '<aside class="ar-side">' +
      (trending.length ? '<div class="ar-panel"><h3>Trending now</h3>' + ranked(trending.slice(0, 5)) + '</div>' : '') +
      (tags.length ? '<div class="ar-panel"><h3>Popular topics</h3><div class="ar-chips">' + tags.slice(0, 10).map(function (t) { return '<a class="ar-chip" href="' + esc(AA.tagUrl(t.slug)) + '">' + esc(AA.tagLabel(t.name)) + '</a>'; }).join('') + '</div></div>' : '') + '</aside>';
    h += '<section class="ar-section" aria-labelledby="hLatest"><div class="ar-wrap ar-two"><div><div class="ar-sec-head"><h2 id="hLatest">Latest articles</h2><a href="#arExplore">Explore all <i class="fas fa-arrow-right" aria-hidden="true"></i></a></div>' +
      '<div class="ar-list">' + fresh.slice(0, 6).map(function (r) { return AA.cardHTML(r, { variant: 'row' }); }).join('') + '</div></div>' + side + '</div></section>';

    if (forYou.length) h += sec('hYou', u ? 'Recommended for you' : 'Popular with readers', grid(forYou.slice(0, 3)), null, true);
    if (picks.length) h += sec('hPicks', 'Editor’s picks', grid(picks));
    if (mostRead.length) h += sec('hRead', 'Most read', '<div class="ar-grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));column-gap:2.5rem">' + ranked(mostRead) + '</div>', null, !picks.length ? false : true);
    if (authors.length) h += sec('hAuth', 'Featured authors', '<div class="ar-authors-grid">' + authors.map(function (a) {
      var row = { author_name: a.full_name, author_avatar: a.avatar_url };
      return '<a class="ar-author" href="' + esc(AA.authorUrl({ username: a.username, id: a.id })) + '">' + AA.avatarHTML(row, 44) + '<span><strong>' + esc(a.full_name || 'Ace Varsity writer') + '</strong><span>' + a.article_count + ' article' + (a.article_count == 1 ? '' : 's') + ' · ' + AA.compact(a.total_views) + ' views</span></span></a>';
    }).join('') + '</div>');
    var recent = fresh.slice(6, 12);
    if (recent.length) h += sec('hRecent', 'Recently published', '<div class="ar-list">' + recent.map(function (r) { return AA.cardHTML(r, { variant: 'row' }); }).join('') + '</div>', null, true);
    h += '<section class="ar-section" id="arExplore" aria-labelledby="hAll"><div class="ar-wrap"><div class="ar-sec-head"><h2 id="hAll">Explore all articles</h2></div>' +
      '<div class="ar-tabs" role="tablist" aria-label="Sort" id="exTabs"><button role="tab" class="" aria-selected="true" data-s="latest">Newest</button><button role="tab" aria-selected="false" data-s="popular">Most popular</button></div>' +
      '<div class="ar-list" style="margin-top:1.2rem" id="exList"></div><div class="ar-more"><button class="ar-btn ar-btn--ghost" id="exMore" type="button" hidden>Load more</button></div></div></section>';
    root.innerHTML = h;
    explore();
  }

  function explore() {
    var sort = 'latest', off = 0, PAGE = 10, list = $('exList'), more = $('exMore');
    async function page(reset) {
      if (reset) { off = 0; list.innerHTML = AA.skeleton('row', 2); }
      more.disabled = true;
      try {
        var rows = await AA.search({ sort: sort === 'popular' ? 'popular' : 'latest', limit: PAGE, offset: off });
        if (reset) list.innerHTML = '';
        list.insertAdjacentHTML('beforeend', rows.map(function (r) { return AA.cardHTML(r, { variant: 'row' }); }).join(''));
        off += rows.length;
        more.hidden = !(rows.length && rows[0].total_count > off);
      } catch (e) { list.innerHTML = AA.errorHTML(AA.humanError(e)); }
      more.disabled = false;
    }
    page(true);
    more.addEventListener('click', function () { page(false); });
    $('exTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-s]'); if (!b) return; sort = b.dataset.s;
      $('exTabs').querySelectorAll('[role="tab"]').forEach(function (t) { t.setAttribute('aria-selected', String(t === b)); });
      page(true);
    });
    AA.onRetry(list, function () { page(true); });
  }

  document.addEventListener('DOMContentLoaded', function () { AA.mountChrome(); build(); });
})();
