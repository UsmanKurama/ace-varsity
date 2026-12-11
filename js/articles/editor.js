/* ============================================================
   Ace Articles — editor  (pages/articles/write.html)
   Rich text (contenteditable + execCommand), images, hashtags,
   autosave for drafts, preview, publish / update / unpublish.
   Text + images only. No video.
   ============================================================ */
(function () {
  'use strict';
  var AA = window.AceArticles, SAN = window.AceSanitize;
  var $ = AA.$, esc = AA.esc;

  var st = {
    id: null, isNew: true, user: null, status: 'draft', slug: null, moderation: 'ok', removedReason: '',
    coverUrl: '', coverThumb: '', coverAlt: '', coverPaths: [],
    tags: [], tagsDirty: false, dirty: false, saving: false, savedAt: null, savedOnce: false, previewing: false,
    range: null, figure: null, authorName: ''
  };
  var surface, titleEl, subEl, statusEl, saveBtn, pubBtn, unpubBtn, figbar;
  var autosave = AA.debounce(function () { if (canAutosave()) save(null, true); }, 2500);
  var backup = AA.debounce(writeBackup, 800);

  var BLOCKS = [['p', 'Paragraph'], ['h2', 'Heading'], ['h3', 'Subheading'], ['blockquote', 'Quote'], ['pre', 'Code block']];
  var SIZES = [['3', 'Normal'], ['2', 'Small'], ['5', 'Large'], ['6', 'Huge']];
  var SWATCH = { fore: '#0F172A', back: '#FDE68A' };

  /* ---------------- helpers ---------------- */
  function words() { var t = (surface.textContent || '').trim(); return t ? t.split(/\s+/).length : 0; }
  function setStatus(text, state) { statusEl.textContent = text; statusEl.setAttribute('data-state', state || ''); }
  function hhmm(d) { return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  function canAutosave() { return st.status !== 'published' && st.moderation === 'ok' && !st.previewing && (titleEl.value.trim() || words() > 0 || st.coverUrl); }
  function mark() {
    st.dirty = true;
    surface.setAttribute('data-empty', words() === 0 && !surface.querySelector('figure, hr, table') ? 'true' : 'false');
    updateCounts();
    setStatus(st.status === 'published' ? 'Unpublished changes (not live until you press Update)' : 'Unsaved changes…', 'dirty');
    backup(); autosave();
  }
  function updateCounts() {
    var w = words();
    $('edWords').textContent = w.toLocaleString();
    $('edRead').textContent = Math.max(1, Math.ceil(w / 220)) + ' min';
  }
  function backupKey() { return 'av-article-backup:' + (st.savedOnce || !st.isNew ? st.id : 'new'); }
  function writeBackup() {
    if (!st.dirty) return;
    AA.store('set', backupKey(), JSON.stringify({
      t: Date.now(), title: titleEl.value, subtitle: subEl.value, html: surface.innerHTML,
      tags: st.tags, cover: st.coverUrl, thumb: st.coverThumb, alt: st.coverAlt
    }));
  }
  function grow(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }
  function focusSurface() { surface.focus({ preventScroll: true }); }

  /* ---------------- selection ---------------- */
  function inSurface(node) { return node && (surface === node || surface.contains(node)); }
  function saveRange() {
    var sel = window.getSelection();
    if (sel.rangeCount && inSurface(sel.anchorNode)) st.range = sel.getRangeAt(0).cloneRange();
  }
  document.addEventListener('selectionchange', function () { saveRange(); if (st.range) refreshToolbar(); });
  function restoreRange() {
    focusSurface();
    if (st.range) { var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(st.range); }
  }
  function exec(cmd, val, css) {
    restoreRange();
    try { document.execCommand('styleWithCSS', false, !!css); } catch (e) { /* older engines */ }
    document.execCommand(cmd, false, val == null ? null : val);
    mark(); refreshToolbar();
  }

  /* ---------------- toolbar ---------------- */
  function buildToolbar() {
    var fonts = AA.FONTS, groups = {};
    fonts.forEach(function (f) { (groups[f.group] = groups[f.group] || []).push(f); });
    var fontOpts = '<option value="">Font</option>' + Object.keys(groups).map(function (g) {
      return '<optgroup label="' + g + '">' + groups[g].map(function (f) { return '<option value="' + esc(f.label) + '" style="font-family:' + esc(f.css) + '">' + esc(f.label) + '</option>'; }).join('') + '</optgroup>';
    }).join('');
    function b(cmd, icon, label, extra) {
      return '<button type="button" class="ed-tb" data-cmd="' + cmd + '" aria-label="' + label + '" title="' + label + '"' + (extra || '') + '><i class="fas ' + icon + '" aria-hidden="true"></i></button>';
    }
    $('edToolbar').innerHTML =
      '<div class="ed-group"><select class="ed-sel" id="edBlock" aria-label="Paragraph style">' + BLOCKS.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select>' +
      '<select class="ed-sel" id="edFont" aria-label="Font">' + fontOpts + '</select>' +
      '<select class="ed-sel" id="edSize" aria-label="Text size">' + SIZES.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="ed-group">' + b('bold', 'fa-bold', 'Bold (Ctrl+B)', ' aria-pressed="false"') + b('italic', 'fa-italic', 'Italic (Ctrl+I)', ' aria-pressed="false"') +
      b('underline', 'fa-underline', 'Underline (Ctrl+U)', ' aria-pressed="false"') + b('strikeThrough', 'fa-strikethrough', 'Strikethrough', ' aria-pressed="false"') +
      b('code', 'fa-code', 'Inline code') + '</div>' +
      '<div class="ed-group"><label class="ed-tb ed-color" title="Text colour"><i class="fas fa-font" aria-hidden="true"></i><span class="ed-swatch" id="swFore"></span><input type="color" id="edFore" value="#0f172a" aria-label="Text colour"></label>' +
      '<label class="ed-tb ed-color" title="Highlight colour"><i class="fas fa-highlighter" aria-hidden="true"></i><span class="ed-swatch" id="swBack" style="--sw:#FDE68A"></span><input type="color" id="edBack" value="#fde68a" aria-label="Highlight colour"></label></div>' +
      '<div class="ed-group">' + b('justifyLeft', 'fa-align-left', 'Align left') + b('justifyCenter', 'fa-align-center', 'Align centre') + b('justifyRight', 'fa-align-right', 'Align right') + b('justifyFull', 'fa-align-justify', 'Justify') + '</div>' +
      '<div class="ed-group">' + b('insertUnorderedList', 'fa-list-ul', 'Bulleted list', ' aria-pressed="false"') + b('insertOrderedList', 'fa-list-ol', 'Numbered list', ' aria-pressed="false"') +
      b('quote', 'fa-quote-left', 'Quotation') + b('hr', 'fa-minus', 'Divider') + '</div>' +
      '<div class="ed-group">' + b('link', 'fa-link', 'Insert link (Ctrl+K)') + b('unlink', 'fa-link-slash', 'Remove link') + b('image', 'fa-image', 'Insert image') + b('table', 'fa-table', 'Insert table') + '</div>' +
      '<div class="ed-group">' + b('undo', 'fa-rotate-left', 'Undo') + b('redo', 'fa-rotate-right', 'Redo') + b('removeFormat', 'fa-eraser', 'Clear formatting') + '</div>';
    $('swFore').style.setProperty('--sw', SWATCH.fore);
  }
  function refreshToolbar() {
    ['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList'].forEach(function (c) {
      var btn = document.querySelector('[data-cmd="' + c + '"]'); if (!btn) return;
      var on = false; try { on = document.queryCommandState(c); } catch (e) { /* ignore */ }
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var v = ''; try { v = String(document.queryCommandValue('formatBlock') || '').toLowerCase().replace(/[<>]/g, ''); } catch (e) { /* ignore */ }
    var sel = $('edBlock'); if (sel) sel.value = BLOCKS.some(function (x) { return x[0] === v; }) ? v : 'p';
  }
  function toggleInlineCode() {
    restoreRange();
    var sel = window.getSelection(); if (!sel.rangeCount || sel.isCollapsed) { AA.toast('Select some text first, then press Inline code.'); return; }
    var r = sel.getRangeAt(0), anc = r.commonAncestorContainer; anc = anc.nodeType === 1 ? anc : anc.parentNode;
    var existing = anc.closest && anc.closest('code');
    if (existing && inSurface(existing)) { var p = existing.parentNode; while (existing.firstChild) p.insertBefore(existing.firstChild, existing); existing.remove(); }
    else { var c = document.createElement('code'); try { r.surroundContents(c); } catch (e) { AA.toast('Select text within a single paragraph to mark it as code.'); return; } }
    mark();
  }
  function onToolbar(e) {
    var btn = e.target.closest('[data-cmd]'); if (!btn) return;
    var c = btn.getAttribute('data-cmd');
    switch (c) {
      case 'code': toggleInlineCode(); break;
      case 'quote': restoreRange(); var cur = ''; try { cur = String(document.queryCommandValue('formatBlock')).toLowerCase(); } catch (x) { /* */ } exec('formatBlock', /blockquote/.test(cur) ? 'p' : 'blockquote'); break;
      case 'hr': exec('insertHorizontalRule'); ensureTrailingParagraph(); break;
      case 'link': openLinkDialog(); break;
      case 'unlink': exec('unlink'); break;
      case 'image': $('edImgInput').click(); break;
      case 'table': openTableDialog(); break;
      case 'justifyLeft': case 'justifyCenter': case 'justifyRight': case 'justifyFull': exec(c, null, true); break;
      default: exec(c);
    }
  }

  /* ---------------- dialogs ---------------- */
  function dialog(title, bodyHTML, okLabel, onOk) {
    return new Promise(function (resolve) {
      var w = document.createElement('div'); w.className = 'ed-dialog';
      w.innerHTML = '<div class="ed-dialog__scrim"></div><form class="ed-dialog__box" role="dialog" aria-modal="true" aria-labelledby="edDlgT" novalidate><h2 id="edDlgT">' + esc(title) + '</h2>' + bodyHTML +
        '<p class="ar-error" id="edDlgErr" role="alert"></p><div class="ed-dialog__acts"><button type="button" class="ar-btn ar-btn--ghost" data-x="cancel">Cancel</button><button type="submit" class="ar-btn ar-btn--primary">' + esc(okLabel) + '</button></div></form>';
      var prev = document.activeElement; document.body.appendChild(w); document.body.classList.add('ar-lock');
      var first = w.querySelector('input, select, textarea'); if (first) first.focus();
      function close(v) { w.remove(); document.body.classList.remove('ar-lock'); document.removeEventListener('keydown', key, true); if (prev && prev.focus) prev.focus(); resolve(v); }
      function key(e) { if (e.key === 'Escape') { e.preventDefault(); close(null); } }
      document.addEventListener('keydown', key, true);
      w.querySelector('[data-x="cancel"]').addEventListener('click', function () { close(null); });
      w.querySelector('.ed-dialog__scrim').addEventListener('click', function () { close(null); });
      w.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        var err = onOk(w);
        if (typeof err === 'string') { w.querySelector('#edDlgErr').textContent = err; return; }
        close(err);
      });
    });
  }
  async function openLinkDialog() {
    restoreRange();
    var sel = window.getSelection(), hasText = sel.rangeCount && !sel.isCollapsed, saved = st.range;
    var anc = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentNode);
    var a = anc && anc.closest ? anc.closest('a') : null;
    var res = await dialog('Insert link',
      '<label class="ar-field"><span>Web address</span><input id="lkUrl" type="url" inputmode="url" placeholder="https://example.com" value="' + esc(a ? a.getAttribute('href') : '') + '" required></label>' +
      (hasText ? '' : '<label class="ar-field"><span>Link text</span><input id="lkTxt" type="text" maxlength="120" placeholder="What readers will click"></label>'),
      'Add link', function (w) {
        var u = w.querySelector('#lkUrl').value.trim();
        if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[\/#]/.test(u)) u = 'https://' + u;
        if (!SAN.linkAllowed(u)) return 'Enter a valid link starting with https://, http:// or mailto:';
        var t = w.querySelector('#lkTxt'); if (t && !t.value.trim()) return 'Add the text readers should click.';
        return { url: u, text: t ? t.value.trim() : '' };
      });
    if (!res) return;
    st.range = saved; restoreRange();
    if (res.text) exec('insertHTML', '<a href="' + esc(res.url) + '">' + esc(res.text) + '</a>&nbsp;'); else exec('createLink', res.url);
  }
  async function openTableDialog() {
    var saved = st.range;
    var res = await dialog('Insert table',
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:.8rem"><label class="ar-field"><span>Rows</span><input id="tbR" type="number" min="1" max="12" value="3"></label>' +
      '<label class="ar-field"><span>Columns</span><input id="tbC" type="number" min="1" max="6" value="3"></label></div>' +
      '<label style="display:flex;gap:.5rem;align-items:center"><input id="tbH" type="checkbox" checked> First row is a header</label>',
      'Insert', function (w) {
        var r = +w.querySelector('#tbR').value, c = +w.querySelector('#tbC').value;
        if (!(r >= 1 && r <= 12 && c >= 1 && c <= 6)) return 'Choose 1–12 rows and 1–6 columns.';
        return { r: r, c: c, h: w.querySelector('#tbH').checked };
      });
    if (!res) return;
    var html = '<table><tbody>';
    for (var i = 0; i < res.r; i++) { html += '<tr>'; for (var j = 0; j < res.c; j++) html += (res.h && i === 0 ? '<th>Heading</th>' : '<td><br></td>'); html += '</tr>'; }
    st.range = saved; exec('insertHTML', html + '</tbody></table><p><br></p>');
  }
  function ensureTrailingParagraph() {
    var last = surface.lastElementChild;
    if (!last || !/^(P|H2|H3|H4|UL|OL|BLOCKQUOTE|PRE)$/.test(last.tagName)) surface.appendChild(Object.assign(document.createElement('p'), { innerHTML: '<br>' }));
  }

  /* ---------------- persistence ---------------- */
  function payload() {
    return {
      title: titleEl.value.trim().slice(0, 200), subtitle: subEl.value.trim().slice(0, 300) || null,
      content_html: SAN.clean(surface.innerHTML),
      featured_image_url: st.coverUrl || null, featured_thumb_url: st.coverThumb || null,
      featured_alt: st.coverAlt.trim().slice(0, 300) || null
    };
  }
  async function persist(target) {
    var c = await AA.sb(), p = payload(), row;
    if (!st.savedOnce && st.isNew) {
      var ins = await c.from('articles').insert(Object.assign({ id: st.id, author_id: st.user.id, status: target || 'draft' }, p))
        .select('id, slug, status, published_at').single();
      if (ins.error) throw ins.error;
      row = ins.data; st.savedOnce = true;
      AA.store('del', 'av-article-backup:new');
      history.replaceState(null, '', '/articles/write?id=' + encodeURIComponent(st.id));
    } else {
      var upd = Object.assign({}, p); if (target) upd.status = target;
      var u = await c.from('articles').update(upd).eq('id', st.id).select('id, slug, status, published_at').single();
      if (u.error) throw u.error;
      row = u.data;
    }
    if (st.tagsDirty || (row && !st.tagsSynced && st.tags.length)) {
      var t = await c.rpc('article_set_tags', { p_article: st.id, p_tags: st.tags.map(function (x) { return x.name; }) });
      if (t.error) throw t.error;
      st.tagsDirty = false; st.tagsSynced = true;
    }
    st.status = row.status; st.slug = row.slug;
    return row;
  }
  async function save(target, silent) {
    if (st.saving) return null;
    st.saving = true; setStatus('Saving…', 'saving');
    try {
      var row = await persist(target);
      st.dirty = false; st.savedAt = new Date();
      AA.store('del', backupKey());
      renderChrome();
      setStatus(st.status === 'published' ? 'Published · saved ' + hhmm(st.savedAt) : 'Draft saved ' + hhmm(st.savedAt), '');
      if (!silent) AA.toast(st.status === 'published' ? 'Changes saved.' : 'Draft saved.', 'success');
      return row;
    } catch (err) {
      console.error('Save failed:', err);
      setStatus('Save failed — your work is backed up on this device. Tap Save draft to retry.', 'error');
      if (!silent) AA.toast(AA.humanError(err, 'Could not save. Please try again.'), 'error');
      return null;
    } finally { st.saving = false; }
  }
  function validateForPublish() {
    var t = titleEl.value.trim();
    if (t.length < 3) { titleEl.focus(); return 'Add a title of at least 3 characters.'; }
    if (words() < 20) { focusSurface(); return 'Write at least 20 words before publishing.'; }
    return '';
  }
  async function publish() {
    var bad = validateForPublish(); if (bad) { AA.toast(bad, 'error'); return; }
    if (!st.tags.length) {
      var ok = await AA.confirm({ title: 'Publish without hashtags?', body: 'Hashtags are how readers discover your article. You can still publish now and add them later.', confirm: 'Publish anyway', cancel: 'Add hashtags' });
      if (!ok) { $('edTagInput').focus(); return; }
    }
    var wasLive = st.status === 'published';
    pubBtn.disabled = true;
    var row = await save('published', false);
    pubBtn.disabled = false;
    if (!row) return;
    if (!wasLive) showPublished();
  }
  async function unpublish() {
    var ok = await AA.confirm({ title: 'Unpublish this article?', body: 'It will disappear from Ace Articles, search and topic pages. Your text and images stay safe as an unpublished article and you can publish again any time.', confirm: 'Unpublish', danger: true });
    if (!ok) return;
    if (await save('unpublished', true)) AA.toast('Article unpublished.', 'success');
  }
  function showPublished() {
    var url = AA.SITE + AA.articleUrl(st.slug);
    var w = document.createElement('div'); w.className = 'ed-dialog';
    w.innerHTML = '<div class="ed-dialog__scrim"></div><div class="ed-dialog__box" role="dialog" aria-modal="true" aria-labelledby="edPubT"><h2 id="edPubT"><i class="fas fa-circle-check" style="color:var(--ar-ok)" aria-hidden="true"></i> Your article is live</h2>' +
      '<p>Readers can now find it on Ace Articles, in search and under its hashtags.</p><label class="ar-field"><span>Link</span><input readonly value="' + esc(url) + '" id="edPubUrl"></label>' +
      '<div class="ed-dialog__acts"><button type="button" class="ar-btn ar-btn--ghost" data-x="copy">Copy link</button><button type="button" class="ar-btn ar-btn--ghost" data-x="stay">Keep editing</button><a class="ar-btn ar-btn--primary" href="' + esc(AA.articleUrl(st.slug)) + '">View article</a></div></div>';
    document.body.appendChild(w);
    w.querySelector('a').focus();
    w.addEventListener('click', function (e) {
      var x = e.target.closest('[data-x]');
      if (e.target.classList.contains('ed-dialog__scrim') || (x && x.dataset.x === 'stay')) w.remove();
      if (x && x.dataset.x === 'copy') { navigator.clipboard.writeText(url).then(function () { AA.toast('Link copied.', 'success'); }, function () { $('edPubUrl').select(); }); }
    });
    w.addEventListener('keydown', function (e) { if (e.key === 'Escape') w.remove(); });
  }
  function renderChrome() {
    var live = st.status === 'published';
    pubBtn.innerHTML = live ? '<i class="fas fa-cloud-arrow-up" aria-hidden="true"></i> Update' : '<i class="fas fa-paper-plane" aria-hidden="true"></i> Publish';
    saveBtn.hidden = live; unpubBtn.hidden = !live;
    $('edLive').hidden = !live || !st.slug; if (st.slug) $('edLive').href = AA.articleUrl(st.slug);
    $('edAutoNote').hidden = !live;
    var banner = $('edRemoved');
    banner.hidden = st.moderation !== 'removed';
    if (st.moderation === 'removed') {
      banner.textContent = 'A moderator removed this article' + (st.removedReason ? ': ' + st.removedReason : '.') + ' It cannot be republished. Contact support if you think this was a mistake.';
      pubBtn.disabled = true;
    }
  }

  /* ---------------- images ---------------- */
  async function ensureRow() {
    if (st.savedOnce || !st.isNew) return true;
    var row = await save(null, true);
    return !!row;
  }
  async function recordMedia(up, alt) {
    var c = await AA.sb();
    var r = await c.from('article_media').insert({ article_id: st.id, owner_id: st.user.id, path: up.path, width: up.width, height: up.height, alt_text: alt || null });
    if (r.error) console.warn('Could not record media row:', r.error.message);
  }
  async function removeMedia(paths) {
    if (!paths || !paths.length) return;
    try {
      var c = await AA.sb();
      await c.storage.from(AA.IMG_BUCKET).remove(paths);
      await c.from('article_media').delete().in('path', paths);
    } catch (e) { /* cleanup is best effort */ }
  }
  function pathFromUrl(u) { var p = AA.storagePrefix(); return u && u.indexOf(p) === 0 ? decodeURIComponent(u.slice(p.length)) : ''; }

  async function insertImages(files) {
    files = Array.prototype.slice.call(files || []);
    if (!files.length) return;
    if (!(await ensureRow())) { AA.toast('Could not prepare your draft for uploads. Try again.', 'error'); return; }
    var anchor = st.range; 
    for (var i = 0; i < files.length; i++) {
      var f = files[i], err = AA.validateImage(f);
      if (err) { AA.toast(f.name + ': ' + err, 'error'); continue; }
      var tmp = 'tmp' + Date.now() + i, local = URL.createObjectURL(f);
      st.range = anchor; restoreRange();
      document.execCommand('insertHTML', false,
        '<figure class="av-fig av-a-center av-w-l is-uploading" contenteditable="false" data-tmp="' + tmp + '"><img src="' + local + '" alt=""><figcaption contenteditable="true"></figcaption></figure><p><br></p>');
      var fig = surface.querySelector('[data-tmp="' + tmp + '"]');
      try {
        var enc = await AA.processImage(f, { maxW: 1400 });
        var up = await AA.uploadImage(st.user.id, st.id, enc.main, 'body');
        var img = fig.querySelector('img');
        img.src = up.url; img.width = up.width; img.height = up.height;
        fig.classList.remove('is-uploading'); fig.removeAttribute('data-tmp');
        await recordMedia(up, '');
        if (i === files.length - 1) selectFigure(fig);
        mark();
      } catch (e) {
        console.error(e); if (fig) fig.remove();
        AA.toast(AA.humanError(e, 'Image upload failed.'), 'error');
      } finally { URL.revokeObjectURL(local); }
      var sel = window.getSelection(); if (sel.rangeCount) anchor = sel.getRangeAt(0).cloneRange();
    }
  }
  function selectFigure(fig) {
    deselectFigure();
    st.figure = fig; fig.classList.add('is-sel');
    var img = fig.querySelector('img'), has = function (c) { return fig.classList.contains(c); };
    figbar.innerHTML =
      ['s:Small', 'm:Medium', 'l:Full'].map(function (x) { var k = x.split(':'); return '<button type="button" data-fb="w-' + k[0] + '" aria-pressed="' + has('av-w-' + k[0]) + '">' + k[1] + '</button>'; }).join('') + '<span class="sep"></span>' +
      ['left:fa-align-left:Align left', 'center:fa-align-center:Centre', 'right:fa-align-right:Align right'].map(function (x) { var k = x.split(':'); return '<button type="button" data-fb="a-' + k[0] + '" aria-label="' + k[2] + '" aria-pressed="' + has('av-a-' + k[0]) + '"><i class="fas ' + k[1] + '" aria-hidden="true"></i></button>'; }).join('') + '<span class="sep"></span>' +
      '<input type="text" id="fbAlt" maxlength="300" placeholder="Alt text: describe the image" aria-label="Image description (alt text)" value="' + esc(img.getAttribute('alt') || '') + '" style="height:36px;border-radius:7px;border:0;padding:0 .6rem;min-width:170px;max-width:240px;background:#1E293B;color:#fff">' +
      '<span class="sep"></span><button type="button" data-fb="del" aria-label="Remove image"><i class="fas fa-trash" aria-hidden="true"></i></button>';
    figbar.hidden = false; positionFigbar();
  }
  function positionFigbar() {
    if (!st.figure) return;
    var wrap = $('edWrap').getBoundingClientRect(), f = st.figure.getBoundingClientRect();
    figbar.style.top = Math.max(0, f.top - wrap.top - figbar.offsetHeight - 10) + 'px';
    figbar.style.left = Math.max(0, Math.min(f.left - wrap.left, wrap.width - figbar.offsetWidth)) + 'px';
  }
  function deselectFigure() { if (st.figure) st.figure.classList.remove('is-sel'); st.figure = null; figbar.hidden = true; }
  function onFigbar(e) {
    var b = e.target.closest('[data-fb]'); if (!b || !st.figure) return;
    var k = b.getAttribute('data-fb'), f = st.figure;
    if (k === 'del') {
      var p = pathFromUrl(f.querySelector('img').getAttribute('src'));
      f.remove(); deselectFigure(); ensureTrailingParagraph(); if (p) removeMedia([p]); mark(); return;
    }
    var pre = k.split('-')[0];
    ['s', 'm', 'l', 'left', 'center', 'right'].forEach(function (v) { if (pre === 'w' ? /^[sml]$/.test(v) : /^(left|center|right)$/.test(v)) f.classList.remove('av-' + pre + '-' + v); });
    f.classList.add('av-' + k);
    selectFigure(f); mark();
  }

  /* ---------------- cover ---------------- */
  function renderCover() {
    var box = $('edCover');
    if (!st.coverUrl) {
      box.innerHTML = '<div class="ed-cover__empty"><i class="fas fa-image" aria-hidden="true"></i><div><strong style="color:var(--ar-ink)">Add a featured image</strong><br>It appears on the homepage, search results, topic pages and when your article is shared. JPG, PNG or WebP.</div>' +
        '<button type="button" class="ar-btn ar-btn--ghost" id="edCoverBtn"><i class="fas fa-upload" aria-hidden="true"></i> Upload image</button></div>';
    } else {
      box.innerHTML = '<div class="ed-cover__img"><img src="' + esc(st.coverUrl) + '" alt="Featured image preview"></div><div class="ed-cover__bar">' +
        '<input class="ar-input" id="edCoverAlt" maxlength="300" placeholder="Describe the image for screen readers (alt text)" aria-label="Featured image alt text" value="' + esc(st.coverAlt) + '">' +
        '<button type="button" class="ar-btn ar-btn--ghost ar-btn--sm" id="edCoverBtn">Replace</button><button type="button" class="ar-btn ar-btn--ghost ar-btn--sm" id="edCoverDel">Remove</button></div>';
    }
  }
  async function setCover(file) {
    var err = AA.validateImage(file); if (err) { AA.toast(err, 'error'); return; }
    box = $('edCover'); box.setAttribute('aria-busy', 'true');
    try {
      if (!(await ensureRow())) throw new Error('Could not prepare your draft.');
      var enc = await AA.processImage(file, { maxW: 1280, thumbW: 480 });
      var main = await AA.uploadImage(st.user.id, st.id, enc.main, 'cover');
      var th = await AA.uploadImage(st.user.id, st.id, enc.thumb, 'thumb');
      var old = st.coverPaths.slice();
      st.coverUrl = main.url; st.coverThumb = th.url; st.coverPaths = [main.path, th.path];
      await recordMedia(main, st.coverAlt); await recordMedia(th, st.coverAlt);
      removeMedia(old);
      renderCover(); mark(); AA.toast('Featured image added.', 'success');
    } catch (e) { console.error(e); AA.toast(AA.humanError(e, 'Image upload failed.'), 'error'); }
    finally { $('edCover').removeAttribute('aria-busy'); }
  }
  var box;

  /* ---------------- hashtags ---------------- */
  function renderTags() {
    var field = $('edTagField');
    field.querySelectorAll('.ed-chip').forEach(function (n) { n.remove(); });
    var input = $('edTagInput');
    st.tags.forEach(function (t, i) {
      var chip = document.createElement('span'); chip.className = 'ed-chip';
      chip.innerHTML = esc(AA.tagLabel(t.name)) + '<button type="button" data-rm="' + i + '" aria-label="Remove hashtag ' + esc(AA.tagLabel(t.name)) + '">×</button>';
      field.insertBefore(chip, input);
    });
    input.disabled = st.tags.length >= 5;
    input.placeholder = st.tags.length >= 5 ? 'Maximum of 5 hashtags' : (st.tags.length ? 'Add another…' : 'e.g. Law, Technology, Finance');
    $('edTagCount').textContent = st.tags.length + '/5';
  }
  function addTag(raw) {
    var name = AA.cleanTag(raw), key = AA.tagKey(name), msg = $('edTagMsg');
    msg.textContent = '';
    if (!name) return false;
    if (key.length < 2) { msg.textContent = 'A hashtag needs at least 2 letters or numbers.'; return false; }
    if (st.tags.some(function (t) { return AA.tagKey(t.name) === key; })) { msg.textContent = 'You already added that hashtag.'; return false; }
    if (st.tags.length >= 5) { msg.textContent = 'You can add up to 5 hashtags.'; return false; }
    st.tags.push({ name: name }); st.tagsDirty = true; renderTags(); mark(); return true;
  }
  var sug = { items: [], i: -1 };
  var suggest = AA.debounce(async function () {
    var v = AA.cleanTag($('edTagInput').value), list = $('edSuggest');
    if (AA.tagKey(v).length < 1) { list.hidden = true; return; }
    try {
      var rows = await AA.rpc('article_tag_suggest', { p_prefix: v, p_limit: 6 });
      sug.items = rows || []; sug.i = -1;
      list.innerHTML = sug.items.map(function (r, i) { return '<div role="option" id="sg' + i + '" data-i="' + i + '" aria-selected="false"><span>' + esc(AA.tagLabel(r.name)) + '</span><small>' + r.article_count + ' article' + (r.article_count == 1 ? '' : 's') + '</small></div>'; }).join('');
      list.hidden = !sug.items.length;
      $('edTagInput').setAttribute('aria-expanded', String(!list.hidden));
    } catch (e) { list.hidden = true; }
  }, 200);
  function pickSuggestion(i) { addTag(sug.items[i].name); $('edTagInput').value = ''; $('edSuggest').hidden = true; }
  function onTagKey(e) {
    var input = e.target, list = $('edSuggest');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (list.hidden) return; e.preventDefault();
      sug.i = (sug.i + (e.key === 'ArrowDown' ? 1 : -1) + sug.items.length) % sug.items.length;
      list.querySelectorAll('[role="option"]').forEach(function (o, i) { o.setAttribute('aria-selected', String(i === sug.i)); });
      input.setAttribute('aria-activedescendant', 'sg' + sug.i);
    } else if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (sug.i >= 0 && !list.hidden) pickSuggestion(sug.i); else if (addTag(input.value)) input.value = '';
      list.hidden = true;
    } else if (e.key === 'Backspace' && !input.value && st.tags.length) {
      st.tags.pop(); st.tagsDirty = true; renderTags(); mark();
    } else if (e.key === 'Escape') { list.hidden = true; }
  }

  /* ---------------- preview ---------------- */
  async function togglePreview(on) {
    st.previewing = on; deselectFigure();
    $('edEditView').hidden = on; $('edToolbarWrap').hidden = on; $('edPreview').hidden = !on;
    if (!on) { focusSurface(); return; }
    var p = payload(), tags = st.tags.map(function (t) { return { name: t.name, slug: AA.tagKey(t.name) }; });
    $('edPreviewBody').innerHTML =
      '<header class="ar-article__head"><div class="ar-tags">' + tags.map(function (t) { return '<span class="ar-tag">' + esc(AA.tagLabel(t.name)) + '</span>'; }).join('') + '</div>' +
      '<h1>' + esc(p.title || 'Untitled article') + '</h1>' + (p.subtitle ? '<p class="ar-article__sub">' + esc(p.subtitle) + '</p>' : '') +
      '<div class="ar-byline"><span class="ar-avatar ar-avatar--fb" style="width:46px;height:46px" aria-hidden="true">' + esc((st.authorName.charAt(0) || 'A').toUpperCase()) + '</span><div class="ar-byline__who"><strong style="color:var(--ar-ink)">' + esc(st.authorName || 'You') + '</strong><span>Preview · ' + Math.max(1, Math.ceil(words() / 220)) + ' min read</span></div></div></header>' +
      (p.featured_image_url ? '<figure class="ar-figure-cover"><img src="' + esc(p.featured_image_url) + '" alt="' + esc(p.featured_alt || '') + '"></figure>' : '') +
      '<div class="av-prose">' + p.content_html + '</div>';
    window.scrollTo({ top: 0 }); $('edBackBtn').focus();
  }

  /* ---------------- paste ---------------- */
  function onPaste(e) {
    var cd = e.clipboardData; if (!cd) return;
    var files = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
    if (files.length) { e.preventDefault(); insertImages(files); return; }
    var html = cd.getData('text/html');
    e.preventDefault();
    if (html) { document.execCommand('insertHTML', false, SAN.clean(html)); }
    else { document.execCommand('insertText', false, cd.getData('text/plain')); }
    mark();
  }

  /* ---------------- load ---------------- */
  async function load() {
    var c = await AA.sb();
    var id = new URLSearchParams(location.search).get('id');
    if (!id) { st.id = AA.uuid(); return; }
    var r = await c.from('articles').select('*').eq('id', id).maybeSingle();
    if (r.error || !r.data) throw new Error('We could not find that article.');
    var a = r.data;
    if (a.author_id !== st.user.id) throw new Error('You can only edit your own articles.');
    if (a.deleted_at) throw new Error('This article is in your Trash. Restore it from your dashboard to edit it.');
    st.id = a.id; st.isNew = false; st.savedOnce = true; st.status = a.status; st.slug = a.slug;
    st.moderation = a.moderation_status; st.removedReason = a.removed_reason || '';
    titleEl.value = a.title || ''; subEl.value = a.subtitle || '';
    surface.innerHTML = SAN.clean(a.content_html) || '<p><br></p>';
    st.coverUrl = a.featured_image_url || ''; st.coverThumb = a.featured_thumb_url || ''; st.coverAlt = a.featured_alt || '';
    st.coverPaths = [pathFromUrl(st.coverUrl), pathFromUrl(st.coverThumb)].filter(Boolean);
    var t = await c.from('article_tag_map').select('article_tags(name)').eq('article_id', a.id);
    st.tags = (t.data || []).map(function (x) { return { name: x.article_tags.name }; });
    st.tagsSynced = true; st.savedAt = new Date(a.updated_at);
  }
  function offerRestore() {
    var raw = AA.store('get', backupKey()); if (!raw) return;
    var b; try { b = JSON.parse(raw); } catch (e) { return; }
    if (!b || !b.t) return;
    var serverHtml = SAN.clean(surface.innerHTML), local = SAN.clean(b.html || '');
    if (b.title === titleEl.value && b.subtitle === subEl.value && local === serverHtml) { AA.store('del', backupKey()); return; }
    if (!st.isNew && st.savedAt && b.t < st.savedAt.getTime()) { AA.store('del', backupKey()); return; }
    var bar = $('edBanner'); bar.hidden = false;
    bar.innerHTML = '<span><i class="fas fa-clock-rotate-left" aria-hidden="true"></i> We found unsaved work from ' + esc(new Date(b.t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })) + '.</span><span><button type="button" class="ar-btn ar-btn--primary ar-btn--sm" data-r="y">Restore it</button> <button type="button" class="ar-btn ar-btn--ghost ar-btn--sm" data-r="n">Discard</button></span>';
    bar.onclick = function (e) {
      var k = e.target.closest('[data-r]'); if (!k) return;
      if (k.dataset.r === 'y') {
        titleEl.value = b.title || ''; subEl.value = b.subtitle || ''; surface.innerHTML = local || '<p><br></p>';
        st.tags = b.tags || []; st.tagsDirty = true; st.coverUrl = b.cover || st.coverUrl; st.coverThumb = b.thumb || st.coverThumb; st.coverAlt = b.alt || st.coverAlt;
        renderTags(); renderCover(); grow(titleEl); grow(subEl); mark();
      } else AA.store('del', backupKey());
      bar.hidden = true;
    };
  }

  /* ---------------- boot ---------------- */
  async function init() {
    surface = $('edSurface'); titleEl = $('edTitle'); subEl = $('edSubtitle'); statusEl = $('edSaveState');
    saveBtn = $('edSave'); pubBtn = $('edPublish'); unpubBtn = $('edUnpublish'); figbar = $('edFigbar');
    st.user = await AA.user();
    if (!st.user) { location.href = AA.loginUrl(); return; }
    try {
      var prof = await window.getUserProfile(st.user.id);
      st.authorName = (prof && prof.profile && prof.profile.full_name) || (st.user.user_metadata && st.user.user_metadata.full_name) || '';
    } catch (e) { /* name only used in preview */ }
    try { await load(); }
    catch (err) {
      $('edApp').hidden = true;
      var e = $('edFatal'); e.hidden = false;
      e.innerHTML = AA.emptyHTML('fa-circle-exclamation', 'Cannot open this article', err.message || 'Something went wrong.', '<a class="ar-btn ar-btn--primary" href="/articles/dashboard">Go to my articles</a>');
      return;
    }
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) { /* ignore */ }
    if (!surface.innerHTML.trim()) surface.innerHTML = '<p><br></p>';
    buildToolbar(); renderTags(); renderCover(); renderChrome(); updateCounts();
    surface.setAttribute('data-empty', words() === 0 && !surface.querySelector('figure, hr, table') ? 'true' : 'false');
    grow(titleEl); grow(subEl);
    setStatus(st.isNew ? 'New draft' : (st.status === 'published' ? 'Published' : 'Draft') + ' · ' + (st.savedAt ? 'last saved ' + hhmm(st.savedAt) : ''), '');
    offerRestore();

    /* events */
    var tb = $('edToolbar');
    // Capture the selection synchronously before focus moves into the toolbar (selectionchange is async).
    ['pointerdown', 'mousedown', 'touchstart', 'focusin'].forEach(function (n) { tb.addEventListener(n, saveRange, true); });
    ['keyup', 'mouseup', 'touchend', 'input'].forEach(function (n) { surface.addEventListener(n, saveRange); });
    tb.addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });   // keep the text selection
    tb.addEventListener('click', onToolbar);
    $('edBlock').addEventListener('change', function (e) { exec('formatBlock', e.target.value); });
    $('edFont').addEventListener('change', function (e) { if (e.target.value) exec('fontName', e.target.value); e.target.value = ''; });
    $('edSize').addEventListener('change', function (e) { exec('fontSize', e.target.value); });
    $('edFore').addEventListener('input', function (e) { $('swFore').style.setProperty('--sw', e.target.value); exec('foreColor', e.target.value, true); });
    $('edBack').addEventListener('input', function (e) { $('swBack').style.setProperty('--sw', e.target.value); exec('hiliteColor', e.target.value, true); });
    surface.addEventListener('input', mark);
    surface.addEventListener('paste', onPaste);
    surface.addEventListener('click', function (e) {
      var a = e.target.closest('a'); if (a) { e.preventDefault(); }
      var fig = e.target.closest('figure'); if (fig && surface.contains(fig) && (e.target.tagName === 'IMG' || e.target === fig)) selectFigure(fig); else if (!figbar.contains(e.target)) deselectFigure();
    });
    surface.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openLinkDialog(); }
      if (e.key === 'Tab' && !e.shiftKey && false) e.preventDefault();
    });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (st.status !== 'published') save(null, false); else AA.toast('Press Update to publish your changes.'); }
    });
    figbar.addEventListener('click', onFigbar);
    figbar.addEventListener('input', function (e) {
      if (e.target.id === 'fbAlt' && st.figure) { st.figure.querySelector('img').setAttribute('alt', e.target.value); mark(); }
    });
    window.addEventListener('resize', positionFigbar);
    surface.addEventListener('input', function (e) { if (st.figure) positionFigbar(); });
    titleEl.addEventListener('input', function () { grow(titleEl); mark(); });
    subEl.addEventListener('input', function () { grow(subEl); mark(); });
    titleEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); subEl.focus(); } });
    subEl.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); focusSurface(); } });

    $('edImgInput').addEventListener('change', function (e) { insertImages(e.target.files); e.target.value = ''; });
    var cov = $('edCover');
    cov.addEventListener('click', function (e) {
      if (e.target.closest('#edCoverBtn')) $('edCoverInput').click();
      if (e.target.closest('#edCoverDel')) {
        removeMedia(st.coverPaths); st.coverUrl = st.coverThumb = ''; st.coverAlt = ''; st.coverPaths = []; renderCover(); mark();
      }
    });
    cov.addEventListener('input', function (e) { if (e.target.id === 'edCoverAlt') { st.coverAlt = e.target.value; mark(); } });
    ['dragenter', 'dragover'].forEach(function (n) { cov.addEventListener(n, function (e) { e.preventDefault(); cov.classList.add('is-drag'); }); });
    ['dragleave', 'drop'].forEach(function (n) { cov.addEventListener(n, function (e) { e.preventDefault(); cov.classList.remove('is-drag'); }); });
    cov.addEventListener('drop', function (e) { var f = e.dataTransfer && e.dataTransfer.files[0]; if (f) setCover(f); });
    $('edCoverInput').addEventListener('change', function (e) { if (e.target.files[0]) setCover(e.target.files[0]); e.target.value = ''; });

    var ti = $('edTagInput');
    ti.addEventListener('input', suggest); ti.addEventListener('keydown', onTagKey);
    ti.addEventListener('blur', function () { setTimeout(function () { $('edSuggest').hidden = true; if (ti.value.trim() && addTag(ti.value)) ti.value = ''; }, 150); });
    $('edTagField').addEventListener('click', function (e) { var rm = e.target.closest('[data-rm]'); if (rm) { st.tags.splice(+rm.dataset.rm, 1); st.tagsDirty = true; renderTags(); mark(); ti.focus(); } else ti.focus(); });
    $('edSuggest').addEventListener('mousedown', function (e) { var o = e.target.closest('[data-i]'); if (o) { e.preventDefault(); pickSuggestion(+o.dataset.i); ti.value = ''; } });

    saveBtn.addEventListener('click', function () { save(null, false); });
    pubBtn.addEventListener('click', publish);
    unpubBtn.addEventListener('click', unpublish);
    $('edPreviewBtn').addEventListener('click', function () { togglePreview(true); });
    $('edBackBtn').addEventListener('click', function () { togglePreview(false); });
    window.addEventListener('beforeunload', function (e) { if (st.dirty && !st.saving) { writeBackup(); e.preventDefault(); e.returnValue = ''; } });
    if (st.isNew) titleEl.focus();
  }

  document.addEventListener('DOMContentLoaded', function () { AA.mountChrome(); init(); });
})();
