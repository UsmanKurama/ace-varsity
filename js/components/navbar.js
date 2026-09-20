(function() {
  // DOM Elements
  const navbar = document.getElementById('navbar');
  const mobileToggle = document.getElementById('mobileToggle');
  const navMenu = document.getElementById('navMenu');
  const navOverlay = document.getElementById('navOverlay');
  const searchToggle = document.getElementById('searchToggle');
  const navSearch = document.getElementById('navSearch');
  const searchClose = document.getElementById('searchClose');
  const themeToggle = document.getElementById('themeToggle');
  const dropdownToggles = document.querySelectorAll('.dropdown-toggle');
  const userBtn = document.querySelector('.user-btn');
  const userMenu = document.getElementById('userMenu');
  const guestActions = document.getElementById('guestActions');
  const navLogoutBtn = document.getElementById('navLogoutBtn');
  const userAvatar = document.getElementById('userAvatar');
  const userName = document.getElementById('userName');
  const globalSearch = document.getElementById('globalSearch');
  const searchResults = document.getElementById('searchResults');

  let isMobileMenuOpen = false;
  let isSearchOpen = false;

  // ------------------------------------------------------------
  // Mobile menu
  // ------------------------------------------------------------
  function toggleMobileMenu() {
    isMobileMenuOpen = !isMobileMenuOpen;
    mobileToggle.classList.toggle('active', isMobileMenuOpen);
    navMenu.classList.toggle('active', isMobileMenuOpen);
    navOverlay.classList.toggle('active', isMobileMenuOpen);
    mobileToggle.setAttribute('aria-expanded', isMobileMenuOpen);
    document.body.style.overflow = isMobileMenuOpen ? 'hidden' : '';
  }

  function closeMobileMenu() {
    if (isMobileMenuOpen) {
      isMobileMenuOpen = false;
      mobileToggle.classList.remove('active');
      navMenu.classList.remove('active');
      navOverlay.classList.remove('active');
      mobileToggle.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    }
  }

  mobileToggle?.addEventListener('click', toggleMobileMenu);
  navOverlay?.addEventListener('click', closeMobileMenu);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMobileMenu();
      closeAllDropdowns();
      closeSearch();
    }
  });

  // ------------------------------------------------------------
  // Dropdowns (Resources menu)
  // ------------------------------------------------------------
  dropdownToggles.forEach(toggle => {
    toggle.addEventListener('click', (e) => {
      if (window.innerWidth <= 1024) {
        e.preventDefault();
        const dropdown = toggle.closest('.dropdown');
        dropdown.classList.toggle('active');
        dropdownToggles.forEach(otherToggle => {
          const otherDropdown = otherToggle.closest('.dropdown');
          if (otherDropdown !== dropdown) otherDropdown?.classList.remove('active');
        });
      }
    });
  });

  function closeAllDropdowns() {
    document.querySelectorAll('.dropdown.active').forEach(d => d.classList.remove('active'));
    userMenu?.classList.remove('active');
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.user-menu')) userMenu?.classList.remove('active');
    if (!e.target.closest('.dropdown')) document.querySelectorAll('.dropdown.active').forEach(d => d.classList.remove('active'));
  });

  // ------------------------------------------------------------
  // User account menu (dropdown open/close only — visibility of
  // guest vs. signed-in state is handled by initAuthState below)
  // ------------------------------------------------------------
  userBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    userMenu?.classList.toggle('active');
    userBtn.setAttribute('aria-expanded', userMenu?.classList.contains('active') ? 'true' : 'false');
  });

  navLogoutBtn?.addEventListener('click', async (e) => {
    e.preventDefault();
    try {
      if (typeof window.logoutAndRedirect === 'function') {
        await window.logoutAndRedirect('/index.html');
      } else if (typeof window.signOut === 'function') {
        await window.signOut();
        window.location.href = '/index.html';
      }
    } catch (err) {
      console.error('Logout failed:', err);
    }
  });

  // ------------------------------------------------------------
  // Search
  // ------------------------------------------------------------
  function closeSearch() {
    isSearchOpen = false;
    navSearch?.classList.remove('active');
    searchToggle?.setAttribute('aria-expanded', 'false');
    if (globalSearch) globalSearch.value = '';
    if (searchResults) {
      searchResults.classList.remove('active');
      searchResults.innerHTML = '';
    }
  }

  searchToggle?.addEventListener('click', () => {
    isSearchOpen = !isSearchOpen;
    navSearch?.classList.toggle('active', isSearchOpen);
    searchToggle.setAttribute('aria-expanded', String(isSearchOpen));
    if (isSearchOpen) globalSearch?.focus();
  });

  searchClose?.addEventListener('click', closeSearch);

  function debounce(func, wait) {
    let timeout;
    return function(...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }

  globalSearch?.addEventListener('input', debounce(function(e) {
    const query = e.target.value.trim().toLowerCase();
    if (query.length < 2) {
      searchResults?.classList.remove('active');
      if (searchResults) searchResults.innerHTML = '';
      return;
    }
    // Lightweight client-side index of the site's main sections.
    // This is a placeholder search surface until a real search
    // endpoint is wired up against the Supabase content tables.
    // Root-relative URLs (/pages/...): this navbar (and this search box) is
    // injected on every page at every folder depth, so a page-relative href
    // here would only resolve correctly when the visitor happens to already
    // be in pages/tools/ — everywhere else (home, auth, company, legal,
    // cbt...) it 404s. Root-relative works from any depth and matches how
    // the rest of the site's cross-page nav links resolve.
    const index = [
      { title: 'Past Questions', url: '/pages/tools/resources.html', icon: 'fa-file-alt' },
      { title: 'GST CBT Practice', url: '/cbt/GST-cbt.html', icon: 'fa-laptop' },
      { title: 'JAMB', url: 'https://jamb.acevarsity.com.ng', icon: 'fa-book' },
      { title: 'Academic Calendar', url: '/pages/tools/academic-calendar.html', icon: 'fa-graduation-cap' },
      { title: 'Newspaper & Current Affairs', url: '/pages/content/newspaper.html', icon: 'fa-newspaper' },
      { title: 'Blog', url: 'https://blog.acevarsity.com.ng', icon: 'fa-blog' },
      { title: 'GPA Calculator', url: '/pages/tools/gpa-calculator.html', icon: 'fa-calculator' },
    ].filter(item => item.title.toLowerCase().includes(query));

    if (searchResults) {
      if (index.length === 0) {
        searchResults.innerHTML = '<div class="search-empty">No matches yet. Try a different keyword.</div>';
      } else {
        searchResults.innerHTML = index.map(r => `
          <a class="search-result-item" href="${r.url}">
            <i class="fas ${r.icon}"></i>
            <span>${r.title}</span>
          </a>
        `).join('');
      }
      searchResults.classList.add('active');
    }
  }, 250));

  // ------------------------------------------------------------
  // Scroll shadow
  // ------------------------------------------------------------
  window.addEventListener('scroll', () => {
    if (window.scrollY > 50) navbar?.classList.add('scrolled');
    else navbar?.classList.remove('scrolled');
  });

  // ------------------------------------------------------------
  // Theme toggle
  // ------------------------------------------------------------
  function setTheme(isDark) {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : '');
    const themeIcon = themeToggle?.querySelector('.theme-icon');
    const themeText = themeToggle?.querySelector('.theme-text');
    if (themeIcon) themeIcon.className = `fas ${isDark ? 'fa-sun' : 'fa-moon'} theme-icon`;
    if (themeText) themeText.textContent = isDark ? 'Light' : 'Dark';
    themeToggle?.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    localStorage.setItem('acevarsityDarkMode', isDark ? 'enabled' : 'disabled');
  }
  function toggleTheme() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    setTheme(!isDark);
  }
  themeToggle?.addEventListener('click', toggleTheme);
  const savedTheme = localStorage.getItem('acevarsityDarkMode');
  setTheme(savedTheme === 'enabled');

  // ------------------------------------------------------------
  // Active link highlighting + mobile menu close on navigation
  // ------------------------------------------------------------
  const navLinks = document.querySelectorAll('.nav-link[data-page]');
  navLinks.forEach(link => {
    link.addEventListener('click', function() {
      navLinks.forEach(l => l.classList.remove('active'));
      this.classList.add('active');
      if (window.innerWidth <= 1024) closeMobileMenu();
    });
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024) {
      closeMobileMenu();
      closeAllDropdowns();
    }
  });

  navMenu?.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && isMobileMenuOpen) {
      const focusable = navMenu.querySelectorAll('a[href], button, input');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last?.focus(); }
      } else {
        if (document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    }
  });

  // ------------------------------------------------------------
  // App mode: pages that are part of the learning experience
  // (CBT, dashboard, profile, PDF viewer, quizzes) get a
  // simplified nav — marketing links hidden, app links shown.
  // ------------------------------------------------------------
  const APP_PATH_MARKERS = [
    '/cbt/', '/pages/auth/dashboard', '/pages/auth/profile',
    '/pages/auth/settings', '/view-pdf', '/quiz', '/gpa-calculator'
  ];
  const path = window.location.pathname.toLowerCase();
  if (APP_PATH_MARKERS.some(marker => path.includes(marker))) {
    navbar?.classList.add('app-mode');
  }

  // ------------------------------------------------------------
  // Auth state: show Login/Sign Up for guests, or the account
  // menu for signed-in users. Degrades gracefully on pages that
  // haven't loaded the Supabase auth scripts yet.
  // ------------------------------------------------------------
  async function initAuthState() {
    if (typeof window.getCurrentUser !== 'function') return; // auth.js not loaded on this page
    try {
      const result = await window.getCurrentUser();
      if (result && result.success && result.user) {
        guestActions?.setAttribute('hidden', '');
        userMenu?.removeAttribute('hidden');

        // A logged-in user gets the simplified "app" navigation
        // (marketing links hidden, Dashboard/Profile shown) everywhere,
        // not just on specific paths like /cbt/ or /pages/auth/dashboard.
        navbar?.classList.add('app-mode');

        // Logged-in users shouldn't be able to navigate back to the
        // marketing homepage via the logo or "Home" link — both now
        // point to the dashboard instead.
        const logoLink = document.getElementById('navLogoLink');
        const homeLink = document.getElementById('navHomeLink');
        if (logoLink) logoLink.setAttribute('href', '/pages/auth/dashboard.html');
        if (homeLink) homeLink.setAttribute('href', '/pages/auth/dashboard.html');

        let displayName = result.user.email || 'Account';
        if (typeof window.getUserProfile === 'function') {
          const profileResult = await window.getUserProfile(result.user.id);
          if (profileResult && profileResult.success && profileResult.profile?.full_name) {
            displayName = profileResult.profile.full_name;
          }
          const role = profileResult && profileResult.success && profileResult.profile ? profileResult.profile.role : null;
          const adminLink = document.getElementById('navAdminLink');
          if (adminLink) {
            if (role === 'admin' || role === 'moderator') {
              adminLink.removeAttribute('hidden');
            } else {
              adminLink.setAttribute('hidden', '');
            }
          }
        }
        if (userName) userName.textContent = displayName.split(' ')[0];
        if (userAvatar) userAvatar.textContent = displayName.trim().charAt(0).toUpperCase() || 'A';
      }
    } catch (err) {
      console.error('Nav auth state check failed:', err);
    }
  }
  initAuthState();
})();
