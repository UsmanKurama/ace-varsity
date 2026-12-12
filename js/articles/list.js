/* Ace Articles — search, topic and author pages (one engine, three modes) */
(function () {
  'use strict';
  var AA = window.AceArticles, esc = AA.esc, $ = AA.$;
  var root, mode, PAGE = 10, S = { off: 0, sort: 'relevance', q: '', tag: '', author: '', total: 0 };

  function setSort(tabs) {
    $('arSort').innerHTML = tabs.map(function (t, i) { return '<button type="button" role="tab" data-s="' + t[0] + '" aria-selected="' + (i === 0) + '">' + t[1] + '</button>'; }).join('');
    S.sort = tabs[0][0];
  }
  async function fetchPage(reset) {
    var body = $('arListBody'), more = $('arLoadMore');
    if (reset) { S.off = 0; body.innerHTML = AA.skeleton('row', 3); }
    more.disabled = true;
    try {
      var rows = await AA.search({ q: S.q, tag: S.tag, author: S.author, sort: S.sort, limit: PAGE, offset: S.off });
      if (reset) body.innerHTML = '';
      if (reset && !rows.length) {
        body.innerHTML = AA.emptyHTML('fa-magnifying-glass', S.q ? 'No articles match “' + S.q + '”' : 'No articles here yet',
          S.q ? 'Check the spelling, or try a #hashtag such as #Law or #Technology.' : 'Check back soon, or write the first one.', '<a class="ar-btn ar-btn--primary" href="/articles/write">Write an article</a>');
      } else body.insertAdjacentHTML('beforeend', rows.map(function (r) { return AA.cardHTML(r, { variant: 'row' }); }).join(''));
      S.off += rows.length;
      S.total = rows.length ? Number(rows[0].total_count) : S.total;
      more.hidden = !(rows.length && S.total > S.off);
      var cnt = $('arCount'); if (cnt && reset) cnt.textContent = S.total + (S.total === 1 ? ' article' : ' articles');
    } catch (e) { body.innerHTML = AA.errorHTML(AA.humanError(e)); }
    more.disabled = false;
  }
  function authorChips(list) {
    return list.map(function (a) { return '<a class="ar-author" href="' + esc(AA.authorUrl({ username: a.username, id: a.id })) + '">' + AA.avatarHTML({ author_name: a.name, author_avatar: a.avatar }, 36) + '<span><strong>' + esc(a.name || 'Writer') + '</strong><span>' + a.count + ' on this topic</span></span></a>'; }).join('');
  }

  async function searchMode() {
    var q = new URLSearchParams(location.search).get('q') || ''; S.q = q.trim();
    $('arListHead').innerHTML = '<h1>' + (S.q ? 'Results for “' + esc(S.q) + '”' : 'All articles') + '</h1><p id="arCount" aria-live="polite"></p>' +
      '<form class="ar-search" style="margin-top:1rem;border:1.5px solid var(--ar-line);box-shadow:none;background:var(--ar-surface);max-width:none" role="search" action="/articles/search"><i class="fas fa-magnifying-glass" aria-hidden="true"></i><label class="ar-sr" for="arQ2">Search articles</label><input id="arQ2" name="q" type="search" value="' + esc(S.q) + '" placeholder="Search titles, content, authors or #hashtags" style="color:var(--ar-ink)"><button class="ar-btn ar-btn--primary ar-btn--sm" type="submit">Search</button></form>';
    AA.setMeta({ title: (S.q ? S.q + ' — ' : '') + 'Search Ace Articles | Ace Varsity' });
    setSort(S.q ? [['relevance', 'Best match'], ['latest', 'Newest'], ['popular', 'Most read']] : [['latest', 'Newest'], ['popular', 'Most read']]);
    var hashHint = /^#?\w+$/.test(S.q) && !S.q.startsWith('#');
    fetchPage(true);
  }
  async function topicMode() {
    var ref = AA.routeParam(/^\/articles\/topic\/([^\/]+)\/?$/, 't');
    var info = ref ? await AA.rpc('article_topic_info', { p_tag: ref }).catch(function () { return null; }) : null;
    if (!info) { $('arListHead').innerHTML = '<h1>Topic not found</h1>'; $('arListBody').innerHTML = AA.emptyHTML('fa-hashtag', 'We have no articles under that topic', 'Try searching instead.', '<a class="ar-btn ar-btn--primary" href="/articles">Browse Ace Articles</a>'); $('arSort').hidden = true; AA.setMeta({ robots: 'noindex,follow', title: 'Topic not found | Ace Articles' }); return; }
    S.tag = info.slug;
    var label = AA.tagLabel(info.name), url = AA.SITE + AA.tagUrl(info.slug);
    var desc = 'Read ' + info.article_count + ' article' + (info.article_count == 1 ? '' : 's') + ' about ' + info.name + ' on Ace Articles, from Ace Varsity students and writers.';
    AA.setMeta({ title: label + ' articles | Ace Articles | Ace Varsity', description: desc, url: url, robots: info.article_count ? 'index,follow' : 'noindex,follow' });
    AA.setJsonLd({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: label + ' articles', url: url, description: desc });
    $('arListHead').innerHTML = '<nav class="ar-crumbs" aria-label="Breadcrumb"><a href="/articles">Ace Articles</a><span aria-hidden="true">/</span><span>Topics</span></nav><h1>' + esc(label) + '</h1><p id="arCount">' + info.article_count + ' published article' + (info.article_count == 1 ? '' : 's') + '</p>';
    var ex = '';
    if (info.related.length) ex += '<div class="ar-panel" style="margin-bottom:1rem"><h3>Related hashtags</h3><div class="ar-chips">' + info.related.map(function (t) { return '<a class="ar-chip" href="' + esc(AA.tagUrl(t.slug)) + '">' + esc(AA.tagLabel(t.name)) + ' <small>' + t.count + '</small></a>'; }).join('') + '</div></div>';
    if (info.authors.length) ex += '<div class="ar-panel" style="margin-bottom:1rem"><h3>Relevant authors</h3><div class="ar-authors-grid">' + authorChips(info.authors) + '</div></div>';
    $('arListExtra').innerHTML = ex;
    setSort([['popular', 'Trending / popular'], ['latest', 'Recently published']]);
    fetchPage(true);
  }
  async function authorMode() {
    var ref = AA.routeParam(/^\/articles\/author\/([^\/]+)\/?$/, 'u');
    var p = ref ? await AA.rpc('article_author_profile', { p_ref: ref }).catch(function () { return null; }) : null;
    if (!p) { $('arListHead').innerHTML = '<h1>Author not found</h1>'; $('arListBody').innerHTML = AA.emptyHTML('fa-user', 'No published articles from this author', '', '<a class="ar-btn ar-btn--primary" href="/articles">Browse Ace Articles</a>'); $('arSort').hidden = true; AA.setMeta({ robots: 'noindex,follow', title: 'Author not found | Ace Articles' }); return; }
    S.author = p.id;
    var url = AA.SITE + AA.authorUrl({ username: p.username, id: p.id }), me = await AA.user();
    AA.setMeta({ title: p.name + ' — articles on Ace Articles | Ace Varsity', description: (p.bio || p.name + ' writes on Ace Articles.').slice(0, 160), url: url });
    AA.setJsonLd({ '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': 'Person', name: p.name, url: url, description: p.bio || undefined, image: AA.safeUrl(p.avatar) || undefined } });
    $('arListHead').innerHTML = '<div class="ar-authorbox" style="margin-top:.5rem">' + AA.avatarHTML({ author_name: p.name, author_avatar: p.avatar }, 72) +
      '<div style="flex:1;min-width:0"><h1 style="font-size:1.6rem;margin:0 0 .3rem"><span data-av-uid="' + esc(p.id) + '" data-av-lg>' + esc(p.name || 'Ace Varsity writer') + '</span></h1>' +
      (p.bio ? '<p>' + esc(p.bio) + '</p>' : '') + ((p.university || p.department) ? '<p class="ar-help">' + esc([p.department, p.university].filter(Boolean).join(' · ')) + '</p>' : '') +
      '<div class="ar-stats" style="margin-bottom:.8rem"><span><strong id="arFol">' + p.followers + '</strong> followers</span><span><strong>' + p.article_count + '</strong> articles</span><span><strong>' + AA.compact(p.total_views) + '</strong> total views</span></div>' +
      (me && me.id === p.id ? '<a class="ar-btn ar-btn--ghost ar-btn--sm" href="/articles/dashboard">Manage my articles</a>' : '<button type="button" class="ar-btn ar-btn--primary ar-btn--sm" id="arFollow" aria-pressed="false">Follow</button>') + '</div></div>';
    var f = $('arFollow');
    if (f) {
      var on = await AA.isFollowing(p.id).catch(function () { return false; });
      var paint = function () { f.setAttribute('aria-pressed', String(on)); f.textContent = on ? 'Following' : 'Follow'; f.className = 'ar-btn ar-btn--sm ' + (on ? 'ar-btn--ghost' : 'ar-btn--primary'); };
      paint();
      f.addEventListener('click', async function () {
        if (!me) { location.href = AA.loginUrl(); return; }
        f.disabled = true;
        try { await AA.setFollow(p.id, !on); on = !on; $('arFol').textContent = Math.max(0, +$('arFol').textContent + (on ? 1 : -1)); paint(); }
        catch (e) { AA.toast(AA.humanError(e, 'Could not update follow.'), 'error'); }
        f.disabled = false;
      });
    }
    setSort([['latest', 'Newest'], ['popular', 'Most read']]);
    fetchPage(true);
  }

  document.addEventListener('DOMContentLoaded', function () {
    AA.mountChrome();
    root = $('arList'); mode = root.getAttribute('data-mode');
    $('arSort').addEventListener('click', function (e) {
      var b = e.target.closest('[data-s]'); if (!b) return; S.sort = b.dataset.s;
      $('arSort').querySelectorAll('[role="tab"]').forEach(function (t) { t.setAttribute('aria-selected', String(t === b)); });
      fetchPage(true);
    });
    $('arLoadMore').addEventListener('click', function () { fetchPage(false); });
    AA.onRetry($('arListBody'), function () { fetchPage(true); });
    ({ search: searchMode, topic: topicMode, author: authorMode })[mode]();
  });
})();
