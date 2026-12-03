(function() {
  // ============================================================
  // AUTH-STATE FOOTER VARIANT
  // ============================================================
  // Signed-in users get the compact footer; guests get the full one.
  // Both share the same legal bottom bar. The cached hint (kept fresh
  // by auth.js) picks the variant on the first frame so the page doesn't
  // jump; the real session check then confirms it.
  const siteFooter = document.getElementById('siteFooter');
  function setFooterVariant(signedIn) {
    if (siteFooter) siteFooter.setAttribute('data-variant', signedIn ? 'compact' : 'full');
    const brand = siteFooter && siteFooter.querySelector('.footer-compact .footer-wordmark');
    if (brand) brand.setAttribute('href', signedIn ? '/pages/auth/dashboard.html' : '/');
  }
  let hinted = false;
  try { hinted = localStorage.getItem('acevarsityAuthHint') === '1'; } catch (e) { /* storage unavailable */ }
  setFooterVariant(hinted);

  (async function confirmFooterAuth() {
    if (typeof window.getCurrentUser !== 'function') return; // auth.js not loaded on this page
    try {
      const result = await window.getCurrentUser();
      setFooterVariant(!!(result && result.success && result.user));
    } catch (err) {
      console.error('Footer auth state check failed:', err);
    }
  })();

  // ============================================================
  // NEWSLETTER FORM - SUPABASE (newsletter_subscribers table)
  // ============================================================
  const newsletterForm = document.getElementById('newsletterForm');
  const emailInput = document.getElementById('newsletterEmail');
  const subscribeBtn = document.getElementById('subscribeBtn');
  const toastEl = document.getElementById('toastMsg');
  const toastTextSpan = document.getElementById('toastText');

  function showToast(message, isError = false) {
    if (!toastEl || !toastTextSpan) return;
    toastTextSpan.innerText = message;
    toastEl.classList.add('show');
    if (isError) {
      toastEl.style.borderLeftColor = '#F87171';
      toastEl.style.background = 'rgba(120, 30, 30, 0.95)';
    } else {
      toastEl.style.borderLeftColor = 'var(--primary-gold)';
      toastEl.style.background = 'rgba(15, 25, 45, 0.95)';
    }
    setTimeout(() => {
      toastEl.classList.remove('show');
      setTimeout(() => {
        toastEl.style.borderLeftColor = 'var(--primary-gold)';
        toastEl.style.background = 'rgba(15, 25, 45, 0.9)';
      }, 300);
    }, 2800);
  }

  function validateEmail(email) {
    const re = /^[^\s@]+@([^\s@]+\.)+[^\s@]+$/;
    return re.test(email.trim());
  }

  if (newsletterForm) {
    newsletterForm.addEventListener('submit', async function(e) {
      e.preventDefault();
      const email = emailInput.value.trim();

      emailInput.style.borderColor = '';

      if (!email) {
        emailInput.style.borderColor = '#F87171';
        showToast('Please enter your email address.', true);
        return;
      }
      if (!validateEmail(email)) {
        emailInput.style.borderColor = '#F87171';
        showToast('Please provide a valid email (e.g., name@domain.com).', true);
        return;
      }

      const originalText = subscribeBtn.innerHTML;
      subscribeBtn.disabled = true;
      subscribeBtn.innerHTML = '<i class="fas fa-spinner fa-pulse"></i> Subscribing...';
      subscribeBtn.style.opacity = '0.8';

      try {
        await window.supabaseReady.catch(() => {});
        if (typeof window.supabase === 'undefined' || typeof window.supabase.from !== 'function') {
          throw new Error('Service unavailable');
        }
        const { error } = await supabase.from('newsletter_subscribers').insert({ email: email });
        // Postgres code 23505 = unique_violation on the email column,
        // i.e. they're already subscribed — treat that as a success too.
        if (error && error.code !== '23505') throw error;

        subscribeBtn.innerHTML = '<i class="fas fa-check"></i> Subscribed!';
        subscribeBtn.style.background = '#10B981';
        subscribeBtn.style.color = 'white';
        emailInput.value = '';

        showToast(
          error && error.code === '23505'
            ? `${email} is already on our list!`
            : `Success! ${email} added to our newsletter.`,
          false
        );

        setTimeout(() => {
          subscribeBtn.innerHTML = originalText;
          subscribeBtn.style.background = '';
          subscribeBtn.style.color = '';
          subscribeBtn.disabled = false;
          subscribeBtn.style.opacity = '1';
          emailInput.style.borderColor = 'rgba(255, 255, 255, 0.35)';
        }, 2200);
      } catch (error) {
        console.error('Newsletter subscription error:', error);
        showToast('Error subscribing. Please try again.', true);
        subscribeBtn.innerHTML = originalText;
        subscribeBtn.disabled = false;
        subscribeBtn.style.opacity = '1';
      }
    });

    emailInput.addEventListener('blur', function() {
      const val = this.value.trim();
      const helper = document.querySelector('.newsletter-helper');
      if (val && !validateEmail(val)) {
        this.style.borderColor = '#F87171';
        if (helper) helper.innerText = '⚠️ Enter a valid email address';
      } else {
        this.style.borderColor = 'rgba(255, 255, 255, 0.35)';
        if (helper) helper.innerText = '';
      }
    });
    emailInput.addEventListener('input', function() {
      this.style.borderColor = 'rgba(255, 255, 255, 0.35)';
      const helper = document.querySelector('.newsletter-helper');
      if (helper) helper.innerText = '';
    });
  }

  // ========== SMOOTH SCROLL for in-page footer anchor links ==========
  const allFooterLinks = document.querySelectorAll('.footer-links a, .footer-bottom-links a, .footer-col a[href^="#"]');
  allFooterLinks.forEach(link => {
    const href = link.getAttribute('href');
    if (href && href.startsWith('#') && href.length > 1) {
      link.addEventListener('click', function(e) {
        e.preventDefault();
        const targetId = href.substring(1);
        const targetElement = document.getElementById(targetId);
        if (targetElement) {
          targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    } else if (href === '#') {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
  });

  // ========== BACK TO TOP BUTTON ==========
  // Some pages already render their own #backToTopBtn above the footer
  // (with their own scroll listener already attached). If so, the copy
  // that ships inside footer.html would be a hidden, duplicate-ID node —
  // remove it rather than wire up a second, overlapping button.
  const allBackToTopButtons = document.querySelectorAll('#backToTopBtn');
  const footerBackToTop = document.querySelector('.site-footer + #backToTopBtn, footer #backToTopBtn') ||
    (allBackToTopButtons.length > 1 ? allBackToTopButtons[allBackToTopButtons.length - 1] : null);

  if (allBackToTopButtons.length > 1 && footerBackToTop) {
    footerBackToTop.remove();
  } else if (allBackToTopButtons.length === 1) {
    const backBtn = allBackToTopButtons[0];
    window.addEventListener('scroll', function() {
      if (window.scrollY > 300) backBtn.classList.add('visible');
      else backBtn.classList.remove('visible');
    });
    backBtn.addEventListener('click', function(e) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // ========== SOCIAL LINKS ==========
  const socialLinks = document.querySelectorAll('.footer-social a, .social-link');
  socialLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      const href = link.getAttribute('href');
      if (!href || href === '#') {
        e.preventDefault();
        const platform = link.getAttribute('aria-label') || 'social';
        showToast(`Connect on ${platform} — stay tuned!`, false);
      }
    });
  });

  // Accessibility: allow Enter/Space to activate footer interactive elements
  const allInteractive = document.querySelectorAll('.footer-links a, .social-link, .newsletter-btn, .footer-bottom-links a, .back-to-top');
  allInteractive.forEach(el => {
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.click();
      }
    });
  });

  // Dynamic copyright year
  const yearEl = document.getElementById('footerYear');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

})();
