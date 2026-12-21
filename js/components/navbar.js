(function () {
  // Remember a referral link (?ref=username) for up to 30 days, so it can be credited after sign-up.
  try {
    const qs = new URLSearchParams(location.search).get('ref');
    if (qs && /^[A-Za-z0-9_]{3,20}$/.test(qs)) localStorage.setItem('avRef', JSON.stringify({ u: qs.toLowerCase(), t: Date.now() }));
  } catch (e) { /* storage blocked: referral simply isn't remembered */ }
  const $ = (id) => document.getElementById(id);
  const navbar = $('navbar');
  if (!navbar) return;

  const mobileToggle = $('mobileToggle');
  const navMenu = $('navMenu');
  const navOverlay = $('navOverlay');
  const searchToggle = $('searchToggle');
  const mobileSearchToggle = $('mobileSearchToggle');
  const navSearch = $('navSearch');
  const searchClose = $('searchClose');
  const themeToggle = $('themeToggle');
  const userBtn = $('userBtn');
  const userMenu = $('userMenu');
  const navLogoutBtn = $('navLogoutBtn');
  const globalSearch = $('globalSearch');
  const searchResults = $('searchResults');
  const dropdownToggles = document.querySelectorAll('.navbar .dropdown-toggle');

  const AUTH_HINT_KEY = 'acevarsityAuthHint';
  const MOBILE_MAX = 1024;
  let menuOpen = false;
  let searchOpen = false;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } }
  };

  // ------------------------------------------------------------
  // Auth state → one switch on .navbar[data-auth]. CSS does the rest,
  // so every page renders the same bar for the same state.
  // The cached hint applies the right state on the first frame; the
  // real session check below then confirms or corrects it.
  // ------------------------------------------------------------
  function setAuthState(state) {
    navbar.setAttribute('data-auth', state);
    const logo = $('navLogoLink');
    if (logo) logo.setAttribute('href', state === 'user' ? '/pages/auth/dashboard.html' : '/');
    markActive();
  }
  setAuthState(store.get(AUTH_HINT_KEY) === '1' ? 'user' : 'guest');

  // ------------------------------------------------------------
  // Active link — derived from the URL, not hard-coded in the markup.
  // ------------------------------------------------------------
  function normPath(p) {
    p = (p || '').toLowerCase().replace(/\/index\.html$/, '/').replace(/\.html$/, '');
    return p.length > 1 ? p.replace(/\/$/, '') : p;
  }
  function markActive() {
    const here = normPath(window.location.pathname);
    const hash = window.location.hash || '';
    const links = [...navbar.querySelectorAll('a[href^="/"]')].map((a) => {
      const raw = a.getAttribute('href');
      return { a, path: normPath(raw.split(/[?#]/)[0]), hash: raw.indexOf('#') > -1 ? raw.slice(raw.indexOf('#')) : '' };
    });
    // Hashes that some nav link on this page claims (e.g. dashboard #saved)
    const claimed = links.filter((l) => l.path === here && l.hash).map((l) => l.hash);
    navbar.querySelectorAll('.nav-link.active, [aria-current="page"]').forEach((el) => {
      el.classList.remove('active');
      el.removeAttribute('aria-current');
    });
    links.forEach(({ a, path, hash: h }) => {
      if (path !== here) return;
      if (h ? h !== hash : claimed.indexOf(hash) > -1) return; // wrong section of the same page
      a.setAttribute('aria-current', 'page');
      if (a.classList.contains('nav-link')) a.classList.add('active');
      const dd = a.closest('.dropdown');
      if (dd) dd.querySelector('.dropdown-toggle')?.classList.add('active');
    });
  }
  window.addEventListener('hashchange', markActive);

  // ------------------------------------------------------------
  // Mobile drawer
  // ------------------------------------------------------------
  function setMenu(open) {
    menuOpen = open;
    mobileToggle?.classList.toggle('active', open);
    navMenu?.classList.toggle('active', open);
    navOverlay?.classList.toggle('active', open);
    mobileToggle?.setAttribute('aria-expanded', String(open));
    mobileToggle?.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) closeSearch();
  }
  mobileToggle?.addEventListener('click', () => setMenu(!menuOpen));
  navOverlay?.addEventListener('click', () => setMenu(false));

  // ------------------------------------------------------------
  // Dropdowns (Resources + account). Click/keyboard works at every
  // width; hover still opens the Resources menu on desktop via CSS.
  // ------------------------------------------------------------
  function closeDropdowns(except) {
    document.querySelectorAll('.navbar .dropdown.active').forEach((d) => {
      if (d !== except) {
        d.classList.remove('active');
        d.querySelector('.dropdown-toggle')?.setAttribute('aria-expanded', 'false');
      }
    });
    if (userMenu && userMenu !== except) {
      userMenu.classList.remove('active');
      userBtn?.setAttribute('aria-expanded', 'false');
    }
  }

  dropdownToggles.forEach((toggle) => {
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = toggle.closest('.dropdown');
      const open = !dd.classList.contains('active');
      closeDropdowns(dd);
      dd.classList.toggle('active', open);
      toggle.setAttribute('aria-expanded', String(open));
    });
  });

  userBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !userMenu.classList.contains('active');
    closeDropdowns(userMenu);
    userMenu.classList.toggle('active', open);
    userBtn.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.navbar .dropdown, .navbar .user-menu')) closeDropdowns();
    if (searchOpen && !e.target.closest('.nav-search, .search-toggle')) closeSearch();
  });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test(tag) && !(e.target && e.target.isContentEditable)) {
      e.preventDefault();
      if (!searchOpen) searchToggle?.click();
      return;
    }
    if (e.key !== 'Escape') return;
    setMenu(false);
    closeDropdowns();
    closeSearch();
  });

  // Close the drawer when a destination link is chosen
  navMenu?.addEventListener('click', (e) => {
    if (window.innerWidth <= MOBILE_MAX && e.target.closest('a[href]:not([href="#"])')) setMenu(false);
  });

  // Focus trap while the drawer is open
  navMenu?.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !menuOpen) return;
    const focusable = [...navMenu.querySelectorAll('a[href], button, input')].filter((el) => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > MOBILE_MAX) { setMenu(false); closeDropdowns(); }
  });

  // ------------------------------------------------------------
  // Logout
  // ------------------------------------------------------------
  navLogoutBtn?.addEventListener('click', async (e) => {
    e.preventDefault();
    try {
      if (typeof window.logoutAndRedirect === 'function') {
        await window.logoutAndRedirect('/index.html');
      } else if (typeof window.signOut === 'function') {
        await window.signOut();
        store.del(AUTH_HINT_KEY);
        window.location.href = '/index.html';
      }
    } catch (err) {
      console.error('Logout failed:', err);
    }
  });

  // ------------------------------------------------------------
  // Global search — UI only. The engine (js/core/search-engine.js) is loaded
  // on first use and shared with /pages/search.html.
  // ------------------------------------------------------------
  const searchSpin = $('searchSpin');
  const searchStatus = $('searchStatus');
  const searchAll = $('searchAll');
  const filterBar = $('searchFilters');
  let engine = null;
  let filter = 'all';
  let seq = 0;
  let active = -1;
  let lastQuery = '';

  function loadEngine() {
    if (window.AVSearch) { engine = window.AVSearch; return Promise.resolve(engine); }
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/js/core/search-engine.js';
      s.onload = () => { engine = window.AVSearch; engine.preload(); resolve(engine); };
      s.onerror = () => reject(new Error('Search engine failed to load'));
      document.head.appendChild(s);
    });
  }

  function closeSearch() {
    searchOpen = false;
    navSearch?.classList.remove('active');
    searchToggle?.setAttribute('aria-expanded', 'false');
    globalSearch?.setAttribute('aria-expanded', 'false');
    globalSearch?.removeAttribute('aria-activedescendant');
    if (globalSearch) globalSearch.value = '';
    if (searchResults) searchResults.innerHTML = '';
    if (searchSpin) searchSpin.hidden = true;
    document.querySelectorAll('.navbar .search-toggle').forEach((toggle) => toggle.setAttribute('aria-expanded', 'false'));
    seq++; active = -1; lastQuery = '';
  }

  function openSearch() {
    if (menuOpen) setMenu(false);
    searchOpen = true;
    navSearch?.classList.add('active');
    document.querySelectorAll('.navbar .search-toggle').forEach((toggle) => toggle.setAttribute('aria-expanded', 'true'));
    globalSearch?.setAttribute('aria-expanded', 'true');
    loadEngine().then(renderIdle).catch(() => { searchResults.innerHTML = '<div class="search-empty">Search is unavailable right now. Please try again.</div>'; });
    setTimeout(() => globalSearch?.focus(), 50);
  }
  window.AVOpenSearch = openSearch;

  searchToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (searchOpen) closeSearch(); else openSearch();
  });
  mobileSearchToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (searchOpen) closeSearch(); else openSearch();
  });
  searchClose?.addEventListener('click', closeSearch);

  // Ctrl/⌘ + K opens search from anywhere
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!searchOpen) openSearch(); else globalSearch?.focus(); }
  });

  const esc = (s) => (engine ? engine.escHtml(s) : String(s));
  const typeIcon = { page: 'fa-compass', course: 'fa-graduation-cap', material: 'fa-file-pdf', person: 'fa-user', help: 'fa-circle-question', news: 'fa-newspaper', mine: 'fa-bookmark' };

  function itemHtml(it, q, idx) {
    const lead = it.avatar
      ? `<img class="sr-avatar" src="${esc(it.avatar)}" alt="" loading="lazy" width="36" height="36">`
      : `<span class="sr-ico sr-${it.type}"><i class="fas ${esc(it.icon || typeIcon[it.type])}" aria-hidden="true"></i></span>`;
    const ext = it.ext ? ' target="_blank" rel="noopener"' : '';
    return `<a class="search-result-item" role="option" id="sr-${idx}" aria-selected="false" href="${esc(it.url)}"${ext} data-q="${esc(q)}">
      ${lead}
      <span class="sr-text"><span class="sr-title">${engine.highlight(it.title, q)}</span>${it.sub ? `<span class="sr-sub">${engine.highlight(it.sub, q)}</span>` : ''}</span>
      ${it.ext ? '<i class="fas fa-arrow-up-right-from-square sr-ext" aria-hidden="true"></i>' : '<i class="fas fa-chevron-right sr-go" aria-hidden="true"></i>'}
    </a>`;
  }
  function searchPageUrl(q, type) {
    return '/pages/search.html?q=' + encodeURIComponent(q) + (type && type !== 'all' ? '&type=' + type : '');
  }

  function renderGroups(groups, q, done) {
    let idx = 0;
    let html = '';
    groups.forEach((g) => {
      html += `<div class="sr-group" role="group" aria-label="${esc(g.label)}"><div class="sr-head"><span><i class="fas ${esc(g.icon)}" aria-hidden="true"></i>${esc(g.label)}</span>${g.total > g.items.length || filter === 'all' ? `<a href="${searchPageUrl(q, g.type)}" class="sr-more" tabindex="-1">View all</a>` : ''}</div>`;
      g.items.forEach((it) => { html += itemHtml(it, q, idx++); });
      html += '</div>';
    });
    if (done && !groups.length) {
      const looksLikeCourse = /^[a-z]{2,5}\s*\d{2,4}$/i.test(q.trim());
      html = `<div class="search-empty"><i class="fas fa-magnifying-glass-minus" aria-hidden="true"></i><b>No results for “${esc(q)}”</b><span>Check the spelling, try fewer words, or search for a course code like CSC 101.</span>
        ${looksLikeCourse ? '<a class="sr-cta" href="/pages/company/course-request.html"><i class="fas fa-square-plus" aria-hidden="true"></i> Request this course</a>' : ''}
        <a class="sr-cta ghost" href="${searchPageUrl(q)}">Try the full search page</a></div>`;
    }
    searchResults.innerHTML = html;
    active = -1;
    globalSearch?.removeAttribute('aria-activedescendant');
    const total = groups.reduce((n, g) => n + g.items.length, 0);
    if (searchAll) searchAll.href = searchPageUrl(q, filter);
    if (done && searchStatus) searchStatus.textContent = total ? `${total} result${total === 1 ? '' : 's'} shown` : 'No results';
  }

  // Empty query: recent searches + quick links
  async function renderIdle() {
    if (!engine || (globalSearch && globalSearch.value.trim())) return;
    const recent = engine.recent.get();
    const quick = await engine.suggestions();
    let html = '';
    if (recent.length) {
      html += `<div class="sr-group"><div class="sr-head"><span><i class="fas fa-clock-rotate-left" aria-hidden="true"></i>Recent</span><button type="button" class="sr-more" id="srClear" tabindex="-1">Clear</button></div>`;
      recent.forEach((r) => { html += `<div class="sr-recent"><button type="button" class="sr-recent-go" data-recent="${esc(r)}"><i class="fas fa-magnifying-glass" aria-hidden="true"></i>${esc(r)}</button><button type="button" class="sr-recent-x" data-forget="${esc(r)}" aria-label="Remove ${esc(r)}"><i class="fas fa-xmark" aria-hidden="true"></i></button></div>`; });
      html += '</div>';
    }
    html += '<div class="sr-group"><div class="sr-head"><span><i class="fas fa-bolt" aria-hidden="true"></i>Quick links</span></div>';
    let i = 0;
    quick.forEach((it) => { html += itemHtml(it, '', i++); });
    html += '</div><p class="sr-tip">Try a course code (<b>CSC 101</b>), a topic (<b>past questions</b>), a classmate’s name, or a question like <b>reset password</b>.</p>';
    searchResults.innerHTML = html;
    if (searchAll) searchAll.href = '/pages/search.html';
    if (searchStatus) searchStatus.textContent = '';
  }

  function doSearch(q) {
    const my = ++seq;
    lastQuery = q;
    searchSpin.hidden = false;
    const types = filter === 'all' ? null : [filter];
    // page + help share one static source, so a filter on either needs both groups' source
    engine.run(q, {
      limit: filter === 'all' ? 4 : 10,
      types,
      onUpdate: (groups) => { if (my === seq) renderGroups(groups, q, false); }
    }).then((groups) => {
      if (my !== seq) return;
      searchSpin.hidden = true;
      renderGroups(groups, q, true);
    }).catch(() => { if (my === seq) { searchSpin.hidden = true; renderGroups([], q, true); } });
  }

  function onInput() {
    const q = globalSearch.value.trim();
    if (q.length < 2) { seq++; searchSpin.hidden = true; lastQuery = ''; renderIdle(); return; }
    if (!engine) { loadEngine().then(() => { if (globalSearch.value.trim() === q) doSearch(q); }); return; }
    doSearch(q);
  }
  let t;
  globalSearch?.addEventListener('input', () => { clearTimeout(t); t = setTimeout(onInput, 170); });

  filterBar?.addEventListener('click', (e) => {
    const chip = e.target.closest('.search-chip');
    if (!chip) return;
    filter = chip.dataset.filter;
    filterBar.querySelectorAll('.search-chip').forEach((c) => c.setAttribute('aria-pressed', c === chip ? 'true' : 'false'));
    onInput();
    globalSearch?.focus();
  });

  function options() { return [...searchResults.querySelectorAll('.search-result-item')]; }
  function setActive(i) {
    const list = options();
    if (!list.length) return;
    active = (i + list.length) % list.length;
    list.forEach((el, n) => { el.classList.toggle('is-active', n === active); el.setAttribute('aria-selected', n === active ? 'true' : 'false'); });
    globalSearch.setAttribute('aria-activedescendant', list[active].id);
    list[active].scrollIntoView({ block: 'nearest' });
  }
  globalSearch?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(active < 0 ? -1 : active - 1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const q = globalSearch.value.trim();
      const list = options();
      if (active > -1 && list[active]) { if (q && engine) engine.recent.add(q); list[active].click(); return; }
      if (q.length >= 1) { if (engine) engine.recent.add(q); window.location.href = searchPageUrl(q, filter); }
    }
  });

  searchResults?.addEventListener('mousemove', (e) => {
    const el = e.target.closest('.search-result-item');
    if (!el) return;
    const i = options().indexOf(el);
    if (i !== active) { active = i; options().forEach((o, n) => { o.classList.toggle('is-active', n === i); o.setAttribute('aria-selected', n === i ? 'true' : 'false'); }); }
  });
  searchResults?.addEventListener('click', (e) => {
    const hit = e.target.closest('.search-result-item');
    if (hit) { const q = hit.getAttribute('data-q'); if (q && engine) engine.recent.add(q); return; }
    const go = e.target.closest('[data-recent]');
    if (go) { globalSearch.value = go.dataset.recent; onInput(); globalSearch.focus(); return; }
    const forget = e.target.closest('[data-forget]');
    if (forget) { engine.recent.remove(forget.dataset.forget); renderIdle(); return; }
    if (e.target.closest('#srClear')) { engine.recent.clear(); renderIdle(); }
  });

  // ------------------------------------------------------------
  // Scroll shadow
  // ------------------------------------------------------------
  const onScroll = () => navbar.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ------------------------------------------------------------
  // Theme
  // ------------------------------------------------------------
  function setTheme(isDark) {
    if (isDark) document.documentElement.setAttribute('data-theme', 'dark');
    else document.documentElement.removeAttribute('data-theme');
    const icon = themeToggle?.querySelector('.theme-icon');
    const text = themeToggle?.querySelector('.theme-text');
    if (icon) icon.className = `fas ${isDark ? 'fa-sun' : 'fa-moon'} theme-icon`;
    if (text) text.textContent = isDark ? 'Light mode' : 'Dark mode';
    themeToggle?.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    store.set('acevarsityDarkMode', isDark ? 'enabled' : 'disabled');
  }
  themeToggle?.addEventListener('click', () => {
    setTheme(document.documentElement.getAttribute('data-theme') !== 'dark');
  });
  setTheme(store.get('acevarsityDarkMode') === 'enabled');

  // ------------------------------------------------------------
  // Unread notifications. One source of truth shared by the bell here
  // and the bottom bar: anyone can announce a count with
  //   document.dispatchEvent(new CustomEvent('av:unread', { detail: { count } }))
  // ------------------------------------------------------------
  const UNREAD_KEY = 'avUnreadCount';
  function paintUnread(n) {
    const badge = $('navNotifBadge');
    const bell = $('navNotif');
    if (badge) { badge.textContent = n > 99 ? '99+' : String(n); badge.hidden = !(n > 0); }
    if (bell) bell.setAttribute('aria-label', n > 0 ? `Notifications, ${n} unread` : 'Notifications');
  }
  document.addEventListener('av:unread', (e) => {
    const n = Math.max(0, parseInt(e.detail && e.detail.count, 10) || 0);
    window.__avUnread = n;
    try { sessionStorage.setItem(UNREAD_KEY, String(n)); } catch (err) { /* storage unavailable */ }
    paintUnread(n);
  });
  async function refreshUnread(user) {
    try {
      let client = window.supabase && typeof window.supabase.from === 'function' ? window.supabase : null;
      if (!client && window.AVPremium && typeof window.AVPremium.sb === 'function') client = await window.AVPremium.sb();
      if (!client) return;
      const r = await client.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('is_read', false);
      if (r.error || r.count == null) return;
      document.dispatchEvent(new CustomEvent('av:unread', { detail: { count: r.count } }));
    } catch (err) { /* badge is a nicety; never break the bar */ }
  }
  try {
    const cached = parseInt(sessionStorage.getItem(UNREAD_KEY), 10);
    if (store.get(AUTH_HINT_KEY) === '1' && cached > 0) { window.__avUnread = cached; paintUnread(cached); }
  } catch (e) { /* storage unavailable */ }

  // ------------------------------------------------------------
  // Confirm the session and fill in the account menu.
  // On pages without auth.js the hint-based state simply stays.
  // ------------------------------------------------------------
  async function confirmAuth() {
    if (typeof window.getCurrentUser !== 'function') return;
    try {
      const result = await window.getCurrentUser();
      const user = result && result.success ? result.user : null;

      if (!user) {
        store.del(AUTH_HINT_KEY);
        try { sessionStorage.removeItem('avUnreadCount'); } catch (e) { /* storage unavailable */ }
        setAuthState('guest');
        return;
      }

      store.set(AUTH_HINT_KEY, '1');
      setAuthState('user');

      let displayName = user.email || 'Account';
      let role = null, accountStatus = null, referralRole = null, profilePhoto = null;
      if (typeof window.getUserProfile === 'function') {
        const p = await window.getUserProfile(user.id);
        if (p && p.success && p.profile) {
          if (p.profile.full_name) displayName = p.profile.full_name;
          role = p.profile.role || null;
          profilePhoto = p.profile.avatar_url || null;
          accountStatus = p.profile.account_status || null;
          referralRole = p.profile.referral_role || null;
        }
      }
      // A suspended account is signed out straight away (the database also blocks sign-in and refresh).
      if (accountStatus === 'suspended') {
        try { await window.signOut(); } catch (e) { /* ignore */ }
        window.location.href = '/pages/system/access-denied.html?reason=suspended';
        return;
      }
      // Records "last seen" (at most once every 5 minutes) for the admin active-user figures.
      try { if (window.supabase && window.supabase.rpc) window.supabase.rpc('touch_last_seen').then(function () {}, function () {}); } catch (e) { /* optional */ }
      const first = displayName.trim().split(/\s+/)[0] || 'Account';
      const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
      set('userName', first);
      set('userAvatar', first.charAt(0).toUpperCase() || 'A');
      set('userAvatarLg', first.charAt(0).toUpperCase() || 'A');
      set('userAvatarTop', first.charAt(0).toUpperCase() || 'A');
      // Profile photo over the initial; the initial stays if there is no photo or it fails to load.
      const photo = profilePhoto;
      if (photo && (/^https:\/\//i.test(photo) || /^\/(?!\/)/.test(photo))) {
        ['userAvatar', 'userAvatarLg', 'userAvatarTop'].forEach(function (id) {
          const box = $(id);
          if (!box) return;
          const img = new Image();
          img.alt = '';
          img.onload = function () { box.textContent = ''; box.appendChild(img); };
          img.src = photo;
        });
      }
      set('userFullName', displayName);
      { const fn = $('userFullName'); if (fn) fn.setAttribute('data-av-uid', user.id); }
      set('userEmail', user.email || '');

      // Staff-only and referral-only links are NOT in the page HTML. They are added here, only for people
      // who may use them, so everyone else never sees them. (The pages and the database check access again.)
      const isStaff = role === 'super_admin' || role === 'admin' || role === 'moderator';
      const isAdminRole = role === 'super_admin' || role === 'admin';
      const canRefer = isAdminRole || !!referralRole;
      const extra = [];
      if (canRefer) extra.push(['/pages/auth/referrals.html', 'fa-share-nodes', 'My Referrals']);
      if (isAdminRole) extra.push(['/pages/admin/rewards-admin.html', 'fa-coins', 'Rewards Admin']);
      if (isStaff) extra.push(['/pages/admin/admin-dashboard.html', 'fa-shield-halved', 'Admin Dashboard'], ['/articles/moderation', 'fa-flag', 'Article Moderation']);
      const logoutBtn = $('navLogoutBtn');
      const divider = logoutBtn && logoutBtn.previousElementSibling;
      if (divider && extra.length && !document.querySelector('[data-av-staff-link]')) {
        extra.forEach(function (x) {
          const a = document.createElement('a');
          a.href = x[0]; a.setAttribute('role', 'menuitem'); a.setAttribute('data-av-staff-link', '1');
          const i = document.createElement('i'); i.className = 'fas ' + x[1]; i.setAttribute('aria-hidden', 'true');
          a.appendChild(i); a.appendChild(document.createTextNode(x[2]));
          divider.parentNode.insertBefore(a, divider);
        });
      }

      // Referral: a username typed at sign-up (or from a ?ref= link) is credited once, right after sign-in.
      try {
        const raw = localStorage.getItem('avRef');
        if (raw && window.supabase && window.supabase.rpc) {
          const ref = JSON.parse(raw);
          if (!ref || !ref.u || Date.now() - ref.t > 30 * 864e5) { localStorage.removeItem('avRef'); }
          else {
            window.supabase.rpc('register_referral', { p_ref: ref.u }).then(function (r) {
              const d = r && r.data;
              if (d && d.reason === 'verify_your_email_first') return;   // keep it and try again next time
              localStorage.removeItem('avRef');
              if (d && d.ok && d.points) {
                const t = document.createElement('div');
                t.setAttribute('role', 'status');
                t.textContent = 'Referral bonus: +' + d.points + ' Ace Points';
                t.style.cssText = 'position:fixed;left:50%;bottom:5rem;transform:translateX(-50%);background:#1E3A8A;color:#fff;padding:.7rem 1.1rem;border-radius:10px;z-index:9999;font:600 .9rem Inter,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25)';
                document.body.appendChild(t); setTimeout(function () { t.remove(); }, 6000);
              }
            }, function () {});
          }
        }
      } catch (e) { /* optional */ }

      refreshUnread(user);
    } catch (err) {
      console.error('Nav auth state check failed:', err);
    }
  }
  confirmAuth();
})();