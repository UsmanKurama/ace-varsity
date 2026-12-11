/* Ace Articles — author dashboard */
(function () {
  'use strict';
  var AA = window.AceArticles, esc = AA.esc, $ = AA.$;
  var rows = [], saved = [], tab = 'all', me;
  var TABS = [['all', 'All'], ['published', 'Published'], ['draft', 'Drafts'], ['unpublished', 'Unpublished'], ['saved', 'Saved'], ['trash', 'Trash']];

  function pill(r) {
    if (r.deleted_at) return '<span class="ar-pill ar-pill--trash">In trash</span>';
    if (r.moderation_status === 'removed') return '<span class="ar-pill ar-pill--removed">Removed</span>';
    return '<span class="ar-pill ar-pill--' + r.status + '">' + r.status + '</span>';
  }
  function item(r) {
    var href = r.slug && r.status === 'published' && !r.deleted_at ? AA.articleUrl(r.slug) : '/articles/write?id=' + r.id;
    var t = r.title || 'Untitled article', acts = '';
    if (r.deleted_at) acts = '<button class="ar-btn ar-btn--ghost ar-btn--sm" data-a="restore" data-id="' + r.id + '">Restore</button><button class="ar-btn ar-btn--danger ar-btn--sm" data-a="purge" data-id="' + r.id + '">Delete forever</button>';
    else {
      acts = '<a class="ar-btn ar-btn--ghost ar-btn--sm" href="/articles/write?id=' + r.id + '"><i class="fas fa-pen" aria-hidden="true"></i> Edit</a>';
      if (r.slug && r.status === 'published') acts += '<a class="ar-btn ar-btn--ghost ar-btn--sm" href="' + esc(AA.articleUrl(r.slug)) + '">View</a><button class="ar-btn ar-btn--ghost ar-btn--sm" data-a="unpublish" data-id="' + r.id + '">Unpublish</button>';
      else if (r.moderation_status !== 'removed') acts += '<button class="ar-btn ar-btn--ghost ar-btn--sm" data-a="publish" data-id="' + r.id + '">Publish</button>';
      acts += '<button class="ar-btn ar-btn--ghost ar-btn--sm" data-a="trash" data-id="' + r.id + '" aria-label="Delete ' + esc(t) + '"><i class="fas fa-trash" aria-hidden="true"></i></button>';
    }
    return '<article class="ar-mine__item"><div class="ar-mine__img">' + AA.coverHTML(r) + '</div><div><h3 class="ar-mine__t"><a href="' + esc(href) + '">' + esc(t) + '</a></h3><div class="ar-mine__meta">' + pill(r) +
      '<span>Edited ' + esc(AA.timeAgo(r.updated_at)) + '</span>' + (r.status === 'published' && !r.deleted_at ? '<span><i class="fas fa-eye" aria-hidden="true"></i> ' + AA.compact(r.views_count) + '</span><span><i class="fas fa-heart" aria-hidden="true"></i> ' + AA.compact(r.likes_count) + '</span><span><i class="fas fa-comment" aria-hidden="true"></i> ' + AA.compact(r.comments_count) + '</span><span><i class="fas fa-bookmark" aria-hidden="true"></i> ' + AA.compact(r.bookmarks_count) + '</span>' : '') +
      '</div>' + (r.moderation_status === 'removed' && r.removed_reason ? '<p class="ar-error">Moderator note: ' + esc(r.removed_reason) + '</p>' : '') + '</div><div class="ar-mine__acts">' + acts + '</div></article>';
  }
  function savedItem(r) {
    return '<article class="ar-mine__item"><div class="ar-mine__img">' + AA.coverHTML(r) + '</div><div><h3 class="ar-mine__t"><a href="' + esc(AA.articleUrl(r.slug)) + '">' + esc(r.title) + '</a></h3><div class="ar-mine__meta"><span>Saved ' + esc(AA.timeAgo(r.saved_at)) + '</span></div></div><div class="ar-mine__acts"><button class="ar-btn ar-btn--ghost ar-btn--sm" data-a="unsave" data-id="' + r.id + '">Remove</button></div></article>';
  }
  function paintTabs() {
    var counts = { all: 0, published: 0, draft: 0, unpublished: 0, trash: 0, saved: saved.length };
    rows.forEach(function (r) { if (r.deleted_at) counts.trash++; else { counts.all++; counts[r.status]++; } });
    $('arDashTabs').innerHTML = TABS.map(function (t) { return '<button type="button" role="tab" data-t="' + t[0] + '" aria-selected="' + (tab === t[0]) + '">' + t[1] + ' (' + counts[t[0]] + ')</button>'; }).join('');
  }
  function paintList() {
    var list;
    if (tab === 'saved') list = saved.map(savedItem);
    else list = rows.filter(function (r) { return tab === 'trash' ? !!r.deleted_at : (!r.deleted_at && (tab === 'all' || r.status === tab)); }).map(item);
    $('arMine').innerHTML = list.length ? list.join('') : AA.emptyHTML(tab === 'saved' ? 'fa-bookmark' : 'fa-feather-pointed',
      tab === 'saved' ? 'Nothing saved yet' : tab === 'trash' ? 'Trash is empty' : 'No articles here yet',
      tab === 'saved' ? 'Tap the bookmark on any article to keep it here.' : tab === 'trash' ? 'Deleted articles can be restored from here.' : 'Start writing and your articles will appear here.',
      tab === 'saved' ? '<a class="ar-btn ar-btn--primary" href="/articles">Browse articles</a>' : '<a class="ar-btn ar-btn--primary" href="/articles/write">Write an article</a>');
    paintTabs();
  }
  async function stats() {
    try {
      var s = await AA.rpc('article_my_stats');
      var cells = [['Published', s.published], ['Drafts', s.drafts], ['Total views', s.views], ['Likes', s.likes], ['Comments', s.comments], ['Saves', s.bookmarks], ['Followers', s.followers]];
      $('arStats').innerHTML = cells.map(function (c) { return '<div class="ar-stat"><strong>' + AA.compact(c[1]) + '</strong><span>' + c[0] + '</span></div>'; }).join('');
    } catch (e) { $('arStats').innerHTML = ''; }
  }
  async function load() {
    var c = await AA.sb();
    var r = await c.from('articles').select('id,slug,title,status,moderation_status,removed_reason,featured_image_url,featured_thumb_url,featured_alt,updated_at,published_at,views_count,likes_count,comments_count,bookmarks_count,deleted_at')
      .eq('author_id', me.id).order('updated_at', { ascending: false }).limit(300);
    if (r.error) throw r.error;
    rows = r.data;
    var b = await c.from('article_bookmarks').select('created_at, articles(id,slug,title,featured_image_url,featured_thumb_url,featured_alt)').eq('user_id', me.id).order('created_at', { ascending: false }).limit(100);
    saved = (b.data || []).filter(function (x) { return x.articles; }).map(function (x) { return Object.assign({}, x.articles, { saved_at: x.created_at }); });
    paintList();
  }
  async function act(a, id) {
    var c = await AA.sb(), row = rows.find(function (r) { return r.id === id; }), res;
    try {
      if (a === 'unsave') { res = await c.from('article_bookmarks').delete().eq('article_id', id).eq('user_id', me.id); if (res.error) throw res.error; saved = saved.filter(function (s) { return s.id !== id; }); }
      if (a === 'trash') {
        if (!(await AA.confirm({ title: 'Delete this article?', body: '“' + (row.title || 'Untitled') + '” will be unpublished and moved to Trash. You can restore it for 30 days.', confirm: 'Move to Trash', danger: true }))) return;
        res = await c.from('articles').update({ deleted_at: new Date().toISOString(), status: row.status === 'published' ? 'unpublished' : row.status }).eq('id', id); if (res.error) throw res.error;
        AA.toast('Moved to Trash.', 'success');
      }
      if (a === 'restore') { res = await c.from('articles').update({ deleted_at: null }).eq('id', id); if (res.error) throw res.error; AA.toast('Article restored.', 'success'); }
      if (a === 'purge') {
        if (!(await AA.confirm({ title: 'Delete forever?', body: 'This permanently deletes the article, its images, comments and statistics. This cannot be undone.', confirm: 'Delete forever', danger: true }))) return;
        var m = await c.from('article_media').select('path').eq('article_id', id);
        if (m.data && m.data.length) await c.storage.from(AA.IMG_BUCKET).remove(m.data.map(function (x) { return x.path; }));
        res = await c.from('articles').delete().eq('id', id); if (res.error) throw res.error;
        rows = rows.filter(function (r) { return r.id !== id; }); AA.toast('Article deleted permanently.', 'success'); paintList(); stats(); return;
      }
      if (a === 'publish' || a === 'unpublish') {
        if (a === 'unpublish' && !(await AA.confirm({ title: 'Unpublish this article?', body: 'It will no longer appear on Ace Articles, in search or on topic pages.', confirm: 'Unpublish', danger: true }))) return;
        res = await c.from('articles').update({ status: a === 'publish' ? 'published' : 'unpublished' }).eq('id', id); if (res.error) throw res.error;
        AA.toast(a === 'publish' ? 'Article published.' : 'Article unpublished.', 'success');
      }
      if (a !== 'unsave') await load(); else paintList();
      stats();
    } catch (e) { AA.toast(AA.humanError(e), 'error'); }
  }
  document.addEventListener('DOMContentLoaded', async function () {
    AA.mountChrome();
    me = await AA.user();
    if (!me) { location.href = AA.loginUrl(); return; }
    $('arDashTabs').addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; paintList(); } });
    $('arMine').addEventListener('click', function (e) { var b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, b.dataset.id); });
    AA.onRetry($('arMine'), function () { load().catch(function (e) { $('arMine').innerHTML = AA.errorHTML(AA.humanError(e)); }); });
    stats();
    try { await load(); } catch (e) { $('arMine').innerHTML = AA.errorHTML(AA.humanError(e)); }
  });
})();
