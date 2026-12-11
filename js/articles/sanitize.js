/* ============================================================
   Ace Articles — HTML sanitiser (allow-list, DOM based)
   AceSanitize.clean(html)  -> safe HTML string
   Used when SAVING (editor) and again when RENDERING (reader),
   so a tampered database row can never inject script or tracking.
   Images are only allowed from our own article-images bucket.
   ============================================================ */
(function () {
  'use strict';
  if (window.AceSanitize) return;

  var TAGS = {
    p: 1, br: 1, h2: 1, h3: 1, h4: 1, strong: 1, em: 1, u: 1, s: 1, mark: 1, sub: 1, sup: 1,
    a: 1, ul: 1, ol: 1, li: 1, blockquote: 1, pre: 1, code: 1, hr: 1, span: 1,
    table: 1, thead: 1, tbody: 1, tr: 1, th: 1, td: 1, figure: 1, figcaption: 1, img: 1
  };
  var RENAME = { b: 'strong', i: 'em', strike: 's', del: 's', h1: 'h2', h5: 'h4', h6: 'h4', div: 'p', font: 'span' };
  var DROP_WITH_CHILDREN = { script: 1, style: 1, iframe: 1, object: 1, embed: 1, svg: 1, math: 1, form: 1, input: 1,
    button: 1, select: 1, textarea: 1, video: 1, audio: 1, source: 1, link: 1, meta: 1, base: 1, noscript: 1, template: 1, canvas: 1 };
  var CLASS_OK = /^av-(fs|ff|a|w)-[a-z0-9]+$|^av-(fig|code)$/;
  var COLOR_OK = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i;
  var ALIGN_OK = /^(left|right|center|justify)$/;

  function imgAllowed(src) {
    var pre = (window.AceArticles && AceArticles.storagePrefix()) || '';
    return !!pre && typeof src === 'string' && src.indexOf(pre) === 0 && src.length < 600 && !/[\s"'<>]/.test(src);
  }
  function linkAllowed(href) {
    href = String(href || '').trim();
    if (/^(https?:\/\/|mailto:)/i.test(href)) return href;
    if (/^\/(?!\/)/.test(href) || /^#/.test(href)) return href;
    return '';
  }

  /* Browser editing commands emit <font face/size/color> or inline font styles.
     Convert them to our approved classes; anything else is discarded. */
  var FAMILY = { inter: 'inter', poppins: 'poppins', lora: 'lora', merriweather: 'merriweather', georgia: 'georgia',
                 'jetbrains mono': 'jetbrains', jetbrains: 'jetbrains' };
  var SIZE_KW = { '1': 'sm', '2': 'sm', '3': '', '4': 'lg', '5': 'lg', '6': 'xl', '7': 'xl',
                  'x-small': 'sm', 'small': 'sm', 'medium': '', 'large': 'lg', 'x-large': 'lg', 'xx-large': 'xl', 'xxx-large': 'xl' };
  function fmtClasses(n) {
    var out = [], fam = '', size, st = n.style || {};
    var face = n.getAttribute && n.getAttribute('face');
    fam = String(face || st.fontFamily || '').split(',')[0].replace(/["']/g, '').trim().toLowerCase();
    if (FAMILY[fam]) out.push('av-ff-' + FAMILY[fam]);
    size = n.getAttribute && n.getAttribute('size');
    var kw = String(size || st.fontSize || '').trim().toLowerCase();
    if (SIZE_KW[kw]) out.push('av-fs-' + SIZE_KW[kw]);
    return out;
  }

  function copyStyle(from, to) {
    var st = from.style; if (!st) return;
    var out = [];
    var al = st.textAlign || (from.getAttribute && from.getAttribute('align')) || '';
    if (al && ALIGN_OK.test(al)) out.push('text-align:' + al);
    var fc = from.getAttribute && from.getAttribute('color');
    if (fc && !st.color && COLOR_OK.test(fc.trim())) out.push('color:' + fc.trim());
    if (st.color && COLOR_OK.test(st.color.trim())) out.push('color:' + st.color.trim());
    if (st.backgroundColor && COLOR_OK.test(st.backgroundColor.trim())) out.push('background-color:' + st.backgroundColor.trim());
    if (out.length) to.setAttribute('style', out.join(';'));
  }
  function copyClasses(from, to) {
    var keep = (from.getAttribute('class') || '').split(/\s+/).filter(function (c) { return CLASS_OK.test(c); });
    fmtClasses(from).forEach(function (c) { if (keep.indexOf(c) === -1) keep.push(c); });
    if (keep.length) to.setAttribute('class', keep.join(' '));
  }
  function int(v, max) { var n = parseInt(v, 10); return n > 0 && n <= max ? String(n) : ''; }

  function build(node, doc, parent) {
    for (var n = node.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) { parent.appendChild(doc.createTextNode(n.nodeValue)); continue; }
      if (n.nodeType !== 1) continue;
      var tag = n.tagName.toLowerCase();
      if (DROP_WITH_CHILDREN[tag]) continue;
      tag = RENAME[tag] || tag;
      if (!TAGS[tag]) { build(n, doc, parent); continue; }           // unwrap unknown tags, keep their text

      if (tag === 'img') {
        var src = n.getAttribute('src');
        if (!imgAllowed(src)) continue;
        var im = doc.createElement('img');
        im.setAttribute('src', src);
        im.setAttribute('alt', (n.getAttribute('alt') || '').slice(0, 300));
        var w = int(n.getAttribute('width'), 6000), h = int(n.getAttribute('height'), 6000);
        if (w) im.setAttribute('width', w); if (h) im.setAttribute('height', h);
        im.setAttribute('loading', 'lazy'); im.setAttribute('decoding', 'async');
        parent.appendChild(im);
        continue;
      }
      var el = doc.createElement(tag);
      if (tag === 'a') {
        var href = linkAllowed(n.getAttribute('href'));
        if (!href) { build(n, doc, parent); continue; }              // keep the text, lose the link
        el.setAttribute('href', href);
        if (/^https?:/i.test(href)) { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer nofollow ugc'); }
        var t = n.getAttribute('title'); if (t) el.setAttribute('title', t.slice(0, 200));
      } else if (tag === 'td' || tag === 'th') {
        var cs = int(n.getAttribute('colspan'), 12), rs = int(n.getAttribute('rowspan'), 12);
        if (cs) el.setAttribute('colspan', cs); if (rs) el.setAttribute('rowspan', rs);
      }
      copyClasses(n, el);
      if (tag !== 'img') copyStyle(n, el);
      build(n, doc, el);
      if (tag === 'span' && !el.attributes.length) {                 // pointless wrapper: keep contents only
        while (el.firstChild) parent.appendChild(el.firstChild);
        continue;
      }
      parent.appendChild(el);
    }
  }

  function clean(html) {
    var src = new DOMParser().parseFromString('<!doctype html><body>' + String(html || ''), 'text/html').body;
    var doc = document.implementation.createHTMLDocument('');
    var out = doc.createElement('div');
    build(src, doc, out);
    // figures must contain an image; drop empty captions
    Array.prototype.forEach.call(out.querySelectorAll('figure'), function (f) { if (!f.querySelector('img')) f.remove(); });
    Array.prototype.forEach.call(out.querySelectorAll('figcaption'), function (c) { if (!c.textContent.trim()) c.remove(); });
    return out.innerHTML;
  }

  window.AceSanitize = { clean: clean, linkAllowed: linkAllowed };
})();
