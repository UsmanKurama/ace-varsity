(function () {
  const $ = (id) => document.getElementById(id);
  const navbar = $('navbar');
  if (!navbar) return;

  const mobileToggle = $('mobileToggle');
  const navMenu = $('navMenu');
  const navOverlay = $('navOverlay');
  const searchToggle = $('searchToggle');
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
  // Search (client-side index until a real endpoint exists)
  // ------------------------------------------------------------
  function closeSearch() {
    searchOpen = false;
    navSearch?.classList.remove('active');
    searchToggle?.setAttribute('aria-expanded', 'false');
    if (globalSearch) globalSearch.value = '';
    if (searchResults) { searchResults.classList.remove('active'); searchResults.innerHTML = ''; }
  }

  searchToggle?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (searchOpen) { closeSearch(); return; }
    if (menuOpen) setMenu(false);
    searchOpen = true;
    navSearch?.classList.add('active');
    searchToggle.setAttribute('aria-expanded', 'true');
    setTimeout(() => globalSearch?.focus(), 50);
  });
  searchClose?.addEventListener('click', closeSearch);

  const SEARCH_INDEX = [
    { title: 'Course Library & Past Questions', url: '/pages/tools/resources.html', icon: 'fa-book-open' },
    { title: 'GST CBT Practice', url: '/cbt/GST-cbt.html', icon: 'fa-laptop-code' },
    { title: 'CBT Practice', url: '/cbt/cbt-practice.html', icon: 'fa-pen-to-square' },
    { title: 'JAMB', url: 'https://jamb.acevarsity.com.ng', icon: 'fa-pen-to-square' },
    { title: 'Academic Calendar', url: '/pages/tools/academic-calendar.html', icon: 'fa-calendar-days' },
    { title: 'Newspaper & Current Affairs', url: '/pages/content/newspaper.html', icon: 'fa-newspaper' },
    { title: 'Blog', url: 'https://blog.acevarsity.com.ng', icon: 'fa-blog' },
    { title: 'GPA Calculator', url: '/pages/tools/gpa-calculator.html', icon: 'fa-calculator' },
    { title: 'Help Center', url: '/pages/support/help.html', icon: 'fa-circle-question' },
    // Signed-in destinations (hidden from guests)
    { title: 'Dashboard', url: '/pages/auth/dashboard.html', icon: 'fa-gauge', user: true },
    { title: 'My CBT History', url: '/pages/auth/cbt-history.html', icon: 'fa-clock-rotate-left', user: true },
    { title: 'Achievements', url: '/pages/auth/achievements.html', icon: 'fa-trophy', user: true },
    { title: 'Saved Resources', url: '/pages/auth/dashboard.html#saved', icon: 'fa-bookmark', user: true },
    { title: 'Study Goals', url: '/pages/auth/dashboard.html#goals', icon: 'fa-bullseye', user: true },
    { title: 'Notifications', url: '/pages/auth/notifications.html', icon: 'fa-bell', user: true },
    { title: 'My Profile', url: '/pages/auth/profile.html', icon: 'fa-user', user: true },
    { title: 'Premium & Billing', url: '/pages/premium/billing.html', icon: 'fa-crown', user: true },
    { title: 'Account Settings', url: '/pages/auth/settings.html', icon: 'fa-gear', user: true },
    { title: 'Contribute a Resource', url: '/pages/company/contribute.html', icon: 'fa-file-arrow-up', user: true }
  ];

  function debounce(fn, wait) {
    let t;
    return function (...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), wait); };
  }

  globalSearch?.addEventListener('input', debounce((e) => {
    const q = e.target.value.trim().toLowerCase();
    if (q.length < 2) { searchResults.classList.remove('active'); searchResults.innerHTML = ''; return; }
    const signedIn = navbar.getAttribute('data-auth') === 'user';
    const hits = SEARCH_INDEX.filter((r) => (signedIn || !r.user) && r.title.toLowerCase().includes(q));
    searchResults.innerHTML = hits.length
      ? hits.map((r) => `<a class="search-result-item" href="${r.url}"><i class="fas ${r.icon}" aria-hidden="true"></i><span>${r.title}</span></a>`).join('')
      : '<div class="search-empty">No matches yet. Try a different keyword.</div>';
    searchResults.classList.add('active');
  }, 200));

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
      let role = null;
      if (typeof window.getUserProfile === 'function') {
        const p = await window.getUserProfile(user.id);
        if (p && p.success && p.profile) {
          if (p.profile.full_name) displayName = p.profile.full_name;
          role = p.profile.role || null;
        }
      }
      const first = displayName.trim().split(/\s+/)[0] || 'Account';
      const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
      set('userName', first);
      set('userAvatar', first.charAt(0).toUpperCase() || 'A');
      set('userAvatarLg', first.charAt(0).toUpperCase() || 'A');
      set('userFullName', displayName);
      set('userEmail', user.email || '');

      const admin = $('navAdminLink');
      if (admin) admin.hidden = !(role === 'admin' || role === 'moderator');

      refreshUnread(user);
    } catch (err) {
      console.error('Nav auth state check failed:', err);
    }
  }
  confirmAuth();
})();
