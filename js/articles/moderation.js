/* Ace Articles — staff moderation queue */
(function () {
  'use strict';
  var AA = window.AceArticles, esc = AA.esc, $ = AA.$;
  var status = 'open', ADMIN = false;
  var REASONS = { spam: 'Spam', harassment: 'Harassment', hate: 'Hate speech', misinformation: 'Misinformation', copyright: 'Copyright', sexual: 'Sexual content', violence: 'Violence', other: 'Other' };

  async function load() {
    var list = $('mdList'); list.innerHTML = AA.skeleton('row', 2);
    try {
      var rows = await AA.rpc('article_moderation_queue', { p_status: status, p_limit: 100 });
      list.innerHTML = rows.length ? rows.map(function (r) {
        return '<article class="ar-mine__item" style="grid-template-columns:1fr auto"><div><h3 class="ar-mine__t"><a href="' + esc(AA.articleUrl(r.slug || '')) + '" target="_blank" rel="noopener">' + esc(r.title || 'Untitled') + '</a></h3>' +
          '<div class="ar-mine__meta"><span class="ar-pill ar-pill--' + (r.moderation_status === 'removed' ? 'removed' : 'draft') + '">' + (r.moderation_status === 'removed' ? 'removed' : 'live') + '</span><span>By ' + esc(r.author_name || 'unknown') + '</span><span>Reason: <strong>' + esc(REASONS[r.reason] || r.reason) + '</strong></span><span>Reported by ' + esc(r.reporter_name || 'a reader') + ' ' + esc(AA.timeAgo(r.reported_at)) + '</span><span>' + r.report_count + ' open report(s)</span></div>' +
          (r.details ? '<p style="margin:.4rem 0 0">' + esc(r.details) + '</p>' : '') + '</div><div class="ar-mine__acts">' +
          (r.moderation_status === 'removed' ? '<button class="ar-btn ar-btn--ghost ar-btn--sm" data-a="restore" data-id="' + r.article_id + '">Restore</button>' : '<button class="ar-btn ar-btn--danger ar-btn--sm" data-a="remove" data-id="' + r.article_id + '">Remove</button>') +
          (r.report_status === 'open' ? '<button class="ar-btn ar-btn--ghost ar-btn--sm" data-a="dismiss" data-id="' + r.article_id + '" data-rep="' + r.report_id + '">Dismiss</button>' : '<span class="ar-pill">' + esc(r.report_status) + '</span>') + '</div></article>';
      }).join('') : AA.emptyHTML('fa-shield-halved', 'Nothing to review', status === 'open' ? 'There are no open reports.' : 'No reports in this view.');
    } catch (e) { list.innerHTML = AA.errorHTML(AA.humanError(e)); }
  }
  async function moderate(a, id, report, reasonGiven) {
    var reason = reasonGiven || null;
    if (a === 'remove' && !reason) {
      var d = await AA.confirm({ title: 'Remove this article?', body: 'It will disappear from the site immediately and the author will be notified.', input: 'Reason (shown to the author)', confirm: 'Remove article', danger: true });
      if (!d.ok) return; if (!d.value) { AA.toast('A reason is required.', 'error'); return; } reason = d.value;
    }
    try { await AA.rpc('article_moderate', { p_article: id, p_action: a, p_reason: reason, p_report: report || null }); AA.toast('Done.', 'success'); load(); }
    catch (e) { AA.toast(AA.humanError(e, e.message), 'error'); }
  }
  document.addEventListener('DOMContentLoaded', async function () {
    AA.mountChrome();
    var u = await AA.user(); if (!u) { location.href = AA.loginUrl(); return; }
    if (!(await AA.isStaff())) { $('mdList').innerHTML = AA.emptyHTML('fa-lock', 'Staff only', 'You do not have access to moderation.', '<a class="ar-btn ar-btn--primary" href="/articles">Back to articles</a>'); $('mdCurate').hidden = true; return; }
    var _r = await AA.role(); ADMIN = _r === 'admin' || _r === 'super_admin';
    $('mdTabs').innerHTML = [['open', 'Open'], ['actioned', 'Actioned'], ['dismissed', 'Dismissed'], ['all', 'All']].map(function (t, i) { return '<button type="button" role="tab" data-s="' + t[0] + '" aria-selected="' + (i === 0) + '">' + t[1] + '</button>'; }).join('');
    $('mdTabs').addEventListener('click', function (e) { var b = e.target.closest('[data-s]'); if (!b) return; status = b.dataset.s; $('mdTabs').querySelectorAll('[role=tab]').forEach(function (t) { t.setAttribute('aria-selected', String(t === b)); }); load(); });
    $('mdList').addEventListener('click', function (e) { var b = e.target.closest('[data-a]'); if (b) moderate(b.dataset.a, b.dataset.id, b.dataset.rep); });
    AA.onRetry($('mdList'), load);
    $('mdCurate').addEventListener('click', async function (e) {
      var b = e.target.closest('[data-a]'); if (!b) return;
      var typed = $('mdSlug').value.trim(), qs = typed.match(/[?&]s=([^&#]+)/), raw = qs ? decodeURIComponent(qs[1]) : typed.replace(/^https?:\/\/[^\/]+/, '').replace(/^\/articles\//, '').replace(/\/$/, '');
      if (!raw) { AA.toast('Enter an article link or slug.', 'error'); return; }
      if (/^(feature|unfeature|pick|unpick)$/.test(b.dataset.a) && !ADMIN) { AA.toast('Only administrators can curate the homepage.', 'error'); return; }
      try { var art = await AA.rpc('article_get', { p_slug: raw }); if (!art) { AA.toast('No article with that slug.', 'error'); return; } moderate(b.dataset.a, art.id); }
      catch (err) { AA.toast(AA.humanError(err), 'error'); }
    });
    load();
  });
})();
