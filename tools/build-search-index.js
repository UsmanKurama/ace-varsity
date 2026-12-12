#!/usr/bin/env node
/* Builds js/data/search-index.json — the static half of the global search
 * (pages, tools, headings, help answers). Live data (courses, people,
 * newspapers, materials, a user's own items) is queried from Supabase at
 * search time by js/core/search-engine.js.
 *
 * Run from the project root after adding or renaming pages or FAQ entries:
 *     node tools/build-search-index.js
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

// Pages that must never show up (admin, transient, parameter-only or error pages)
const EXCLUDE = [/^\/pages\/search\.html$/, /^\/pages\/admin\//, /^\/pages\/system\//, /^\/pages\/auth\/(callback|reset-password|update-password)\.html$/,
  /^\/pages\/premium\/payment-callback\.html$/, /^\/pages\/tools\/view-Pdf\.html$/, /^\/pages\/profile\/(view|connections)\.html$/,
  /^\/pages\/marketplace\/product-details\.html$/, /^\/404\.html$/, /^\/_archive\//];
// Pages only signed-in students can use (hidden from guests)
const AUTH = [/^\/pages\/auth\/(dashboard|cbt-history|achievements|notifications|profile|settings)\.html$/,
  /^\/pages\/premium\/billing\.html$/, /^\/pages\/profile\/find-students\.html$/];
const GUEST_ONLY = [/^\/pages\/auth\/(login|signup)\.html$/];

// Friendly titles, icons and extra keywords for the pages people look for most
const META = {
  '/index.html': { title: 'Home', icon: 'fa-house', kw: 'ace varsity homepage main' },
  '/pages/tools/resources.html': { title: 'Course Library & Past Questions', icon: 'fa-book-open', kw: 'courses materials past questions handouts notes download csc mth gst' },
  '/pages/tools/gpa-calculator.html': { title: 'GPA & CGPA Calculator', icon: 'fa-calculator', kw: 'gpa cgpa grade point cumulative degree class first class unimaid' },
  '/pages/tools/academic-calendar.html': { title: 'Academic Calendar', icon: 'fa-calendar-days', kw: 'calendar semester exams resumption dates schedule' },
  '/articles': { title: 'Ace Articles', icon: 'fa-newspaper', kw: 'articles write publish blog read hashtags topics' },
  '/articles/write': { title: 'Write an Article', icon: 'fa-pen-nib', kw: 'create publish article draft editor' },
  '/articles/dashboard': { title: 'My Articles', icon: 'fa-feather-pointed', kw: 'drafts published statistics manage articles' },
  '/pages/tools/personal-development-library.html': { title: 'Personal Development Library', icon: 'fa-seedling', kw: 'books reading pdf mindset productivity leadership money habits self improvement personal growth' },
  '/pages/content/newspaper.html': { title: 'Newspaper & Current Affairs', icon: 'fa-newspaper', kw: 'news newspapers current affairs' },
  '/cbt/GST-cbt.html': { title: 'GST CBT Practice', icon: 'fa-laptop-code', kw: 'cbt exam practice gst mock test questions' },
  '/cbt/cbt-practice.html': { title: 'CBT Practice', icon: 'fa-pen-to-square', kw: 'cbt exam practice mock test questions' },
  '/pages/support/help.html': { title: 'Help Center & FAQs', icon: 'fa-circle-question', kw: 'help faq support questions' },
  '/pages/support/report.html': { title: 'Report a Problem', icon: 'fa-flag', kw: 'report issue bug problem error' },
  '/pages/company/contribute.html': { title: 'Contribute a Resource', icon: 'fa-file-arrow-up', kw: 'upload contribute share materials notes handouts' },
  '/pages/company/course-request.html': { title: 'Request a Course', icon: 'fa-square-plus', kw: 'request missing course add' },
  '/pages/company/contact.html': { title: 'Contact Us', icon: 'fa-envelope', kw: 'contact email message whatsapp reach' },
  '/pages/company/about.html': { title: 'About Ace Varsity', icon: 'fa-circle-info', kw: 'about team mission story' },
  '/pages/company/partners.html': { title: 'Partners', icon: 'fa-handshake', kw: 'partners sponsors collaborate' },
  '/pages/company/social.html': { title: 'Social Media', icon: 'fa-hashtag', kw: 'social community whatsapp instagram twitter' },
  '/pages/premium/pricing.html': { title: 'Premium Plans & Pricing', icon: 'fa-crown', kw: 'premium upgrade price plan subscribe payment' },
  '/pages/premium/billing.html': { title: 'Premium & Billing', icon: 'fa-receipt', kw: 'billing payments invoice subscription' },
  '/pages/auth/dashboard.html': { title: 'Dashboard', icon: 'fa-gauge', kw: 'overview progress home' },
  '/pages/auth/cbt-history.html': { title: 'My CBT History', icon: 'fa-clock-rotate-left', kw: 'exam attempts scores results review' },
  '/pages/auth/achievements.html': { title: 'Achievements', icon: 'fa-trophy', kw: 'badges ace points streak rewards' },
  '/pages/auth/notifications.html': { title: 'Notifications', icon: 'fa-bell', kw: 'alerts messages updates unread' },
  '/pages/auth/profile.html': { title: 'My Profile', icon: 'fa-user', kw: 'profile avatar bio university department level' },
  '/pages/auth/settings.html': { title: 'Account Settings', icon: 'fa-gear', kw: 'settings password email delete account preferences' },
  '/pages/auth/login.html': { title: 'Log in', icon: 'fa-right-to-bracket', kw: 'login sign in' },
  '/pages/auth/signup.html': { title: 'Create an Account', icon: 'fa-user-plus', kw: 'signup register join create account' },
  '/pages/profile/find-students.html': { title: 'Find Students', icon: 'fa-user-group', kw: 'people students classmates follow friends' },
  '/pages/marketplace/product.html': { title: 'Marketplace', icon: 'fa-store', kw: 'shop products buy store' },
  '/pages/legal/Policy.html': { title: 'Privacy Policy', icon: 'fa-shield-halved', kw: 'privacy data policy' },
  '/pages/legal/terms.html': { title: 'Terms of Service', icon: 'fa-file-contract', kw: 'terms conditions service rules' },
  '/pages/legal/copyright-Policy.html': { title: 'Copyright Policy', icon: 'fa-copyright', kw: 'copyright dmca takedown' },
  '/pages/legal/disclaimer.html': { title: 'Disclaimer', icon: 'fa-triangle-exclamation', kw: 'disclaimer affiliation' },
  '/pages/legal/Accessibility.html': { title: 'Accessibility', icon: 'fa-universal-access', kw: 'accessibility screen reader keyboard' }
};
const EXTERNAL = [
  { t: 'JAMB Practice', u: 'https://jamb.acevarsity.com.ng', k: 'page', i: 'fa-pen-to-square', kw: 'jamb utme practice past questions', ext: 1 },
  { t: 'Ace Varsity Blog', u: 'https://blog.acevarsity.com.ng', k: 'page', i: 'fa-blog', kw: 'blog articles tips guides news', ext: 1 }
];

function walk(dir, out) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.name.startsWith('.') || f.name === 'node_modules') continue;
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out); else if (f.name.endsWith('.html')) out.push(p);
  }
  return out;
}
const decode = s => s.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&rsquo;|&#39;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&hellip;/g, '…').replace(/&mdash;/g, '—');
const clean = s => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const entries = [];
const dirs = [path.join(ROOT, 'index.html')].concat(walk(path.join(ROOT, 'pages'), []), walk(path.join(ROOT, 'cbt'), []));
for (const file of dirs) {
  const url = '/' + path.relative(ROOT, file).replace(/\\/g, '/');
  if (EXCLUDE.some(r => r.test(url))) continue;
  const html = fs.readFileSync(file, 'utf8');
  const m = META[url] || {};
  let title = m.title;
  if (!title) {
    const t = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || url;
    title = clean(t).replace(/^Ace Varsity\s*[|\-–]\s*/i, '').replace(/\s*[|\-–]\s*Ace Varsity.*$/i, '');
  }
  const desc = clean((html.match(/<meta\s+name="description"\s+content="([^"]*)"/i) || [])[1] || '');
  const heads = [];
  html.replace(/<h([1-3])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, __, inner) => {
    const h = clean(inner);
    if (h.length >= 3 && h.length <= 90 && !heads.includes(h) && h !== title) heads.push(h);
    return '';
  });
  entries.push({
    t: title, u: url, k: 'page', i: m.icon || 'fa-file-lines', d: desc.slice(0, 160),
    h: heads.slice(0, 25).join(' | '), kw: m.kw || '',
    a: AUTH.some(r => r.test(url)) ? 1 : GUEST_ONLY.some(r => r.test(url)) ? 2 : 0
  });
}
EXTERNAL.forEach(e => entries.push({ t: e.t, u: e.u, k: e.k, i: e.i, d: '', h: '', kw: e.kw, a: 0, x: 1 }));

// Help-centre answers → one searchable entry each
const help = fs.readFileSync(path.join(ROOT, 'pages/support/help.html'), 'utf8');
const start = help.indexOf('const faqData = [');
if (start > -1) {
  const end = help.indexOf('];', start);
  const faq = new Function('return ' + help.slice(start + 'const faqData = '.length, end + 1))();
  faq.forEach(f => entries.push({
    t: f.question, u: '/pages/support/help.html?q=' + encodeURIComponent(f.question), k: 'help', i: 'fa-circle-question',
    d: f.answer.replace(/\s+/g, ' ').slice(0, 160), h: '', kw: f.category, a: 0
  }));
}

const out = path.join(ROOT, 'js/data/search-index.json');
fs.writeFileSync(out, JSON.stringify({ built: new Date().toISOString().slice(0, 10), entries }));
const byKind = entries.reduce((a, e) => (a[e.k] = (a[e.k] || 0) + 1, a), {});
console.log('Wrote', path.relative(ROOT, out), '—', entries.length, 'entries', JSON.stringify(byKind), (fs.statSync(out).size / 1024).toFixed(1) + ' KB');