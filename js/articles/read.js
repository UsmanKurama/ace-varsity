/* Ace Articles — reading page (/articles/<slug>) */
(function () {
  'use strict';
  var AA = window.AceArticles, SAN = window.AceSanitize, esc = AA.esc, $ = AA.$;
  var A, me = null, staff = false, comments = [];

  function notFound(msg) {
    AA.setMeta({ title: 'Article not found | Ace Articles', robots: 'noindex,follow' });
    $('arArticle').innerHTML = AA.emptyHTML('fa-file-circle-xmark', 'Article not found', msg || 'It may have been unpublished, moved or removed.', '<a class="ar-btn ar-btn--primary" href="/articles">Browse Ace Articles</a>');
  }
  function sessionId() { var k = 'av-article-session', v = AA.store('get', k); if (!v) { v = AA.uuid(); AA.store('set', k, v); } return v; }

  function seo() {
    var url = AA.SITE + AA.articleUrl(A.slug), desc = (A.subtitle || '').trim();
    if (!desc) desc = SAN.clean(A.content_html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 155);
    var img = AA.safeUrl(A.featured_image_url) || AA.SITE + '/images/og-image.jpg', live = A.status === 'published' && A.moderation_status === 'ok' && !A.deleted;
    AA.setMeta({ title: A.title + ' | Ace Articles', description: desc, url: url, image: img, type: 'article', robots: live ? 'index,follow,max-image-preview:large' : 'noindex,nofollow' });
    AA.setJsonLd({
      '@context': 'https://schema.org', '@type': 'Article', mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      headline: A.title.slice(0, 110), description: desc, image: [img], datePublished: A.published_at, dateModified: A.updated_at || A.published_at,
      author: { '@type': 'Person', name: A.author.name, url: AA.SITE + AA.authorUrl({ username: A.author.username, id: A.author.id }) },
      publisher: { '@type': 'Organization', name: 'Ace Varsity', logo: { '@type': 'ImageObject', url: AA.SITE + '/images/graphic-logo.png' } },
      keywords: A.tags.map(function (t) { return t.name; }).join(', '), wordCount: A.word_count, inLanguage: 'en'
    });
  }

  function render() {
    var a = A, own = me && me.id === a.author.id, live = a.status === 'published' && a.moderation_status === 'ok' && !a.deleted;
    var notice = '';
    if (a.moderation_status === 'removed') notice = '<div class="ar-notice ar-notice--bad" role="status">This article was removed by a moderator and is visible only to you and staff.</div>';
    else if (!live) notice = '<div class="ar-notice" role="status">Preview — this article is ' + (a.deleted ? 'in your Trash' : esc(a.status)) + ' and not visible to the public.</div>';
    var updated = a.updated_at && a.published_at && new Date(a.updated_at) - new Date(a.published_at) > 3600e3 ? '<span class="ar-dot">·</span><span>Updated ' + esc(AA.fmtDate(a.updated_at)) + '</span>' : '';
    $('arArticle').innerHTML = notice +
      '<nav class="ar-crumbs" aria-label="Breadcrumb"><a href="/articles">Ace Articles</a>' + (a.tags[0] ? '<span aria-hidden="true">/</span><a href="' + esc(AA.tagUrl(a.tags[0].slug)) + '">' + esc(AA.tagLabel(a.tags[0].name)) + '</a>' : '') + '</nav>' +
      '<header class="ar-article__head"><h1>' + esc(a.title) + '</h1>' + (a.subtitle ? '<p class="ar-article__sub">' + esc(a.subtitle) + '</p>' : '') +
      '<div class="ar-byline">' + AA.avatarHTML({ author_name: a.author.name, author_avatar: a.author.avatar }, 46) +
      '<div class="ar-byline__who"><a href="' + esc(AA.authorUrl({ username: a.author.username, id: a.author.id })) + '" rel="author" data-av-uid="' + esc(a.author.id) + '">' + esc(a.author.name || 'Ace Varsity writer') + '</a>' +
      '<span><time datetime="' + esc(a.published_at || '') + '">' + esc(AA.fmtDate(a.published_at) || 'Not published') + '</time>' + updated + '<span class="ar-dot"> · </span>' + a.reading_minutes + ' min read</span></div>' +
      (own ? '' : '<button type="button" class="ar-btn ar-btn--ghost ar-btn--sm" id="arFollowBtn" aria-pressed="false">Follow</button>') + '</div></header>' +
      (a.featured_image_url ? '<figure class="ar-figure-cover"><img src="' + esc(AA.safeUrl(a.featured_image_url)) + '" alt="' + esc(a.featured_alt || '') + '" fetchpriority="high" width="1280" height="720"></figure>' : '') +
      '<div class="av-prose" id="arBody">' + SAN.clean(a.content_html) + '</div>' +
      '<div class="ar-tags" style="margin-top:2rem">' + AA.tagsHTML(a.tags, 5) + '</div>' +
      '<div class="ar-actions ar-actions--sticky" role="group" aria-label="Article actions">' +
      '<button type="button" class="ar-btn ar-btn--ghost ar-btn--sm' + (a.liked ? ' is-on' : '') + '" id="arLike" aria-pressed="' + !!a.liked + '"><i class="fas fa-heart" aria-hidden="true"></i> <span id="arLikeN">' + a.likes_count + '</span><span class="ar-sr"> likes</span></button>' +
      '<a class="ar-btn ar-btn--ghost ar-btn--sm" href="#arComments"><i class="fas fa-comment" aria-hidden="true"></i> <span id="arComN">' + a.comments_count + '</span><span class="ar-sr"> comments</span></a>' +
      '<button type="button" class="ar-btn ar-btn--ghost ar-btn--sm' + (a.bookmarked ? ' is-on' : '') + '" id="arSave" aria-pressed="' + !!a.bookmarked + '"><i class="fas fa-bookmark" aria-hidden="true"></i> <span class="ar-sr">Save</span></button>' +
      '<button type="button" class="ar-btn ar-btn--ghost ar-btn--sm" id="arShare"><i class="fas fa-share-nodes" aria-hidden="true"></i> Share</button>' +
      '<button type="button" class="ar-btn ar-btn--ghost ar-btn--sm" id="arCopy" aria-label="Copy link"><i class="fas fa-link" aria-hidden="true"></i></button>' +
      (own ? '<a class="ar-btn ar-btn--primary ar-btn--sm" href="/articles/write?id=' + encodeURIComponent(a.id) + '"><i class="fas fa-pen" aria-hidden="true"></i> Edit</a>' :
        (live ? '<button type="button" class="ar-btn ar-btn--ghost ar-btn--sm" id="arReport"><i class="fas fa-flag" aria-hidden="true"></i> <span class="ar-sr">Report</span></button>' : '')) +
      (staff && !own ? '<a class="ar-btn ar-btn--ghost ar-btn--sm" href="/articles/moderation">Moderate</a>' : '') + '</div>';

    $('arEnd').hidden = false;
    $('arEnd').innerHTML = '<div class="ar-authorbox">' + AA.avatarHTML({ author_name: a.author.name, author_avatar: a.author.avatar }, 64) +
      '<div><h3>Written by <a href="' + esc(AA.authorUrl({ username: a.author.username, id: a.author.id })) + '" data-av-uid="' + esc(a.author.id) + '">' + esc(a.author.name || 'Ace Varsity writer') + '</a></h3>' +
      (a.author.bio ? '<p>' + esc(a.author.bio) + '</p>' : '') + '<a class="ar-btn ar-btn--ghost ar-btn--sm" href="' + esc(AA.authorUrl({ username: a.author.username, id: a.author.id })) + '">View all articles</a></div></div>' +
      (live ? '<section class="ar-comments" id="arComments" aria-labelledby="arCH"><h2 id="arCH">Comments</h2><div id="arCForm"></div><div id="arCList" aria-live="polite"></div></section>' : '');
    bind(); seo();
    if (live) { loadComments(); related(); scrollProgress(); setTimeout(function () { AA.rpc('record_article_view', { p_article: a.id, p_session: sessionId() }).catch(function () {}); }, 4000); }
    moreByAuthor(live);
    // Ace Points: reading is proven server-side (time on page + scroll). Your own articles earn nothing.
    if (live && me && !own && window.AVRewards) window.AVRewards.startReading({ activity: 'read_article', refType: 'article', refId: a.id, scrollEl: '#arBody' });
  }
  function pointsRefresh() { if (window.AVRewards) setTimeout(window.AVRewards.refresh, 700); }

  async function related() {
    try {
      var rows = await AA.rpc('articles_related', { p_article: A.id, p_limit: 6 });
      if (!rows.length) return;
      $('arRelated').hidden = false; $('arRelGrid').innerHTML = rows.map(function (r) { return AA.cardHTML(r); }).join('');
    } catch (e) { /* optional section */ }
  }
  async function moreByAuthor(live) {
    if (!live) return;
    try {
      var rows = (await AA.search({ author: A.author.id, sort: 'latest', limit: 4 })).filter(function (r) { return r.id !== A.id; }).slice(0, 3);
      if (!rows.length) return;
      $('arMore').hidden = false; $('arMoreH').textContent = 'More from ' + (A.author.name || 'this author');
      $('arMoreGrid').innerHTML = rows.map(function (r) { return AA.cardHTML(r); }).join('');
    } catch (e) { /* optional */ }
  }
  function scrollProgress() {
    var bar = $('arProg'), body = $('arBody');
    function f() { var r = body.getBoundingClientRect(), t = r.height - window.innerHeight * .6; bar.style.width = Math.max(0, Math.min(100, (-r.top / Math.max(t, 1)) * 100)) + '%'; }
    window.addEventListener('scroll', f, { passive: true }); f();
  }

  /* ---------- engagement ---------- */
  async function needLogin() { if (me) return false; location.href = AA.loginUrl(); return true; }
  async function toggle(table, btn, key, countEl) {
    if (await needLogin()) return;
    var on = btn.getAttribute('aria-pressed') === 'true', c = await AA.sb();
    btn.disabled = true;
    try {
      var r = on ? await c.from(table).delete().eq('article_id', A.id).eq('user_id', me.id) : await c.from(table).insert({ article_id: A.id, user_id: me.id });
      if (r.error && r.error.code !== '23505') throw r.error;
      on = !on; btn.setAttribute('aria-pressed', String(on)); btn.classList.toggle('is-on', on);
      if (countEl) countEl.textContent = Math.max(0, +countEl.textContent + (on ? 1 : -1));
      if (key === 'save') AA.toast(on ? 'Saved to your reading list.' : 'Removed from saved.', 'success');
      if (on) pointsRefresh();
    } catch (e) { AA.toast(AA.humanError(e), 'error'); }
    btn.disabled = false;
  }
  function shared() { if (window.AVRewards) window.AVRewards.track('share_article', { refType: 'article', refId: A.id }); }
  function share() {
    var url = AA.SITE + AA.articleUrl(A.slug), t = encodeURIComponent(A.title), u = encodeURIComponent(url);
    if (navigator.share) { navigator.share({ title: A.title, url: url }).then(shared, function () {}); return; }
    var w = document.createElement('div'); w.className = 'ar-modal';
    w.innerHTML = '<div class="ar-modal__scrim"></div><div class="ar-modal__box" role="dialog" aria-modal="true" aria-labelledby="shT"><h2 id="shT">Share this article</h2><div class="ar-chips">' +
      [['WhatsApp', 'https://wa.me/?text=' + t + '%20' + u], ['X / Twitter', 'https://twitter.com/intent/tweet?text=' + t + '&url=' + u], ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + u], ['LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + u], ['Telegram', 'https://t.me/share/url?url=' + u + '&text=' + t]]
        .map(function (s) { return '<a class="ar-chip" target="_blank" rel="noopener noreferrer" href="' + esc(s[1]) + '">' + s[0] + '</a>'; }).join('') +
      '</div><div class="ar-modal__actions" style="margin-top:1rem"><button class="ar-btn ar-btn--ghost" type="button">Close</button></div></div>';
    w.querySelectorAll('a.ar-chip').forEach(function (a) { a.addEventListener('click', shared); });
    document.body.appendChild(w); var b = w.querySelector('button'); b.focus();
    function close() { w.remove(); }
    b.onclick = close; w.querySelector('.ar-modal__scrim').onclick = close; w.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  }
  function copyLink() {
    var url = AA.SITE + AA.articleUrl(A.slug);
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { AA.toast('Link copied.', 'success'); }, function () { window.prompt('Copy this link', url); });
  }
  async function report() {
    if (await needLogin()) return;
    var w = document.createElement('div'); w.className = 'ar-modal';
    w.innerHTML = '<div class="ar-modal__scrim"></div><form class="ar-modal__box" role="dialog" aria-modal="true" aria-labelledby="rpT"><h2 id="rpT">Report this article</h2>' +
      '<label class="ar-field"><span>Reason</span><select id="rpR" required><option value="">Choose a reason</option><option value="spam">Spam or advertising</option><option value="harassment">Harassment or bullying</option><option value="hate">Hate speech</option><option value="misinformation">Misinformation</option><option value="copyright">Copyright infringement</option><option value="sexual">Sexual content</option><option value="violence">Violence</option><option value="other">Something else</option></select></label>' +
      '<label class="ar-field"><span>Details (optional)</span><textarea id="rpD" rows="3" maxlength="1000"></textarea></label><p class="ar-error" id="rpE" role="alert"></p>' +
      '<div class="ar-modal__actions"><button type="button" class="ar-btn ar-btn--ghost" data-x>Cancel</button><button type="submit" class="ar-btn ar-btn--primary">Send report</button></div></form>';
    document.body.appendChild(w); w.querySelector('select').focus();
    function close() { w.remove(); }
    w.querySelector('[data-x]').onclick = close; w.querySelector('.ar-modal__scrim').onclick = close; w.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    w.querySelector('form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var reason = $('rpR').value; if (!reason) { $('rpE').textContent = 'Please choose a reason.'; return; }
      var c = await AA.sb();
      var r = await c.from('article_reports').insert({ article_id: A.id, reporter_id: me.id, reason: reason, details: $('rpD').value.trim() || null });
      if (r.error) { $('rpE').textContent = r.error.code === '23505' ? 'You have already reported this article. Thank you.' : AA.humanError(r.error); return; }
      close(); AA.toast('Thanks. A moderator will review this article.', 'success');
    });
  }

  /* ---------- comments ---------- */
  function commentHTML(c, replies) {
    return '<div class="ar-comment" id="c-' + esc(c.id) + '">' + AA.avatarHTML({ author_name: c.author_name, author_avatar: c.author_avatar }, 36) +
      '<div><div class="ar-comment__head"><strong' + (c.author_id ? ' data-av-uid="' + esc(c.author_id) + '"' : '') + '>' + esc(c.author_name || 'Member') + '</strong><time datetime="' + esc(c.created_at) + '">' + esc(AA.timeAgo(c.created_at)) + '</time></div>' +
      '<p class="ar-comment__body">' + esc(c.body) + '</p><div class="ar-comment__acts">' +
      (!c.parent_id ? '<button type="button" data-reply="' + esc(c.id) + '">Reply</button>' : '') +
      (c.can_delete ? '<button type="button" data-del="' + esc(c.id) + '">Delete</button>' : '') + '</div><div data-rform="' + esc(c.id) + '"></div></div>' +
      (replies && replies.length ? '<div class="ar-replies">' + replies.map(function (r) { return commentHTML(r); }).join('') + '</div>' : '') + '</div>';
  }
  function formHTML(parent) {
    return '<form class="ar-cform" data-cform="' + (parent || '') + '"><label class="ar-sr" for="cb' + (parent || 'top') + '">' + (parent ? 'Your reply' : 'Add a comment') + '</label>' +
      '<textarea id="cb' + (parent || 'top') + '" maxlength="2000" required placeholder="' + (parent ? 'Write a reply…' : 'Share your thoughts respectfully…') + '"></textarea>' +
      '<div class="ar-cform__row"><span class="ar-error" role="alert"></span><button type="submit" class="ar-btn ar-btn--primary ar-btn--sm">' + (parent ? 'Reply' : 'Post comment') + '</button></div></form>';
  }
  async function loadComments() {
    $('arCForm').innerHTML = me ? formHTML() : '<p><a href="' + esc(AA.loginUrl()) + '" class="ar-btn ar-btn--ghost ar-btn--sm">Log in to comment</a></p>';
    try {
      comments = await AA.rpc('article_comments_list', { p_article: A.id, p_limit: 200, p_offset: 0 });
      var top = comments.filter(function (c) { return !c.parent_id; });
      $('arCList').innerHTML = top.length ? top.map(function (c) { return commentHTML(c, comments.filter(function (r) { return r.parent_id === c.id; })); }).join('') : '<p class="ar-help">No comments yet. Start the conversation.</p>';
      $('arComN').textContent = comments.length;
    } catch (e) { $('arCList').innerHTML = AA.errorHTML(AA.humanError(e)); }
  }
  async function postComment(form) {
    var ta = form.querySelector('textarea'), err = form.querySelector('.ar-error'), btn = form.querySelector('button'), body = ta.value.trim();
    err.textContent = ''; if (!body) { err.textContent = 'Write something first.'; return; }
    btn.disabled = true;
    var c = await AA.sb();
    var r = await c.from('article_comments').insert({ article_id: A.id, author_id: me.id, parent_id: form.dataset.cform || null, body: body });
    btn.disabled = false;
    if (r.error) { err.textContent = AA.humanError(r.error, 'Could not post your comment.'); return; }
    ta.value = ''; AA.toast('Comment posted.', 'success'); loadComments(); pointsRefresh();
  }

  function bind() {
    var root = $('arArticle');
    $('arLike').addEventListener('click', function (e) { toggle('article_likes', e.currentTarget, 'like', $('arLikeN')); });
    $('arSave').addEventListener('click', function (e) { toggle('article_bookmarks', e.currentTarget, 'save'); });
    $('arShare').addEventListener('click', share); $('arCopy').addEventListener('click', copyLink);
    var rp = $('arReport'); if (rp) rp.addEventListener('click', report);
    var fb = $('arFollowBtn');
    if (fb) {
      var on = false, paint = function () { fb.setAttribute('aria-pressed', String(on)); fb.textContent = on ? 'Following' : 'Follow'; fb.className = 'ar-btn ar-btn--sm ' + (on ? 'ar-btn--ghost' : 'ar-btn--primary'); };
      paint(); AA.isFollowing(A.author.id).then(function (v) { on = v; paint(); }).catch(function () {});
      fb.addEventListener('click', async function () {
        if (await needLogin()) return; fb.disabled = true;
        try { await AA.setFollow(A.author.id, !on); on = !on; paint(); } catch (e) { AA.toast(AA.humanError(e, 'Could not update follow.'), 'error'); }
        fb.disabled = false;
      });
    }
    var end = $('arEnd');
    end.addEventListener('submit', function (e) { var f = e.target.closest('[data-cform]'); if (f) { e.preventDefault(); postComment(f); } });
    end.addEventListener('click', async function (e) {
      var rep = e.target.closest('[data-reply]'), del = e.target.closest('[data-del]');
      if (rep) {
        if (!me) { location.href = AA.loginUrl(); return; }
        var slot = end.querySelector('[data-rform="' + rep.dataset.reply + '"]');
        slot.innerHTML = slot.innerHTML ? '' : formHTML(rep.dataset.reply); var ta = slot.querySelector('textarea'); if (ta) ta.focus();
      }
      if (del) {
        var ok = await AA.confirm({ title: 'Delete this comment?', body: 'Replies to it will be deleted too.', confirm: 'Delete', danger: true });
        if (!ok) return;
        var c = await AA.sb(), r = await c.from('article_comments').delete().eq('id', del.dataset.del);
        if (r.error) AA.toast(AA.humanError(r.error), 'error'); else { AA.toast('Comment deleted.', 'success'); loadComments(); }
      }
    });
    AA.onRetry(end, loadComments);
  }

  document.addEventListener('DOMContentLoaded', async function () {
    AA.mountChrome();
    var slug = AA.slugFromPath();
    if (!slug) { notFound(); return; }
    try {
      me = await AA.user(); staff = await AA.isStaff();
      A = await AA.rpc('article_get', { p_slug: slug });
    } catch (e) { $('arArticle').innerHTML = AA.errorHTML(AA.humanError(e)); AA.onRetry($('arArticle'), function () { location.reload(); }); return; }
    if (!A || !A.id) { notFound(); return; }
    if (A.slug !== slug) history.replaceState(null, '', AA.articleUrl(A.slug));
    render();
  });
})();
