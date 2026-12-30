/**
 * RAVN — Lightweight Minimalist UI & Scroll Motion Engine
 * Calm Apple-inspired compositor transitions, accessible mobile navigation,
 * one-shot telemetry reveals, and full prefers-reduced-motion compliance.
 */
(function initRavnMotionEngine() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function boot() {
    initScrollChrome();
    initRevealObservers();
    initMobileDrawerHandlers();
    initStatCountUpAnimations();
    initTelemetryMeterAnimations();
  }

  // ── 1. Scrolled Navbar, Sticky Subnav & Top Progress Rail ──
  function initScrollChrome() {
    const nav = document.querySelector('.apple-global-nav');
    const subnav = document.querySelector('.apple-subnav');
    let progress = document.querySelector('.apple-scroll-progress');

    if (!progress && subnav && subnav.parentNode) {
      progress = document.createElement('div');
      progress.className = 'apple-scroll-progress';
      progress.setAttribute('aria-hidden', 'true');
      subnav.parentNode.insertBefore(progress, subnav.nextSibling);
    }

    let rafPending = false;
    function updateChrome() {
      rafPending = false;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      if (nav) nav.classList.toggle('scrolled', scrollY > 12);
      if (subnav) subnav.classList.toggle('scrolled', scrollY > 44);
      if (progress && typeof document.documentElement === 'object') {
        const docH = Math.max(1, (document.documentElement.scrollHeight || 1) - (window.innerHeight || 900));
        const pct = Math.max(0, Math.min(1, scrollY / docH));
        progress.style.setProperty('--scroll-progress', pct.toFixed(4));
      }
    }

    function scheduleChrome() {
      if (rafPending) return;
      rafPending = true;
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(updateChrome);
      } else {
        updateChrome();
      }
    }

    updateChrome();
    window.addEventListener('scroll', scheduleChrome, { passive: true });
    window.addEventListener('resize', scheduleChrome, { passive: true });
  }

  // ── 2. Calm One-Shot Section & Stagger Reveals ──
  function initRevealObservers() {
    const revealEls = Array.from(document.querySelectorAll('.apple-reveal'));
    const winH = window.innerHeight || 900;

    if (prefersReduced || typeof IntersectionObserver !== 'function') {
      revealEls.forEach((el) => el.classList.add('in-view'));
      return;
    }

    const revealObserver = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.remove('apple-reveal-pending');
          entry.target.classList.add('in-view');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -28px 0px' });

    revealEls.forEach((el) => {
      const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { top: 0 };
      if (rect.top < winH * 0.94) {
        el.classList.add('in-view');
      } else {
        el.classList.add('apple-reveal-pending');
        revealObserver.observe(el);
      }
    });

    const staggerContainers = [
      '.hero-stage-cards',
      '.apple-bento-grid',
      '.extension-grid',
      '.free-kpi-grid',
      '.feature-mini-grid'
    ];

    const staggerObserver = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.remove('stagger-pending');
          entry.target.classList.add('in-view');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.05, rootMargin: '0px 0px -20px 0px' });

    staggerContainers.forEach((sel) => {
      const container = document.querySelector(sel);
      if (!container || !container.children) return;
      Array.from(container.children).forEach((child, idx) => {
        if (!child || typeof child.setAttribute !== 'function') return;
        child.setAttribute('data-stagger-child', 'true');
        if (child.style && typeof child.style.setProperty === 'function') {
          child.style.setProperty('--stagger-idx', String(Math.min(idx, 6)));
        }
        const rect = typeof child.getBoundingClientRect === 'function' ? child.getBoundingClientRect() : { top: 0 };
        if (rect.top < winH * 0.96) {
          child.classList.add('in-view');
        } else {
          child.classList.add('stagger-pending');
          staggerObserver.observe(child);
        }
      });
    });
  }

  // ── 3. Accessible Mobile Drawer Escape, Outside-Click & Resize Dismiss ──
  function initMobileDrawerHandlers() {
    const drawer = document.getElementById('mobileDrawer');
    const menuBtn = document.getElementById('mobileMenuBtn');
    if (!drawer || typeof document.addEventListener !== 'function') return;

    const closeMobileDrawer = () => {
      if (!drawer.classList.contains('open')) return;
      drawer.classList.remove('open');
      if (menuBtn) {
        if (typeof menuBtn.setAttribute === 'function') {
          menuBtn.setAttribute('aria-expanded', 'false');
          menuBtn.setAttribute('aria-label', 'Menu');
        }
        if ('textContent' in menuBtn) {
          menuBtn.textContent = '☰';
        }
      }
    };

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeMobileDrawer();
    });

    document.addEventListener('click', (e) => {
      if (!drawer.classList.contains('open')) return;
      const target = e.target;
      const insideDrawer = typeof drawer.contains === 'function' && drawer.contains(target);
      const insideBtn = menuBtn && typeof menuBtn.contains === 'function' && menuBtn.contains(target);
      if (!insideDrawer && !insideBtn) closeMobileDrawer();
    });

    window.addEventListener('resize', () => {
      if ((window.innerWidth || 0) > 1120) closeMobileDrawer();
    }, { passive: true });
  }

  // ── 4. One-Shot Numeric Stat Count-Up ──
  function initStatCountUpAnimations() {
    if (prefersReduced || typeof document.querySelectorAll !== 'function') return;
    const targets = Array.from(document.querySelectorAll('[data-count-to]'));
    if (!targets.length) return;

    function animateValue(el) {
      if (!el || el.getAttribute('data-counted') === 'true') return;
      el.setAttribute('data-counted', 'true');
      const endVal = parseFloat(el.getAttribute('data-count-to') || '0');
      if (!Number.isFinite(endVal) || endVal <= 0) return;

      const prefix = el.getAttribute('data-count-prefix') || '';
      const suffix = el.getAttribute('data-count-suffix') || '';
      const decimals = parseInt(el.getAttribute('data-count-decimals') || '0', 10) || 0;
      const durationMs = 720;
      let startTs = null;

      function tick(ts) {
        if (startTs === null) startTs = ts;
        const t = Math.min(1, (ts - startTs) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        const current = endVal * eased;
        el.textContent = prefix + (decimals > 0 ? current.toFixed(decimals) : String(Math.round(current))) + suffix;
        if (t < 1 && typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(tick);
        } else {
          el.textContent = prefix + (decimals > 0 ? endVal.toFixed(decimals) : String(endVal)) + suffix;
        }
      }

      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(tick);
      }
    }

    if (typeof IntersectionObserver !== 'function') {
      targets.forEach(animateValue);
      return;
    }

    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animateValue(entry.target);
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.25 });

    const winH = window.innerHeight || 900;
    targets.forEach((el) => {
      const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { top: 9999 };
      if (rect.top < winH * 0.92 && rect.top >= 0) {
        animateValue(el);
      } else {
        observer.observe(el);
      }
    });
  }

  // ── 5. One-Shot Telemetry Meter Bar Fill ──
  function initTelemetryMeterAnimations() {
    if (typeof document.querySelectorAll !== 'function') return;
    const meterEls = Array.from(document.querySelectorAll('[data-meter-width], .apple-meter-fill'));
    if (!meterEls.length) return;

    function revealMeter(el) {
      if (!el || el.getAttribute('data-meter-animated') === 'true') return;
      el.setAttribute('data-meter-animated', 'true');
      const targetW = el.getAttribute('data-meter-width') || (el.style && el.style.width) || '';
      if (targetW && el.style) {
        el.style.setProperty('--meter-target', targetW);
      }
      if (el.classList) el.classList.add('is-meter-live');
    }

    if (prefersReduced || typeof IntersectionObserver !== 'function') {
      meterEls.forEach(revealMeter);
      return;
    }

    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          revealMeter(entry.target);
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.2 });

    const winH = window.innerHeight || 900;
    meterEls.forEach((el) => {
      const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { top: 9999 };
      if (rect.top < winH * 0.94 && rect.top >= 0) {
        revealMeter(el);
      } else {
        observer.observe(el);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
