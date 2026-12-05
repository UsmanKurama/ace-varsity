/* Ace Varsity - shared page shell behaviour (legal / company / support).
   Progressive enhancement only: every page is fully readable without this file. */
(function () {
  'use strict';
  var body = document.body;
  if (!body.classList.contains('pg')) return;

  var el = function (tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };
  var slug = function (t) {
    return t.toLowerCase().replace(/^\d+\.\s*/, '').replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  };

  /* Skip link + main landmark target */
  var main = document.querySelector('main');
  if (main) {
    if (!main.id) main.id = 'main-content';
    main.setAttribute('tabindex', '-1');
    var skip = el('a', 'pg-skip', 'Skip to main content');
    skip.href = '#' + main.id;
    body.insertBefore(skip, body.firstChild);
  }

  /* Note: the site footer already injects a back-to-top button, so none is added here. */

  /* ---- Legal documents ---- */
  if (body.getAttribute('data-pg') !== 'legal') return;
  var wrap = document.querySelector('.legal-wrap');
  var doc = document.querySelector('.legal-doc');
  var sections = Array.prototype.slice.call(document.querySelectorAll('.legal-section'));
  if (!wrap || !doc || !sections.length) return;

  var used = {};
  var items = sections.map(function (sec, i) {
    var h2 = sec.querySelector('h2');
    if (!h2) return null;
    var label = h2.textContent.replace(/\s+/g, ' ').trim();
    var id = sec.id || slug(label) || 'section-' + (i + 1);
    if (used[id]) id += '-' + (i + 1);
    used[id] = true;
    sec.id = id;
    var a = el('a', 'pg-anchor', '<i class="fas fa-link" aria-hidden="true"></i>');
    a.href = '#' + id;
    a.setAttribute('aria-label', 'Link to section: ' + label);
    a.addEventListener('click', function () {
      if (navigator.clipboard && location.protocol.indexOf('http') === 0) {
        navigator.clipboard.writeText(location.href.split('#')[0] + '#' + id).catch(function () {});
      }
    });
    h2.appendChild(a);
    return { id: id, label: label };
  }).filter(Boolean);

  var listHTML = items.map(function (it) {
    return '<li><a href="#' + it.id + '">' + it.label.replace(/</g, '&lt;') + '</a></li>';
  }).join('');

  /* Desktop sticky TOC */
  var aside = el('aside', 'legal-toc');
  aside.setAttribute('aria-label', 'On this page');
  aside.innerHTML = '<p class="legal-toc-title">On this page</p><ol>' + listHTML + '</ol>' +
    '<div class="legal-toc-actions"><button type="button" class="pg-btn-sm" data-act="print">' +
    '<i class="fas fa-print" aria-hidden="true"></i> Print</button></div>';
  wrap.insertBefore(aside, wrap.firstChild);

  /* Mobile collapsible TOC */
  var mobile = el('details', 'legal-toc-mobile');
  mobile.innerHTML = '<summary>On this page</summary><ol>' + listHTML + '</ol>';
  doc.parentNode.insertBefore(mobile, doc);
  mobile.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('a')) mobile.open = false;
  });

  var printBtn = aside.querySelector('[data-act="print"]');
  if (printBtn) printBtn.addEventListener('click', function () { window.print(); });

  /* Scroll-spy */
  var links = aside.querySelectorAll('a');
  var byId = {};
  Array.prototype.forEach.call(links, function (a) { byId[a.getAttribute('href').slice(1)] = a; });
  var setActive = function (id) {
    Array.prototype.forEach.call(links, function (a) {
      var on = a.getAttribute('href') === '#' + id;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });
    var act = byId[id];
    if (act && aside.scrollHeight > aside.clientHeight) {
      var r = act.getBoundingClientRect(), ar = aside.getBoundingClientRect();
      if (r.top < ar.top || r.bottom > ar.bottom) act.scrollIntoView({ block: 'nearest' });
    }
  };
  if ('IntersectionObserver' in window) {
    var visible = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { visible[en.target.id] = en.isIntersecting; });
      for (var i = 0; i < items.length; i++) {
        if (visible[items[i].id]) { setActive(items[i].id); return; }
      }
    }, { rootMargin: '-' + ((parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-h'), 10) || 64) + 24) + 'px 0px -60% 0px' });
    sections.forEach(function (s) { if (s.id) io.observe(s); });
  }

  /* Reading progress */
  var bar = el('div', 'pg-progress', '<span></span>');
  bar.setAttribute('aria-hidden', 'true');
  body.appendChild(bar);
  var fill = bar.firstChild;
  var update = function () {
    var r = doc.getBoundingClientRect();
    var total = r.height - window.innerHeight * 0.6;
    var done = Math.min(Math.max(-r.top + 120, 0), Math.max(total, 1));
    fill.style.width = Math.min(100, (done / Math.max(total, 1)) * 100) + '%';
  };
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  update();

  /* Deep link on load (content is static, so just ensure offset is respected) */
  if (location.hash && byId[location.hash.slice(1)]) setActive(location.hash.slice(1));
})();
