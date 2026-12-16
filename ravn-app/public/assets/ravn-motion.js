/* ════════════════════════════════════════════════════════════════════════════
   RAVN MOTION ENGINE (v2026.12.15-17)
   1. Brushed-Gunmetal Metallic Navbar Cursor Glint & Scroll Elevation
   2. Wing-Spectrum Scroll Progress Beam (Cross-Browser)
   3. 60/120Hz Interpolated Foreground UI Parallax Engine (`translate`/`scale`)
   4. Spring IntersectionObserver Scroll Reveals & Staggered Cascades
   5. Interactive 3D Specular Tilt, Wing-Blade Border Trace, Magnetic Pill Buttons,
      Localized UI Click Ripples & Telemetry Stat Count-Up Animations
   ════════════════════════════════════════════════════════════════════════════ */
(function initRavnMotionEngine() {
  'use strict';

  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function boot() {
    const globalNav = document.querySelector('.apple-global-nav');
    const subnav = document.querySelector('.apple-subnav');
    const progressEl = document.querySelector('.apple-scroll-progress');

    if (progressEl) {
      progressEl.setAttribute('data-js-progress', 'true');
    }

    // ── 1. Metallic Navbar Cursor-Tracking Anisotropic Light Glint ──
    if (globalNav && !prefersReduced) {
      let targetShine = 50;
      let currentShine = 50;
      let navRaf = 0;

      function tickNavShine() {
        currentShine += (targetShine - currentShine) * 0.16;
        globalNav.style.setProperty('--nav-shine-x', currentShine.toFixed(2) + '%');
        if (Math.abs(targetShine - currentShine) > 0.08) {
          navRaf = requestAnimationFrame(tickNavShine);
        } else {
          navRaf = 0;
        }
      }

      globalNav.addEventListener('pointermove', (e) => {
        const rect = globalNav.getBoundingClientRect();
        if (!rect.width) return;
        targetShine = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
        if (!navRaf) navRaf = requestAnimationFrame(tickNavShine);
      }, { passive: true });

      globalNav.addEventListener('pointerleave', () => {
        targetShine = 50;
        if (!navRaf) navRaf = requestAnimationFrame(tickNavShine);
      }, { passive: true });
    }

    // ── 2. Spring Scroll-Reveal Entrance (Never Leaves Sections Hidden) ──
    const revealEls = Array.from(document.querySelectorAll('.apple-reveal'));
    if (!prefersReduced && revealEls.length && 'IntersectionObserver' in window) {
      const winH = window.innerHeight || 900;
      const revealObserver = new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            obs.unobserve(entry.target);
          }
        });
      }, { threshold: 0.06, rootMargin: '0px 0px -36px 0px' });

      revealEls.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < winH * 0.96) {
          el.classList.add('in-view');
        } else {
          el.classList.add('apple-reveal-pending');
          revealObserver.observe(el);
        }
      });
    } else {
      revealEls.forEach((el) => el.classList.add('in-view'));
    }

    // ── 3. Collect Multi-Depth Parallax Nodes ──
    const parallaxNodes = [];
    const seen = new Set();

    function registerNode(el, cfg) {
      if (!el || seen.has(el)) return;
      seen.add(el);
      parallaxNodes.push({
        el,
        speedY: cfg.speedY || 0,
        speedX: cfg.speedX || 0,
        rangePx: cfg.rangePx || 180,
        scaleMin: cfg.scaleMin || 1,
        scaleMax: cfg.scaleMax || 1,
        mode: cfg.mode || 'viewport', // 'viewport' | 'page' | 'console'
        curX: 0,
        curY: 0,
        curS: 1
      });
    }

    if (!prefersReduced) {
      // Explicit data-parallax elements take highest precedence
      document.querySelectorAll('[data-parallax]').forEach((el) => {
        const rawY = parseFloat(el.getAttribute('data-parallax') || '0');
        const rawX = parseFloat(el.getAttribute('data-parallax-x') || '0');
        const scaleAttr = el.getAttribute('data-parallax-scale');
        const mode = el.getAttribute('data-parallax-mode') || 'viewport';
        let scaleMin = 1;
        let scaleMax = 1;
        if (scaleAttr === 'true') {
          scaleMin = 0.96;
          scaleMax = 1.02;
        } else if (scaleAttr && scaleAttr.includes(',')) {
          const parts = scaleAttr.split(',').map(Number);
          if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
            scaleMin = parts[0];
            scaleMax = parts[1];
          }
        }
        registerNode(el, {
          speedY: Number.isNaN(rawY) ? 0 : rawY,
          speedX: Number.isNaN(rawX) ? 0 : rawX,
          rangePx: parseFloat(el.getAttribute('data-parallax-range') || '190') || 190,
          scaleMin,
          scaleMax,
          mode
        });
      });

      // Console hardware internal zoom parallax
      document.querySelectorAll('.parallax-console-zoom').forEach((el) => {
        registerNode(el, { speedY: 0.08, rangePx: 140, scaleMin: 1.02, scaleMax: 1.11, mode: 'console' });
      });

      // Legacy & semantic utility classes
      document.querySelectorAll('.apple-parallax-slow').forEach((el) => {
        registerNode(el, { speedY: 0.14, rangePx: 185, mode: 'viewport' });
      });
      document.querySelectorAll('.apple-parallax-medium').forEach((el) => {
        registerNode(el, { speedY: -0.11, rangePx: 185, scaleMin: 0.975, scaleMax: 1.015, mode: 'viewport' });
      });
      document.querySelectorAll('.apple-parallax-fast').forEach((el) => {
        registerNode(el, { speedY: 0.22, rangePx: 200, mode: 'viewport' });
      });
    }

    // ── 4. Smooth 60/120Hz Interpolated Scroll Loop (Auto-Idle When Settled) ──
    let rafId = 0;

    function updateScrollChrome() {
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const isScrolled = scrollY > 18;
      if (globalNav) globalNav.classList.toggle('scrolled', isScrolled);
      if (subnav) subnav.classList.toggle('scrolled', scrollY > 44);

      if (progressEl) {
        const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const ratio = Math.max(0, Math.min(1, scrollY / docH));
        progressEl.style.setProperty('--scroll-progress', ratio.toFixed(4));
      }
    }

    function stepParallax() {
      updateScrollChrome();

      if (prefersReduced || !parallaxNodes.length) {
        rafId = 0;
        return;
      }

      const winH = window.innerHeight || 900;
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - winH);
      const pageProgress = Math.max(0, Math.min(1, scrollY / maxScroll));
      const isCompact = window.innerWidth < 760;
      const damp = isCompact ? 0.45 : 1;

      let stillMoving = false;
      const measuredRects = new Array(parallaxNodes.length);

      // Pass 1: Batch ALL DOM layout reads before any writes (prevents forced reflow thrashing)
      for (let i = 0; i < parallaxNodes.length; i++) {
        const item = parallaxNodes[i];
        if (item.mode !== 'page') {
          measuredRects[i] = item.el.getBoundingClientRect();
        }
      }

      // Pass 2: Compute targets and apply style writes cleanly in one pass
      for (let i = 0; i < parallaxNodes.length; i++) {
        const item = parallaxNodes[i];
        let targetX = 0;
        let targetY = 0;
        let targetS = 1;

        if (item.mode === 'page') {
          const norm = (pageProgress - 0.5) * 2;
          targetY = norm * item.rangePx * item.speedY * damp;
          targetX = norm * item.speedX * damp;
        } else {
          const rect = measuredRects[i];
          const total = winH + Math.max(1, rect.height);
          const rawProgress = (winH - rect.top) / total;
          const clamped = Math.max(-0.15, Math.min(1.15, rawProgress));
          const norm = (clamped - 0.5) * 2;

          targetY = -norm * item.rangePx * item.speedY * damp;
          targetX = norm * item.speedX * damp;

          if (item.scaleMax !== item.scaleMin) {
            const centerFocus = 1 - Math.min(1, Math.abs(norm));
            targetS = item.scaleMin + (item.scaleMax - item.scaleMin) * centerFocus;
          }
        }

        const prevX = item.curX;
        const prevY = item.curY;
        const prevS = item.curS;
        const lerp = 0.16;
        item.curX += (targetX - item.curX) * lerp;
        item.curY += (targetY - item.curY) * lerp;
        item.curS += (targetS - item.curS) * lerp;

        if (
          Math.abs(targetX - item.curX) > 0.14 ||
          Math.abs(targetY - item.curY) > 0.14 ||
          Math.abs(targetS - item.curS) > 0.001
        ) {
          stillMoving = true;
        } else {
          item.curX = targetX;
          item.curY = targetY;
          item.curS = targetS;
        }

        if (
          Math.abs(item.curX - prevX) > 0.04 ||
          Math.abs(item.curY - prevY) > 0.04 ||
          Math.abs(item.curS - prevS) > 0.0002
        ) {
          if (item.mode === 'console') {
            item.el.style.setProperty('--px-inner-y', item.curY.toFixed(2) + 'px');
            item.el.style.setProperty('--px-inner-scale', item.curS.toFixed(4));
          } else {
            item.el.style.setProperty('--px-x', item.curX.toFixed(2) + 'px');
            item.el.style.setProperty('--px-y', item.curY.toFixed(2) + 'px');
            if (item.scaleMax !== item.scaleMin) {
              item.el.style.setProperty('--px-scale', item.curS.toFixed(4));
            }
          }
        }
      }

      if (stillMoving) {
        rafId = requestAnimationFrame(stepParallax);
      } else {
        rafId = 0;
      }
    }

    function scheduleParallax() {
      if (!rafId) {
        rafId = requestAnimationFrame(stepParallax);
      }
    }

    window.addEventListener('scroll', scheduleParallax, { passive: true });
    window.addEventListener('resize', scheduleParallax, { passive: true });

    // Initial paint alignment
    updateScrollChrome();
    if (!prefersReduced && parallaxNodes.length) {
      stepParallax();
    }

    // ── 5. Interactive 3D Specular Tilt, Magnetic Pill Buttons, Staggered Cascades & Mobile Drawer UX ──
    initInteractiveHoverEngine();

    // ── 6. Foreground Stat Telemetry Count-Up, Localized Button Ripples & RAVN Crest Tactile Sheen ──
    initStatCountUpAnimations();
    initTelemetryMeterAnimations();
    initUiClickRipples();
    initHeroCrestInteractions();

    // ── 7. Interactive Sculpted Vector RAVN Bird Companion & Slipstream Engine ──
    initRavnBirdCompanion();
  }

  function initInteractiveHoverEngine() {
    if (typeof document.querySelectorAll !== 'function') return;

    // A. Accessible Mobile Drawer Escape, Outside-Click & Viewport-Resize Dismiss
    const drawer = document.getElementById('mobileDrawer');
    const menuBtn = document.getElementById('mobileMenuBtn');
    if (drawer && typeof document.addEventListener === 'function') {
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
        if (e.key === 'Escape') {
          closeMobileDrawer();
        }
      });
      document.addEventListener('click', (e) => {
        if (!drawer.classList.contains('open')) return;
        const target = e.target;
        const insideDrawer = typeof drawer.contains === 'function' && drawer.contains(target);
        const insideBtn = menuBtn && typeof menuBtn.contains === 'function' && menuBtn.contains(target);
        if (!insideDrawer && !insideBtn) {
          closeMobileDrawer();
        }
      });
      if (typeof window.addEventListener === 'function') {
        window.addEventListener('resize', () => {
          if ((window.innerWidth || 0) > 1120) {
            closeMobileDrawer();
          }
        });
      }
    }

    if (prefersReduced) return;

    // Detect coarse touch devices cleanly so mobile taps never get stuck hover tilts
    const isCoarseTouch =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: none) and (pointer: coarse)').matches;

    // B. Staggered Scroll-Reveal Children Cascade
    if ('IntersectionObserver' in window) {
      const winH = window.innerHeight || 900;
      const staggerContainers = [
        '.hero-product-dock',
        '.hero-stage-cards',
        '.apple-bento-grid',
        '.extension-grid',
        '.free-kpi-grid',
        '.feature-mini-grid'
      ];
      const staggerObserver = new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            obs.unobserve(entry.target);
          }
        });
      }, { threshold: 0.05, rootMargin: '0px 0px -24px 0px' });

      staggerContainers.forEach((sel) => {
        const container = document.querySelector(sel);
        if (!container || !container.children) return;
        Array.from(container.children).forEach((child, idx) => {
          if (!child || typeof child.setAttribute !== 'function') return;
          child.setAttribute('data-stagger-child', 'true');
          if (child.style && typeof child.style.setProperty === 'function') {
            child.style.setProperty('--stagger-idx', String(Math.min(idx, 7)));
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

    if (isCoarseTouch) return;

    // C & D. Smooth 120Hz Spring-Damped 3D Specular Glass Card Tilt & Magnetic Pill Hover
    const springItems = [];
    let springRaf = 0;

    function tickSprings() {
      let active = false;
      for (let i = 0; i < springItems.length; i++) {
        const s = springItems[i];
        const k = 0.24;
        const drx = s.trx - s.crx;
        const dry = s.try - s.cry;
        const dl = s.tlift - s.clift;
        const dmx = s.tmx - s.cmx;
        const dmy = s.tmy - s.cmy;

        if (Math.abs(drx) > 0.015 || Math.abs(dry) > 0.015 || Math.abs(dl) > 0.03 || Math.abs(dmx) > 0.03 || Math.abs(dmy) > 0.03) {
          s.crx += drx * k;
          s.cry += dry * k;
          s.clift += dl * k;
          s.cmx += dmx * k;
          s.cmy += dmy * k;
          active = true;
        } else {
          s.crx = s.trx;
          s.cry = s.try;
          s.clift = s.tlift;
          s.cmx = s.tmx;
          s.cmy = s.cmy = s.tmy;
        }

        if (s.dirty) {
          if (s.kind === 'tilt') {
            s.el.style.setProperty('--tilt-rx', s.crx.toFixed(2) + 'deg');
            s.el.style.setProperty('--tilt-ry', s.cry.toFixed(2) + 'deg');
            s.el.style.setProperty('--hover-lift', s.clift.toFixed(2) + 'px');
            s.el.style.setProperty('--mouse-x', s.cmx.toFixed(1) + 'px');
            s.el.style.setProperty('--mouse-y', s.cmy.toFixed(1) + 'px');
          } else {
            s.el.style.setProperty('--mag-x', s.cmx.toFixed(2) + 'px');
            s.el.style.setProperty('--mag-y', s.cmy.toFixed(2) + 'px');
          }
          if (Math.abs(s.trx - s.crx) <= 0.015 && Math.abs(s.try - s.cry) <= 0.015 && Math.abs(s.tlift - s.clift) <= 0.03 && Math.abs(s.tmx - s.cmx) <= 0.03 && Math.abs(s.tmy - s.cmy) <= 0.03) {
            s.dirty = false;
          }
        }
      }
      if (active) {
        springRaf = requestAnimationFrame(tickSprings);
      } else {
        springRaf = 0;
      }
    }

    function ensureSpringLoop() {
      if (!springRaf && typeof requestAnimationFrame === 'function') {
        springRaf = requestAnimationFrame(tickSprings);
      }
    }

    const tiltSelector = '.apple-tilt-card, .hero-dock-card, .hero-stage-card, .extension-card, .free-kpi-card, .feature-mini-card, .product-chip, .plan-card';
    const tiltEls = Array.from(document.querySelectorAll(tiltSelector));
    tiltEls.forEach((el) => {
      if (!el || typeof el.addEventListener !== 'function') return;
      if (el.getAttribute('data-tilt-bound') === 'true') return;
      el.setAttribute('data-tilt-bound', 'true');

      const isLarge = el.classList.contains('apple-window-frame') || el.classList.contains('apple-bento-span-8') || el.classList.contains('apple-bento-span-12');
      const maxDeg = isLarge ? 1.8 : 4.2;
      const state = { el, kind: 'tilt', crx: 0, cry: 0, clift: 0, cmx: 0, cmy: 0, trx: 0, try: 0, tlift: 0, tmx: 0, tmy: 0, dirty: false };
      springItems.push(state);

      el.addEventListener('pointermove', (e) => {
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const relX = e.clientX - rect.left;
        const relY = e.clientY - rect.top;
        const normX = (relX / rect.width) * 2 - 1;
        const normY = (relY / rect.height) * 2 - 1;

        state.tmx = relX;
        state.tmy = relY;
        state.try = normX * maxDeg;
        state.trx = -normY * maxDeg;
        state.tlift = isLarge ? -2 : -5;
        state.dirty = true;
        ensureSpringLoop();
      }, { passive: true });

      el.addEventListener('pointerleave', () => {
        state.trx = 0;
        state.try = 0;
        state.tlift = 0;
        state.dirty = true;
        ensureSpringLoop();
      }, { passive: true });
    });

    const magSelector = '.apple-btn-hero, .hero-reel-toggle-btn, .platform-dl-btn, .apple-btn-primary';
    const magEls = Array.from(document.querySelectorAll(magSelector));
    magEls.forEach((btn) => {
      if (!btn || typeof btn.addEventListener !== 'function') return;
      if (btn.getAttribute('data-magnetic') === 'true') return;
      btn.setAttribute('data-magnetic', 'true');

      const state = { el: btn, kind: 'mag', crx: 0, cry: 0, clift: 0, cmx: 0, cmy: 0, trx: 0, try: 0, tlift: 0, tmx: 0, tmy: 0, dirty: false };
      springItems.push(state);

      btn.addEventListener('pointermove', (e) => {
        const rect = btn.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const dx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)) * 4.4;
        const dy = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)) * 3.4;
        state.tmx = Math.max(-5, Math.min(5, dx));
        state.tmy = Math.max(-4, Math.min(4, dy));
        state.dirty = true;
        ensureSpringLoop();
      }, { passive: true });

      btn.addEventListener('pointerleave', () => {
        state.tmx = 0;
        state.tmy = 0;
        state.dirty = true;
        ensureSpringLoop();
      }, { passive: true });
    });
  }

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
      const durationMs = 880;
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

  function initUiClickRipples() {
    if (prefersReduced || typeof document.querySelectorAll !== 'function' || typeof document.createElement !== 'function') return;
    const rippleEls = Array.from(
      document.querySelectorAll('.apple-btn-primary, .apple-btn-emerald, .hero-stage-card, .hero-reel-toggle-btn, .platform-dl-btn')
    );

    rippleEls.forEach((el) => {
      if (!el || typeof el.addEventListener !== 'function') return;
      if (el.getAttribute('data-ripple-bound') === 'true') return;
      el.setAttribute('data-ripple-bound', 'true');

      el.addEventListener('pointerdown', (e) => {
        if (typeof el.getBoundingClientRect !== 'function') return;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const ripple = document.createElement('span');
        ripple.className = 'ravn-ui-ripple';
        ripple.setAttribute('aria-hidden', 'true');
        ripple.style.left = (e.clientX - rect.left).toFixed(1) + 'px';
        ripple.style.top = (e.clientY - rect.top).toFixed(1) + 'px';
        el.appendChild(ripple);
        setTimeout(() => {
          if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
        }, 680);
      }, { passive: true });
    });
  }

  function initHeroCrestInteractions() {
    if (prefersReduced || typeof document.getElementById !== 'function') return;
    const crestWrap = document.getElementById('heroStageCrestWrap');
    if (!crestWrap || typeof crestWrap.addEventListener !== 'function') return;

    crestWrap.addEventListener('pointermove', (e) => {
      const rect = typeof crestWrap.getBoundingClientRect === 'function' ? crestWrap.getBoundingClientRect() : null;
      if (!rect || !rect.width || !rect.height) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const angleDeg = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
      crestWrap.style.setProperty('--ravn-rim-angle', angleDeg.toFixed(1) + 'deg');
    }, { passive: true });

    const stageViewport = document.getElementById('heroShowcaseViewport');
    if (stageViewport && typeof stageViewport.addEventListener === 'function') {
      stageViewport.addEventListener('pointermove', (e) => {
        const sr = typeof stageViewport.getBoundingClientRect === 'function' ? stageViewport.getBoundingClientRect() : null;
        if (!sr || !sr.width || !sr.height) return;
        const pctX = Math.max(0, Math.min(100, ((e.clientX - sr.left) / sr.width) * 100));
        const pctY = Math.max(0, Math.min(100, ((e.clientY - sr.top) / sr.height) * 100));
        stageViewport.style.setProperty('--stage-mx', pctX.toFixed(1) + '%');
        stageViewport.style.setProperty('--stage-my', pctY.toFixed(1) + '%');
      }, { passive: true });
      stageViewport.addEventListener('pointerleave', () => {
        stageViewport.style.setProperty('--stage-mx', '50%');
        stageViewport.style.setProperty('--stage-my', '0%');
      }, { passive: true });
    }
  }

  /**
   * Hardware OpenGL ES / WebGL 3D Multi-Bone Skeletal Pipeline:
   * 1. Volumetric 3D solid raven rig (watertight lofted torso, neck collar, skull, hooked upper/lower beak,
   *    crown plumes, throat hackles, 3-bone articulated wings w/ slotted primaries & 9-feather diamond tail, talons)
   * 2. Procedural 256x256 anisotropic barbule & brushed-titanium LUT texture, Z-buffered depth occlusion,
   *    Blinn-Phong cursor lighting, Fresnel cyan-sapphire-violet iridescence, blinkable glowing 3D eyes
   * 3. Additive GPU SDF halos, sonic shockwaves, 3D feather shards, air motes & true 3D wingtip ribbon trails
   */
  function createRavnWebGLRenderer(canvas, spriteSpecs, onBaseReady) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    const glOpts = { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' };
    const gl = canvas.getContext('webgl2', glOpts) || canvas.getContext('webgl', glOpts) || canvas.getContext('experimental-webgl', glOpts);
    if (!gl || typeof gl.createShader !== 'function' || typeof gl.createProgram !== 'function') return null;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (typeof gl.getShaderParameter === 'function' && !gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    function buildProgram(vsSrc, fsSrc) {
      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) return null;
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (typeof gl.getProgramParameter === 'function' && !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        gl.deleteProgram(prog);
        return null;
      }
      return prog;
    }

    const rigVS = [
      'precision highp float;',
      'attribute vec3 aPos;',
      'attribute vec3 aNorm;',
      'attribute vec2 aUv;',
      'attribute vec2 aPart;',
      'uniform mat4 uProj;',
      'uniform mat4 uModel;',
      'uniform vec4 uShape;',
      'uniform float uFlutter;',
      'varying vec2 vUv;',
      'varying vec2 vPart;',
      'varying vec3 vLocalNorm;',
      'varying vec3 vWorldPos;',
      'varying vec3 vNormal;',
      'void main() {',
      '  vUv = aUv;',
      '  vPart = aPart;',
      '  vLocalNorm = aNorm;',
      '  vec3 p = aPos;',
      '  vec3 n = aNorm;',
      '  if (aPart.x > 0.5 && aPart.x < 1.5) {',
      '    float u = aUv.x;',
      '    float len = max(uShape.x, 1.0);',
      '    float wid = max(uShape.y, 1.0);',
      '    float thk = max(uShape.z, 0.3);',
      '    float arch = uShape.w;',
      '    float flutter = sin(uFlutter + u * 6.283) * u * u * 1.4;',
      '    p = vec3(p.x * len, p.y * thk + arch * u * u + flutter, p.z * wid);',
      '    vec3 nScaled = vec3(n.x / len, n.y / thk, n.z / wid);',
      '    float slope = (2.0 * arch * u) / len;',
      '    n = normalize(vec3(nScaled.x - slope * nScaled.y, nScaled.y, nScaled.z));',
      '  }',
      '  vec4 worldPos = uModel * vec4(p, 1.0);',
      '  vWorldPos = worldPos.xyz;',
      '  vNormal = normalize((uModel * vec4(n, 0.0)).xyz);',
      '  gl_Position = uProj * worldPos;',
      '}'
    ].join('\n');

    const rigFS = [
      'precision highp float;',
      'uniform sampler2D uDetailTex;',
      'uniform vec3 uColorA;',
      'uniform vec3 uColorB;',
      'uniform vec3 uAccent;',
      'uniform vec3 uLightPos;',
      'uniform vec3 uCamPos;',
      'uniform float uBlink;',
      'uniform float uAlpha;',
      'uniform float uBoost;',
      'uniform float uDepthDim;',
      'varying vec2 vUv;',
      'varying vec2 vPart;',
      'varying vec3 vLocalNorm;',
      'varying vec3 vWorldPos;',
      'varying vec3 vNormal;',
      'void main() {',
      '  vec3 N = normalize(vNormal);',
      '  vec3 V = normalize(uCamPos - vWorldPos);',
      '  if (dot(N, V) < 0.0) N = -N;',
      '  vec3 L = normalize(uLightPos - vWorldPos);',
      '  vec3 Lrim = normalize(vec3(-0.35, 0.82, 0.45));',
      '  vec3 H = normalize(L + V);',
      '  float ndl = max(dot(N, L), 0.0);',
      '  float ndlTop = max(dot(N, Lrim), 0.0);',
      '  float fresnel = pow(max(1.0 - clamp(dot(N, V), 0.0, 1.0), 0.0001), 2.35);',
      '  vec3 tex = texture2D(uDetailTex, vec2(vUv.x * 1.6, vUv.y)).rgb;',
      '  vec3 col = vec3(0.04);',
      '  if (vPart.x > 2.5) {',
      '    vec3 gazeDir = normalize(vec3(0.55, 0.12, 0.82));',
      '    float gazeDot = dot(normalize(vLocalNorm), gazeDir);',
      '    float irisMask = smoothstep(0.68, 0.86, gazeDot);',
      '    float pupilMask = smoothstep(0.95, 0.985, gazeDot);',
      '    if (uBlink > 0.5) {',
      '      col = vec3(0.03, 0.05, 0.10);',
      '    } else {',
      '      col = mix(vec3(0.03, 0.05, 0.11), uAccent * 1.45, irisMask);',
      '      col = mix(col, vec3(0.01, 0.02, 0.05), pupilMask);',
      '      col += vec3(0.92, 0.98, 1.0) * smoothstep(0.92, 0.97, dot(normalize(vLocalNorm), normalize(L + vec3(0.2, 0.35, 0.6))));',
      '    }',
      '  } else if (vPart.x > 1.35) {',
      '    vec3 baseBeak = mix(vec3(0.04, 0.06, 0.12), vec3(0.22, 0.30, 0.48), clamp(vUv.x, 0.0, 1.0));',
      '    float specMetal = pow(max(dot(N, H), 0.0001), 38.0) * 0.72;',
      '    float culmen = smoothstep(0.32, 0.9, vLocalNorm.y) * 0.24;',
      '    col = baseBeak * (0.55 + 0.5 * ndl + 0.32 * ndlTop) + vec3(0.84, 0.92, 1.0) * (specMetal + culmen) + uAccent * fresnel * 0.45;',
      '  } else if (vPart.x > 0.5) {',
      '    float quill = tex.b * 0.38;',
      '    float barb = tex.r * 0.16 + tex.g * 0.08;',
      '    float tipFactor = smoothstep(0.18, 0.96, vUv.x);',
      '    vec3 blade = mix(uColorA, uColorB, tipFactor) + vec3(0.16, 0.24, 0.40) * quill + vec3(barb * 0.10);',
      '    float spec = pow(max(dot(N, H), 0.0001), 22.0) * (0.28 + uBoost * 0.25);',
      '    vec3 rimCol = mix(uAccent, uColorB, 0.5);',
      '    col = blade * (0.56 + 0.48 * ndl + 0.32 * ndlTop) + vec3(0.86, 0.94, 1.0) * spec + rimCol * fresnel * (0.52 + uBoost * 0.32);',
      '  } else {',
      '    float scallop = tex.g * 0.09;',
      '    float dorsalTone = smoothstep(-0.4, 0.85, vLocalNorm.y);',
      '    vec3 plum = mix(vec3(0.03, 0.045, 0.095), vec3(0.10, 0.17, 0.34), dorsalTone) + vec3(scallop);',
      '    float specPlum = pow(max(dot(N, H), 0.0001), 16.0) * 0.22;',
      '    vec3 irid = mix(uAccent, vec3(0.49, 0.23, 0.93), 1.0 - clamp(vUv.x, 0.0, 1.0));',
      '    col = plum * (0.58 + 0.46 * ndl + 0.3 * ndlTop) + vec3(0.82, 0.90, 1.0) * specPlum + irid * fresnel * (0.46 + uBoost * 0.28);',
      '  }',
      '  if (vPart.x <= 2.5) {',
      '    col = mix(vec3(0.016, 0.032, 0.085), col * uDepthDim, clamp(uDepthDim * 0.85 + 0.15, 0.0, 1.0));',
      '  } else {',
      '    col *= (0.72 + 0.28 * uDepthDim);',
      '  }',
      '  gl_FragColor = vec4(col * uAlpha, uAlpha);',
      '}'
    ].join('\n');

    const fxVS = [
      'precision highp float;',
      'attribute vec2 aQuad;',
      'uniform mat4 uProj;',
      'uniform mat4 uModel;',
      'uniform vec2 uScale;',
      'varying vec2 vLocal;',
      'void main() {',
      '  vLocal = aQuad;',
      '  gl_Position = uProj * uModel * vec4(aQuad.x * uScale.x, aQuad.y * uScale.y, 0.0, 1.0);',
      '}'
    ].join('\n');

    const fxFS = [
      'precision highp float;',
      'uniform float uMode;',
      'uniform vec3 uAccent;',
      'uniform vec3 uAltAccent;',
      'uniform float uAlpha;',
      'varying vec2 vLocal;',
      'void main() {',
      '  float r = length(vLocal);',
      '  if (uMode < 0.5) {',
      '    float halo = exp(-r * r * 5.2) * (1.0 - smoothstep(0.75, 1.0, r));',
      '    vec3 col = mix(uAccent, uAltAccent, clamp(r * 0.85, 0.0, 1.0));',
      '    gl_FragColor = vec4(col * halo * uAlpha, 0.0);',
      '  } else if (uMode < 1.5) {',
      '    float ring1 = 1.0 - smoothstep(0.0, 0.08, abs(r - 0.86));',
      '    float ring2 = (1.0 - smoothstep(0.0, 0.11, abs(r - 0.72))) * 0.55;',
      '    vec3 col = uAccent * ring1 + uAltAccent * ring2;',
      '    gl_FragColor = vec4(col * uAlpha, 0.0);',
      '  } else if (uMode < 2.5) {',
      '    float bladeY = abs(vLocal.y) / max(0.08, 1.0 - abs(vLocal.x));',
      '    float mask = step(abs(vLocal.x), 1.0) * (1.0 - smoothstep(0.25, 0.45, bladeY));',
      '    float spine = (1.0 - smoothstep(0.0, 0.12, abs(vLocal.y))) * 0.45;',
      '    vec3 col = mix(uAltAccent, uAccent, clamp((vLocal.x + 1.0) * 0.5, 0.0, 1.0)) + vec3(0.85, 0.94, 1.0) * spine;',
      '    gl_FragColor = vec4(col * mask * uAlpha, 0.0);',
      '  } else {',
      '    float spark = exp(-r * r * 7.5) * (1.0 - smoothstep(0.65, 1.0, r));',
      '    gl_FragColor = vec4(uAccent * spark * uAlpha, 0.0);',
      '  }',
      '}'
    ].join('\n');

    const ribbonVS = [
      'precision highp float;',
      'attribute vec3 aPos;',
      'attribute vec2 aMeta;',
      'uniform mat4 uProj;',
      'varying float vSide;',
      'varying float vT;',
      'void main() {',
      '  vSide = aMeta.x;',
      '  vT = aMeta.y;',
      '  gl_Position = uProj * vec4(aPos, 1.0);',
      '}'
    ].join('\n');

    const ribbonFS = [
      'precision highp float;',
      'uniform vec3 uColor;',
      'uniform float uAlpha;',
      'varying float vSide;',
      'varying float vT;',
      'void main() {',
      '  float core = exp(-vSide * vSide * 5.2);',
      '  float fade = vT * (1.0 - smoothstep(0.85, 1.0, vT));',
      '  gl_FragColor = vec4(uColor * core * fade * uAlpha, 0.0);',
      '}'
    ].join('\n');

    const rigProg = buildProgram(rigVS, rigFS);
    const fxProg = buildProgram(fxVS, fxFS);
    const ribbonProg = buildProgram(ribbonVS, ribbonFS);
    if (!rigProg || !fxProg || !ribbonProg) return null;

    // ── Build Volumetric 3D Multi-Part Anatomical Mesh Buffers ──
    const verts = [];
    const indices = [];

    function pushVert(px, py, pz, nx, ny, nz, u, v, partType, tipBlend) {
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const idx = verts.length / 10;
      verts.push(px, py, pz, nx / nLen, ny / nLen, nz / nLen, u, v, partType, tipBlend);
      return idx;
    }

    function makeLoft(rings, segs) {
      const offset = indices.length;
      const baseV = [];
      for (let i = 0; i < rings.length; i++) {
        const rg = rings[i];
        const prev = rings[Math.max(0, i - 1)];
        const next = rings[Math.min(rings.length - 1, i + 1)];
        const dCx = next.x - prev.x;
        const dCy = next.cy - prev.cy;
        const dRy = (next.ry - prev.ry) * 0.6;
        const u = i / Math.max(1, rings.length - 1);
        const row = [];
        for (let s = 0; s <= segs; s++) {
          const th = (s / segs) * Math.PI * 2;
          const ct = Math.cos(th);
          const st = Math.sin(th);
          const py = rg.cy + rg.ry * st;
          const pz = (rg.cz || 0) + rg.rz * ct;
          const ny = st / Math.max(0.25, rg.ry);
          const nz = ct / Math.max(0.25, rg.rz);
          const nx = -(dCy * st + dRy * Math.abs(st)) / Math.max(1, Math.abs(dCx));
          row.push(pushVert(rg.x, py, pz, nx, ny, nz, u, s / segs, rg.p || 0, u));
        }
        baseV.push(row);
      }
      for (let i = 0; i < rings.length - 1; i++) {
        for (let s = 0; s < segs; s++) {
          const a = baseV[i][s], b = baseV[i + 1][s], c = baseV[i + 1][s + 1], d = baseV[i][s + 1];
          indices.push(a, b, d, b, c, d);
        }
      }
      return { offset, count: indices.length - offset };
    }

    function makeWingPanel(span, chordRoot, chordTip, camber) {
      const offset = indices.length;
      const zSteps = 4;
      const loopPts = [
        [0.42, 0.0, 0.9, 0.25],
        [0.18, 1.0, 0.25, 0.98],
        [-0.25, 0.62, -0.32, 0.94],
        [-0.62, 0.02, -0.85, 0.25],
        [-0.22, -0.34, -0.25, -0.92],
        [0.18, -0.42, 0.28, -0.95]
      ];
      const rows = [];
      for (let iz = 0; iz <= zSteps; iz++) {
        const uz = iz / zSteps;
        const z = uz * span;
        const chord = chordRoot + (chordTip - chordRoot) * uz;
        const thick = (3.4 - uz * 1.4) * camber;
        const xShift = -uz * 3.0;
        const row = [];
        for (let p = 0; p < loopPts.length; p++) {
          const pt = loopPts[p];
          row.push(pushVert(pt[0] * chord + xShift, pt[1] * thick, z, pt[2], pt[3], 0.08, uz, p / loopPts.length, 0, uz));
        }
        rows.push(row);
      }
      for (let iz = 0; iz < zSteps; iz++) {
        for (let p = 0; p < loopPts.length; p++) {
          const pn = (p + 1) % loopPts.length;
          indices.push(rows[iz][p], rows[iz + 1][p], rows[iz][pn], rows[iz][pn], rows[iz + 1][p], rows[iz + 1][pn]);
        }
      }
      return { offset, count: indices.length - offset };
    }

    function makeFeatherUnit() {
      const offset = indices.length;
      const uSlices = 6;
      const profile = [
        [0.0, 1.0, 0.0, 1.0],
        [0.36, 0.28, 0.45, 0.86],
        [0.50, 0.0, 0.94, 0.15],
        [0.32, -0.35, 0.35, -0.92],
        [-0.32, -0.35, -0.35, -0.92],
        [-0.50, 0.0, -0.94, 0.15],
        [-0.36, 0.28, -0.45, 0.86]
      ];
      const rows = [];
      for (let i = 0; i <= uSlices; i++) {
        const u = i / uSlices;
        const wf = Math.max(0.05, Math.sin(Math.pow(u, 0.65) * Math.PI * 0.96) * (1.0 - 0.12 * u) + (1.0 - u) * 0.24);
        const tf = 1.0 - 0.58 * u;
        const row = [];
        for (let p = 0; p < profile.length; p++) {
          const pt = profile[p];
          row.push(pushVert(u, pt[1] * tf, pt[0] * wf, pt[2] * 0.35, pt[3], pt[2], u, (pt[0] + 0.5), 1.0, u));
        }
        rows.push(row);
      }
      for (let i = 0; i < uSlices; i++) {
        for (let p = 0; p < profile.length; p++) {
          const pn = (p + 1) % profile.length;
          indices.push(rows[i][p], rows[i + 1][p], rows[i][pn], rows[i][pn], rows[i + 1][p], rows[i + 1][pn]);
        }
      }
      return { offset, count: indices.length - offset };
    }

    function makeSphere(rad, stacks, slices, partType) {
      const offset = indices.length;
      const rows = [];
      for (let st = 0; st <= stacks; st++) {
        const phi = (st / stacks) * Math.PI;
        const row = [];
        for (let sl = 0; sl <= slices; sl++) {
          const th = (sl / slices) * Math.PI * 2;
          const nx = Math.sin(phi) * Math.cos(th);
          const ny = Math.cos(phi);
          const nz = Math.sin(phi) * Math.sin(th);
          row.push(pushVert(nx * rad, ny * rad, nz * rad, nx, ny, nz, st / stacks, sl / slices, partType, 1.0));
        }
        rows.push(row);
      }
      for (let st = 0; st < stacks; st++) {
        for (let sl = 0; sl < slices; sl++) {
          indices.push(rows[st][sl], rows[st + 1][sl], rows[st][sl + 1], rows[st][sl + 1], rows[st + 1][sl], rows[st + 1][sl + 1]);
        }
      }
      return { offset, count: indices.length - offset };
    }

    const meshes = {
      torso: makeLoft([
        { x: -24.5, cy: -1.0, ry: 0.01, rz: 0.01, p: 0 },
        { x: -20.5, cy: -0.8, ry: 4.5, rz: 4.3, p: 0 },
        { x: -12.5, cy: -0.4, ry: 8.8, rz: 8.4, p: 0 },
        { x: -2.5, cy: 0.6, ry: 12.6, rz: 11.4, p: 0 },
        { x: 6.2, cy: 2.2, ry: 13.8, rz: 12.0, p: 0 },
        { x: 13.8, cy: 5.0, ry: 11.2, rz: 9.6, p: 0 },
        { x: 18.2, cy: 8.4, ry: 7.8, rz: 7.4, p: 0 },
        { x: 19.2, cy: 9.0, ry: 0.01, rz: 0.01, p: 0 }
      ], 14),
      neck: makeLoft([
        { x: -4.2, cy: 0.0, ry: 8.4, rz: 8.0, p: 0 },
        { x: 1.2, cy: 3.4, ry: 7.4, rz: 7.0, p: 0 },
        { x: 6.2, cy: 6.8, ry: 6.5, rz: 6.3, p: 0 },
        { x: 9.8, cy: 8.6, ry: 5.6, rz: 5.4, p: 0 }
      ], 10),
      head: makeLoft([
        { x: -5.5, cy: 0.8, ry: 0.01, rz: 0.01, p: 0 },
        { x: -4.4, cy: 1.2, ry: 5.8, rz: 5.6, p: 0 },
        { x: 1.0, cy: 3.2, ry: 8.2, rz: 7.9, p: 0 },
        { x: 6.5, cy: 4.0, ry: 7.8, rz: 7.5, p: 0 },
        { x: 10.6, cy: 2.8, ry: 5.6, rz: 5.4, p: 0.4 },
        { x: 15.6, cy: 2.1, ry: 3.8, rz: 3.3, p: 2.0 },
        { x: 21.6, cy: 0.8, ry: 2.3, rz: 1.9, p: 2.0 },
        { x: 26.8, cy: -1.8, ry: 0.85, rz: 0.6, p: 2.0 },
        { x: 28.0, cy: -3.0, ry: 0.01, rz: 0.01, p: 2.0 }
      ], 12),
      jaw: makeLoft([
        { x: -1.0, cy: 0.0, ry: 0.01, rz: 0.01, p: 2.0 },
        { x: 0.2, cy: 0.0, ry: 2.3, rz: 4.1, p: 2.0 },
        { x: 7.2, cy: -0.3, ry: 1.7, rz: 2.5, p: 2.0 },
        { x: 13.6, cy: -0.8, ry: 0.85, rz: 0.95, p: 2.0 },
        { x: 15.6, cy: -1.3, ry: 0.01, rz: 0.01, p: 2.0 }
      ], 8),
      wingInner: makeWingPanel(26.5, 22.0, 18.0, 1.0),
      wingOuter: makeWingPanel(33.5, 18.5, 12.5, 0.88),
      legTarsus: makeLoft([
        { x: 0, cy: 0, ry: 0.01, rz: 0.01, p: 0 },
        { x: 0, cy: -2, ry: 2.2, rz: 2.1, p: 0 },
        { x: -1.5, cy: -9, ry: 1.6, rz: 1.6, p: 2.0 },
        { x: 1.5, cy: -15, ry: 1.2, rz: 1.2, p: 2.0 },
        { x: 1.5, cy: -16, ry: 0.01, rz: 0.01, p: 2.0 }
      ], 8),
      claw: makeLoft([
        { x: 0, cy: 0, ry: 1.0, rz: 1.0, p: 2.0 },
        { x: 5.5, cy: -0.5, ry: 0.8, rz: 0.8, p: 2.0 },
        { x: 9.5, cy: -3.2, ry: 0.35, rz: 0.35, p: 2.0 },
        { x: 10.6, cy: -5.4, ry: 0.01, rz: 0.01, p: 2.0 }
      ], 6),
      eye: makeSphere(2.45, 7, 10, 3.0),
      feather: makeFeatherUnit()
    };

    const rigVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, rigVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    const rigIbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rigIbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    const quadVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const ribbonVbo = gl.createBuffer();
    const ribbonScratch = new Float32Array(260 * 5);

    const rigLocs = {
      aPos: gl.getAttribLocation(rigProg, 'aPos'),
      aNorm: gl.getAttribLocation(rigProg, 'aNorm'),
      aUv: gl.getAttribLocation(rigProg, 'aUv'),
      aPart: gl.getAttribLocation(rigProg, 'aPart'),
      uProj: gl.getUniformLocation(rigProg, 'uProj'),
      uModel: gl.getUniformLocation(rigProg, 'uModel'),
      uShape: gl.getUniformLocation(rigProg, 'uShape'),
      uFlutter: gl.getUniformLocation(rigProg, 'uFlutter'),
      uDetailTex: gl.getUniformLocation(rigProg, 'uDetailTex'),
      uColorA: gl.getUniformLocation(rigProg, 'uColorA'),
      uColorB: gl.getUniformLocation(rigProg, 'uColorB'),
      uAccent: gl.getUniformLocation(rigProg, 'uAccent'),
      uLightPos: gl.getUniformLocation(rigProg, 'uLightPos'),
      uCamPos: gl.getUniformLocation(rigProg, 'uCamPos'),
      uBlink: gl.getUniformLocation(rigProg, 'uBlink'),
      uAlpha: gl.getUniformLocation(rigProg, 'uAlpha'),
      uBoost: gl.getUniformLocation(rigProg, 'uBoost'),
      uDepthDim: gl.getUniformLocation(rigProg, 'uDepthDim')
    };

    const fxLocs = {
      aQuad: gl.getAttribLocation(fxProg, 'aQuad'),
      uProj: gl.getUniformLocation(fxProg, 'uProj'),
      uModel: gl.getUniformLocation(fxProg, 'uModel'),
      uScale: gl.getUniformLocation(fxProg, 'uScale'),
      uMode: gl.getUniformLocation(fxProg, 'uMode'),
      uAccent: gl.getUniformLocation(fxProg, 'uAccent'),
      uAltAccent: gl.getUniformLocation(fxProg, 'uAltAccent'),
      uAlpha: gl.getUniformLocation(fxProg, 'uAlpha')
    };

    const ribLocs = {
      aPos: gl.getAttribLocation(ribbonProg, 'aPos'),
      aMeta: gl.getAttribLocation(ribbonProg, 'aMeta'),
      uProj: gl.getUniformLocation(ribbonProg, 'uProj'),
      uColor: gl.getUniformLocation(ribbonProg, 'uColor'),
      uAlpha: gl.getUniformLocation(ribbonProg, 'uAlpha')
    };

    // Synthesize tileable 256x256 Feather Barbule & Titanium Lustre GPU LUT texture synchronously
    const lutSize = 256;
    const lutPixels = new Uint8Array(lutSize * lutSize * 4);
    for (let y = 0; y < lutSize; y++) {
      const v = y / lutSize;
      const quill = Math.exp(-Math.pow((v - 0.5) * 14, 2));
      for (let x = 0; x < lutSize; x++) {
        const u = x / lutSize;
        const barb = 0.5 + 0.5 * Math.sin((Math.abs(v - 0.5) * 4.2 - u * 11.0) * Math.PI * 5.0);
        const micro = 0.5 + 0.5 * Math.sin((u * 40.0 + v * 18.0) * Math.PI);
        const p = (y * lutSize + x) * 4;
        lutPixels[p] = Math.round(barb * 255);
        lutPixels[p + 1] = Math.round(micro * 255);
        lutPixels[p + 2] = Math.round(quill * 255);
        lutPixels[p + 3] = 255;
      }
    }
    const detailTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, detailTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT || gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lutSize, lutSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, lutPixels);

    if (typeof onBaseReady === 'function') {
      onBaseReady('rig3d');
    }

    const projMat = new Float32Array(16);
    const mRoot = new Float32Array(16);
    const mNeck = new Float32Array(16);
    const mHead = new Float32Array(16);
    const mJaw = new Float32Array(16);
    const mTail = new Float32Array(16);
    const mShoulder = new Float32Array(16);
    const mElbow = new Float32Array(16);
    const mWrist = new Float32Array(16);
    const mLeg = new Float32Array(16);
    const mPart = new Float32Array(16);
    const fxMat = new Float32Array(16);

    function matCopy(dst, src) {
      for (let i = 0; i < 16; i++) dst[i] = src[i];
    }

    function matSetTRS(m, tx, ty, tz, yaw, pitch, roll, scale) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      m[0] = (cy * cp) * scale; m[1] = sp * scale; m[2] = (-sy * cp) * scale; m[3] = 0;
      m[4] = (-cy * sp * cr + sy * sr) * scale; m[5] = (cp * cr) * scale; m[6] = (sy * sp * cr + cy * sr) * scale; m[7] = 0;
      m[8] = (cy * sp * sr + sy * cr) * scale; m[9] = (-cp * sr) * scale; m[10] = (-sy * sp * sr + cy * cr) * scale; m[11] = 0;
      m[12] = tx; m[13] = ty; m[14] = tz; m[15] = 1;
    }

    function matTranslate(m, tx, ty, tz) {
      m[12] += m[0] * tx + m[4] * ty + m[8] * tz;
      m[13] += m[1] * tx + m[5] * ty + m[9] * tz;
      m[14] += m[2] * tx + m[6] * ty + m[10] * tz;
    }

    function matScaleZ(m, sz) {
      m[8] *= sz; m[9] *= sz; m[10] *= sz;
    }

    function matScaleXYZ(m, sx, sy, sz) {
      m[0] *= sx; m[1] *= sx; m[2] *= sx;
      m[4] *= sy; m[5] *= sy; m[6] *= sy;
      m[8] *= sz; m[9] *= sz; m[10] *= sz;
    }

    function matRotX(m, a) {
      if (!a) return;
      const c = Math.cos(a), s = Math.sin(a);
      const m4 = m[4], m5 = m[5], m6 = m[6], m8 = m[8], m9 = m[9], m10 = m[10];
      m[4] = m4 * c + m8 * s; m[5] = m5 * c + m9 * s; m[6] = m6 * c + m10 * s;
      m[8] = m8 * c - m4 * s; m[9] = m9 * c - m5 * s; m[10] = m10 * c - m6 * s;
    }

    function matRotY(m, a) {
      if (!a) return;
      const c = Math.cos(a), s = Math.sin(a);
      const m0 = m[0], m1 = m[1], m2 = m[2], m8 = m[8], m9 = m[9], m10 = m[10];
      m[0] = m0 * c - m8 * s; m[1] = m1 * c - m9 * s; m[2] = m2 * c - m10 * s;
      m[8] = m0 * s + m8 * c; m[9] = m1 * s + m9 * c; m[10] = m2 * s + m10 * c;
    }

    function matRotZ(m, a) {
      if (!a) return;
      const c = Math.cos(a), s = Math.sin(a);
      const m0 = m[0], m1 = m[1], m2 = m[2], m4 = m[4], m5 = m[5], m6 = m[6];
      m[0] = m0 * c + m4 * s; m[1] = m1 * c + m5 * s; m[2] = m2 * c + m6 * s;
      m[4] = m4 * c - m0 * s; m[5] = m5 * c - m1 * s; m[6] = m6 * c - m2 * s;
    }

    function setPerspective(fovRad, aspect, near, far, camZ) {
      const f = 1.0 / Math.tan(fovRad * 0.5);
      const nf = 1.0 / (near - far);
      projMat[0] = f / aspect; projMat[1] = 0; projMat[2] = 0; projMat[3] = 0;
      projMat[4] = 0; projMat[5] = f; projMat[6] = 0; projMat[7] = 0;
      projMat[8] = 0; projMat[9] = 0; projMat[10] = (far + near) * nf; projMat[11] = -1;
      projMat[12] = 0; projMat[13] = 0; projMat[14] = -camZ * (far + near) * nf + 2 * far * near * nf; projMat[15] = camZ;
    }

    function rgbStrToVec(str) {
      const parts = String(str || '0, 212, 255').split(',');
      return [
        (parseFloat(parts[0]) || 0) / 255,
        (parseFloat(parts[1]) || 212) / 255,
        (parseFloat(parts[2]) || 255) / 255
      ];
    }

    function drawMesh(slice, mat, cA, cB, sx, sy, sz, arch, flutter) {
      gl.uniformMatrix4fv(rigLocs.uModel, false, mat);
      gl.uniform3f(rigLocs.uColorA, cA[0], cA[1], cA[2]);
      gl.uniform3f(rigLocs.uColorB, cB[0], cB[1], cB[2]);
      gl.uniform4f(rigLocs.uShape, sx, sy, sz, arch);
      gl.uniform1f(rigLocs.uFlutter, flutter);
      gl.drawElements(gl.TRIANGLES, slice.count, gl.UNSIGNED_SHORT, slice.offset * 2);
    }

    function drawQuadFx(mode, x, y, z, sx, sy, rot2d, ry3d, rx3d, accentRgb, altRgb, alpha) {
      matSetTRS(fxMat, x, y, z, ry3d, rot2d, rx3d, 1.0);
      gl.uniformMatrix4fv(fxLocs.uModel, false, fxMat);
      gl.uniform2f(fxLocs.uScale, sx, sy);
      gl.uniform1f(fxLocs.uMode, mode);
      gl.uniform3f(fxLocs.uAccent, accentRgb[0], accentRgb[1], accentRgb[2]);
      gl.uniform3f(fxLocs.uAltAccent, altRgb[0], altRgb[1], altRgb[2]);
      gl.uniform1f(fxLocs.uAlpha, alpha);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function draw3DRibbon(pts, width, colorRgb, alpha) {
      const n = Math.min(pts.length, 128);
      if (n < 2) return;
      let ptr = 0;
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(n - 1, i + 1)];
        const tx = next.wx - prev.wx;
        const ty = next.wy - prev.wy;
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        const tFrac = i / (n - 1);
        const w = width * (0.18 + tFrac * 0.82);
        ribbonScratch[ptr++] = p.wx + nx * w;
        ribbonScratch[ptr++] = p.wy + ny * w;
        ribbonScratch[ptr++] = p.wz;
        ribbonScratch[ptr++] = -1.0;
        ribbonScratch[ptr++] = tFrac;

        ribbonScratch[ptr++] = p.wx - nx * w;
        ribbonScratch[ptr++] = p.wy - ny * w;
        ribbonScratch[ptr++] = p.wz;
        ribbonScratch[ptr++] = 1.0;
        ribbonScratch[ptr++] = tFrac;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, ribbonVbo);
      gl.bufferData(gl.ARRAY_BUFFER, ribbonScratch.subarray(0, ptr), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(ribLocs.aPos);
      gl.vertexAttribPointer(ribLocs.aPos, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(ribLocs.aMeta);
      gl.vertexAttribPointer(ribLocs.aMeta, 2, gl.FLOAT, false, 20, 12);
      gl.uniform3f(ribLocs.uColor, colorRgb[0], colorRgb[1], colorRgb[2]);
      gl.uniform1f(ribLocs.uAlpha, alpha);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, n * 2);
    }

    const obsDark = [0.024, 0.036, 0.085];
    const silverBlade = [0.78, 0.88, 1.0];
    const sapphBlade = [0.04, 0.52, 1.0];
    const violetBlade = [0.55, 0.25, 0.96];
    const steelBlue = [0.22, 0.44, 0.82];

    return {
      isReady() {
        return true;
      },
      clear() {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | (gl.DEPTH_BUFFER_BIT || 256));
      },
      render(state) {
        const viewW = state.viewW;
        const viewH = state.viewH;
        const camZ = (viewH * 0.5) / Math.tan(0.29);
        const aspect = viewW / Math.max(1, viewH);
        setPerspective(0.58, aspect, 40, camZ * 5.0, camZ);

        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | (gl.DEPTH_BUFFER_BIT || 256));
        gl.disable(gl.CULL_FACE);

        const accentVec = rgbStrToVec(state.hoverAccentRgb);
        const violetVec = [0.49, 0.23, 0.93];
        const lightWx = state.pointer.smoothX - viewW * 0.5;
        const lightWy = viewH * 0.5 - state.pointer.smoothY;
        const mobileFit = viewW < 640 ? 0.68 : viewW < 1024 ? 0.86 : 1.0;

        // Pass 0: Volumetric Additive Backlight Halos (depth-less behind solid 3D birds)
        gl.disable(gl.DEPTH_TEST);
        if (typeof gl.depthMask === 'function') gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(fxProg);
        gl.uniformMatrix4fv(fxLocs.uProj, false, projMat);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
        gl.enableVertexAttribArray(fxLocs.aQuad);
        gl.vertexAttribPointer(fxLocs.aQuad, 2, gl.FLOAT, false, 0, 0);

        for (let i = state.birds.length - 1; i >= 0; i--) {
          const b = state.birds[i];
          const wx = b.x - viewW * 0.5;
          const wy = viewH * 0.5 - b.y;
          const boost = b.isLead && state.nowMs < state.swoopBoostUntil ? 1.0 : 0.0;
          const auraR = (boost ? 124 : 90) * b.scale * mobileFit;
          const roleAccent = b.roleAccent || accentVec;
          drawQuadFx(0, wx, wy, b.z - 12, auraR, auraR, 0, 0, 0, roleAccent, violetVec, 0.34 * b.alpha);
        }

        // Pass 1: Z-Buffered Solid 3D Multi-Bone Skeletal Bird Rigs
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        if (typeof gl.depthFunc === 'function') gl.depthFunc(gl.LEQUAL || 515);
        if (typeof gl.depthMask === 'function') gl.depthMask(true);

        gl.useProgram(rigProg);
        gl.uniformMatrix4fv(rigLocs.uProj, false, projMat);
        gl.uniform3f(rigLocs.uLightPos, lightWx, lightWy, 310.0);
        gl.uniform3f(rigLocs.uCamPos, 0.0, 0.0, camZ);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, detailTex);
        gl.uniform1i(rigLocs.uDetailTex, 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, rigVbo);
        gl.enableVertexAttribArray(rigLocs.aPos);
        gl.vertexAttribPointer(rigLocs.aPos, 3, gl.FLOAT, false, 40, 0);
        gl.enableVertexAttribArray(rigLocs.aNorm);
        gl.vertexAttribPointer(rigLocs.aNorm, 3, gl.FLOAT, false, 40, 12);
        gl.enableVertexAttribArray(rigLocs.aUv);
        gl.vertexAttribPointer(rigLocs.aUv, 2, gl.FLOAT, false, 40, 24);
        gl.enableVertexAttribArray(rigLocs.aPart);
        gl.vertexAttribPointer(rigLocs.aPart, 2, gl.FLOAT, false, 40, 32);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, rigIbo);

        for (let i = state.birds.length - 1; i >= 0; i--) {
          const b = state.birds[i];
          const roleAccent = b.roleAccent || accentVec;
          const boost = (b.isLead && state.nowMs < state.swoopBoostUntil) || state.nowMs < (state.helixUntil || 0) ? 1.0 : 0.0;
          const wx = b.x - viewW * 0.5;
          const wy = viewH * 0.5 - b.y;
          const wz = b.z || 0;
          const rollTotal = b.bankRoll + b.spinRoll;
          const perch = b.perchBlend || 0;
          const fold = b.wingFold || 0;
          const flare = b.flareBrake || 0;
          const legExt = b.legExtend || 0;
          const flapSin = Math.sin(b.flapPhase);
          const flapCos = Math.cos(b.flapPhase);
          const flutterBase = state.nowMs * 0.012 + i * 1.7;
          const ruffle = Math.sin(state.nowMs * 0.048 + i) * (b.ruffleAmp || 0);
          const scale = b.scale * mobileFit * (1.0 + boost * 0.06);

          gl.uniform3f(rigLocs.uAccent, roleAccent[0], roleAccent[1], roleAccent[2]);
          gl.uniform1f(rigLocs.uBlink, b.blinkClock > 0 && b.blinkClock < 0.13 ? 1.0 : 0.0);
          gl.uniform1f(rigLocs.uAlpha, b.alpha);
          gl.uniform1f(rigLocs.uBoost, boost);
          const depthDim = wz < 0 ? Math.max(0.56, 1.0 + wz / 380.0) : 1.0;
          gl.uniform1f(rigLocs.uDepthDim, depthDim);

          // 1. Root & Torso
          matSetTRS(mRoot, wx, wy, wz, b.yaw, b.pitch + flare * 0.35 + perch * 0.38, rollTotal, scale);
          drawMesh(meshes.torso, mRoot, obsDark, steelBlue, 1, 1, 1, 0, flutterBase);

          // 2. Cervical Neck & 6 Shaggy Throat Hackle Plumes
          matCopy(mNeck, mRoot);
          matTranslate(mNeck, 14.0, 6.2, 0);
          matRotY(mNeck, b.headYaw * 0.45);
          matRotZ(mNeck, b.headPitch * 0.42 - perch * 0.18);
          matRotX(mNeck, (b.headRoll || 0) * 0.35);
          drawMesh(meshes.neck, mNeck, obsDark, steelBlue, 1, 1, 1, 0, flutterBase);

          for (let h = 0; h < 6; h++) {
            matCopy(mPart, mNeck);
            const hs = h % 2 === 0 ? 1 : -1;
            const ringOff = (h - 2.5) * 0.28;
            matTranslate(mPart, 1.5 - (h >> 1) * 1.6, -2.5, hs * 3.8);
            matRotY(mPart, Math.PI + ringOff * (0.4 + (b.beakOpen || 0) * 1.4));
            matRotZ(mPart, -0.52 - (h % 3) * 0.12 + ruffle * 0.25);
            drawMesh(meshes.feather, mPart, obsDark, roleAccent, 15.5, 4.4, 0.9, -1.8, flutterBase + h);
          }

          // 3. Independent Head Gimbal + Crown Spikes + Lower Jaw + 3D Twin Glowing Eyes
          matCopy(mHead, mNeck);
          matTranslate(mHead, 8.2, 7.6, 0);
          matRotY(mHead, b.headYaw * 0.65);
          matRotZ(mHead, b.headPitch * 0.68 - perch * 0.16);
          matRotX(mHead, (b.headRoll || 0) * 0.72);
          drawMesh(meshes.head, mHead, obsDark, steelBlue, 1, 1, 1, 0, flutterBase);

          matCopy(mJaw, mHead);
          matTranslate(mJaw, 9.6, 0.1, 0);
          matRotZ(mJaw, -(b.beakOpen || 0));
          drawMesh(meshes.jaw, mJaw, obsDark, silverBlade, 1, 1, 1, 0, flutterBase);

          for (let cs = 0; cs < 4; cs++) {
            matCopy(mPart, mHead);
            matTranslate(mPart, 2.5 - cs * 2.2, 6.2 - cs * 0.5, (cs % 2 === 0 ? 1.2 : -1.2));
            matRotY(mPart, Math.PI + (cs - 1.5) * 0.08);
            matRotZ(mPart, -0.34 - cs * 0.14);
            const crownCol = cs === 0 ? roleAccent : cs === 1 ? violetBlade : steelBlue;
            drawMesh(meshes.feather, mPart, obsDark, crownCol, 19.0 - cs * 1.8, 4.6, 1.1, 2.2, flutterBase);
          }

          b._eyes3D = [];
          const eyeVisCutoff = Math.abs(Math.cos(b.yaw)) < 0.56 ? -1 : (Math.cos(b.yaw) >= 0 ? 1 : -1);
          for (let es = -1; es <= 1; es += 2) {
            matCopy(mPart, mHead);
            matTranslate(mPart, 6.6, 4.2, es * 5.85);
            matScaleZ(mPart, es);
            drawMesh(meshes.eye, mPart, roleAccent, silverBlade, 1, 1, 1, 0, flutterBase);
            if (eyeVisCutoff === -1 || es === eyeVisCutoff) {
              b._eyes3D.push({
                wx: mPart[12] + mPart[0] * 1.4 + mPart[8] * 2.1,
                wy: mPart[13] + mPart[1] * 1.4 + mPart[9] * 2.1,
                wz: mPart[14] + mPart[2] * 1.4 + mPart[10] * 2.1
              });
            }
          }

          // 4. Articulated 9-Rectrix Diamond Tail Fan Rig
          const tailSpread = Math.min(1.15, 0.24 + flare * 0.52 + perch * 0.36 + (b.tailSpread || 0));
          matCopy(mTail, mRoot);
          matTranslate(mTail, -22.0, -1.0, 0);
          matRotZ(mTail, -(flare * 0.42 + perch * 0.28 + flapSin * 0.08) + ruffle * 0.2);
          matRotX(mTail, -rollTotal * 0.22);
          for (let ti = -4; ti <= 4; ti++) {
            const frac = ti / 4;
            const tailLen = 44.0 - Math.abs(frac) * 14.0;
            matCopy(mPart, mTail);
            matRotY(mPart, Math.PI + frac * tailSpread);
            matRotZ(mPart, 0.06 - Math.abs(frac) * 0.08);
            const tCol = Math.abs(ti) <= 1 ? violetBlade : steelBlue;
            drawMesh(meshes.feather, mPart, obsDark, tCol, tailLen, 8.8, 1.1, 1.8, flutterBase + ti);
          }

          // 5. Left & Right 3-Bone Articulated Wings (Humerus -> Forearm -> Wrist -> 6 Primaries + 5 Secondaries + Alula)
          const tipResults = { left: null, right: null };
          for (let side = -1; side <= 1; side += 2) {
            const asym = side * (b.bankRoll || 0) * 0.16;
            const breathLift = perch > 0.5 ? Math.sin(state.nowMs * 0.004 + i) * 0.05 : 0;
            const strokeLift = flapSin * (0.58 - fold * 0.36) + flare * 0.46 + breathLift + asym;
            const innerSweep = 0.18 + fold * 0.62 - flare * 0.28 + flapCos * 0.12;
            const innerTwist = flapCos * 0.24 + flare * 0.52 + perch * 0.22;

            matCopy(mShoulder, mRoot);
            matTranslate(mShoulder, 5.0, 3.0, side * 9.5);
            matScaleZ(mShoulder, side);
            matRotX(mShoulder, -(strokeLift * 0.72 - perch * 0.92 + ruffle * 0.25));
            matRotY(mShoulder, -innerSweep);
            matRotZ(mShoulder, innerTwist);
            drawMesh(meshes.wingInner, mShoulder, obsDark, steelBlue, 1, 1, 1, 0, flutterBase);

            for (let sc = 0; sc < 3; sc++) {
              matCopy(mPart, mShoulder);
              matTranslate(mPart, -5.0, -0.4, 7.0 + sc * 7.2);
              matRotY(mPart, Math.PI - 0.12 - fold * 0.15);
              matRotZ(mPart, -0.05);
              drawMesh(meshes.feather, mPart, obsDark, steelBlue, 32.0, 9.6, 1.0, -2.6, flutterBase + sc);
            }

            // Bone 2: Elbow / Forearm
            const elbowLift = (flapSin * 0.44 - Math.max(0, flapSin) * 0.18) * (1.0 - fold * 0.65) + perch * 0.58;
            const elbowFold = 0.08 + fold * 0.88 - flare * 0.14 + Math.max(0, flapSin) * 0.18;
            matCopy(mElbow, mShoulder);
            matTranslate(mElbow, 1.5, 0, 25.0);
            matRotX(mElbow, -elbowLift);
            matRotY(mElbow, -elbowFold);
            matRotZ(mElbow, flapCos * 0.14 + flare * 0.18);
            drawMesh(meshes.wingOuter, mElbow, obsDark, steelBlue, 1, 1, 1, 0, flutterBase);

            for (let sf = 0; sf < 5; sf++) {
              matCopy(mPart, mElbow);
              matTranslate(mPart, -4.5, 0.1, 4.5 + sf * 6.4);
              matRotY(mPart, Math.PI * 0.94 - sf * 0.03 - fold * 0.14);
              matRotZ(mPart, -0.04);
              drawMesh(meshes.feather, mPart, obsDark, sapphBlade, 36.0 - sf * 1.4, 9.2, 1.0, -2.8, flutterBase + sf);
            }

            // Bone 3: Wrist / Carpus + Alula + 6 Slotted Logo-Gradient Primaries
            const wristLift = flapSin * 0.36 * (1.0 - fold * 0.5) - perch * 0.42;
            const wristFold = 0.05 + fold * 0.42 - flare * 0.15;
            matCopy(mWrist, mElbow);
            matTranslate(mWrist, 3.2, 0.2, 32.0);
            matRotX(mWrist, -wristLift);
            matRotY(mWrist, -wristFold);
            matRotZ(mWrist, flapCos * 0.22 + ruffle * 0.15);

            // Alula Stall-Control Thumb Winglet
            matCopy(mPart, mWrist);
            matTranslate(mPart, 4.0, 1.6, 2.0);
            matRotY(mPart, -0.34 * Math.PI - flare * 0.22);
            matRotZ(mPart, 0.22 + flare * 0.25);
            drawMesh(meshes.feather, mPart, obsDark, silverBlade, 21.0, 6.2, 1.1, 2.5, flutterBase);

            const primaryCols = [silverBlade, roleAccent, violetBlade, sapphBlade, steelBlue, steelBlue];
            for (let pf = 0; pf < 6; pf++) {
              const frac = pf / 5;
              const spread = (-0.49 - frac * (0.37 - fold * 0.18)) * Math.PI;
              const slotLift = -0.14 + pf * 0.055 + flapSin * 0.06;
              const pLen = 68.0 - pf * 5.6;
              matCopy(mPart, mWrist);
              matTranslate(mPart, 1.5 - pf * 1.1, 0.2, 1.0 + pf * 0.5);
              matRotY(mPart, spread);
              matRotZ(mPart, slotLift);
              drawMesh(meshes.feather, mPart, obsDark, primaryCols[pf], pLen, 8.6 - pf * 0.45, 1.15, (flapSin > 0 ? -3.2 : 4.6) + pf * 0.5, flutterBase + pf);

              if (pf === 0) {
                const tipPoint = {
                  wx: mPart[12] + mPart[0] * (pLen * 0.96),
                  wy: mPart[13] + mPart[1] * (pLen * 0.96),
                  wz: mPart[14] + mPart[2] * (pLen * 0.96)
                };
                if (side < 0) tipResults.left = tipPoint;
                else tipResults.right = tipPoint;
              }
            }
          }

          if (tipResults.left && tipResults.right) {
            b._tips3D = tipResults;
          }

          // 6. Articulated Legs & Splayed 4-Claw Obsidian Talons (extend smoothly on brake/perch!)
          if (legExt > 0.04) {
            const grip = b.talonGrip || 0;
            for (let ls = -1; ls <= 1; ls += 2) {
              matCopy(mLeg, mRoot);
              matTranslate(mLeg, -5.0, -7.5, ls * 5.2);
              matScaleXYZ(mLeg, legExt, legExt, legExt);
              matRotZ(mLeg, (1.0 - legExt) * -0.95 + flare * 0.45);
              drawMesh(meshes.legTarsus, mLeg, obsDark, steelBlue, 1, 1, 1, 0, flutterBase);

              matTranslate(mLeg, 1.5, -15.2, 0);
              for (let tc = -1; tc <= 1; tc++) {
                matCopy(mPart, mLeg);
                matRotY(mPart, tc * (0.42 - grip * 0.14));
                matRotZ(mPart, -0.18 - grip * 0.48);
                drawMesh(meshes.claw, mPart, obsDark, silverBlade, 1, 1, 1, 0, flutterBase);
              }
              matCopy(mPart, mLeg);
              matRotY(mPart, Math.PI);
              matRotZ(mPart, -0.25 - grip * 0.52);
              drawMesh(meshes.claw, mPart, obsDark, silverBlade, 1, 1, 1, 0, flutterBase);
            }
          }
        }

        // Pass 2: Additive 3D Wingtip Helices, Sonic Rings, 3D Shards & Air Motes (depth-tested non-occluding glow!)
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        if (typeof gl.depthMask === 'function') gl.depthMask(false);

        gl.useProgram(ribbonProg);
        gl.uniformMatrix4fv(ribLocs.uProj, false, projMat);
        for (let i = state.birds.length - 1; i >= 0; i--) {
          const b = state.birds[i];
          const rCol = b.roleAccent || accentVec;
          draw3DRibbon(b.leftTrail3D, 3.0 * b.scale, rCol, 0.44 * b.alpha);
          draw3DRibbon(b.rightTrail3D, 2.8 * b.scale, violetVec, 0.36 * b.alpha);
        }

        gl.useProgram(fxProg);
        gl.uniformMatrix4fv(fxLocs.uProj, false, projMat);
        gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
        gl.enableVertexAttribArray(fxLocs.aQuad);
        gl.vertexAttribPointer(fxLocs.aQuad, 2, gl.FLOAT, false, 0, 0);

        for (let i = 0; i < state.sonicRings.length; i++) {
          const rg = state.sonicRings[i];
          drawQuadFx(1, rg.x - viewW * 0.5, viewH * 0.5 - rg.y, rg.z || 40, rg.r, rg.r, 0, 0, 0, rgbStrToVec(rg.rgb), violetVec, rg.life * 0.88);
        }

        for (let i = 0; i < state.featherShards.length; i++) {
          const s = state.featherShards[i];
          const tone = s.tone === state.palette[0] ? silverBlade : s.tone === state.palette[1] ? [0.0, 0.83, 1.0] : violetVec;
          drawQuadFx(2, s.x - viewW * 0.5, viewH * 0.5 - s.y, s.z || 25, s.len * 1.15, s.wid * 1.6, -s.rot, s.tiltPhase * 0.65, s.tiltPhase, tone, violetVec, s.life * 0.95);
        }

        for (let i = 0; i < state.airMotes.length; i++) {
          const m = state.airMotes[i];
          drawQuadFx(3, m.x - viewW * 0.5, viewH * 0.5 - m.y, m.z || 10, m.r * 3.8, m.r * 3.8, 0, 0, 0, rgbStrToVec(m.rgb), violetVec, m.life * 0.82);
        }

        // Emissive 3D Biometric Eye Corona Bloom Flares
        for (let i = state.birds.length - 1; i >= 0; i--) {
          const b = state.birds[i];
          const isBlinking = b.blinkClock > 0 && b.blinkClock < 0.13;
          if (!isBlinking && b._eyes3D && b._eyes3D.length) {
            const roleAccent = b.roleAccent || accentVec;
            const eyeR = 11.5 * b.scale * mobileFit;
            for (let ei = 0; ei < b._eyes3D.length; ei++) {
              const ep = b._eyes3D[ei];
              drawQuadFx(3, ep.wx, ep.wy, ep.wz + 2, eyeR, eyeR, 0, 0, 0, roleAccent, silverBlade, 0.72 * b.alpha);
            }
          }
        }

        if (typeof gl.depthMask === 'function') gl.depthMask(true);
      }
    };
  }

  /**
   * Hardware WebGL / OpenGL 3D RAVN Companion (with Canvas 2D graceful fallback).
   */
  function initRavnBirdCompanion() {
    if (typeof document.querySelector !== 'function' || typeof document.createElement !== 'function') return;
    const stage = document.querySelector('.ravn-bird-stage');
    if (!stage) return;

    let backStage = typeof document.getElementById === 'function' ? document.getElementById('ravnBirdStageBack') : null;
    if (!backStage) {
      backStage = document.createElement('div');
      backStage.id = 'ravnBirdStageBack';
      backStage.className = 'ravn-bird-stage-back';
      backStage.setAttribute('aria-hidden', 'true');
      if (stage.parentNode && typeof stage.parentNode.insertBefore === 'function') {
        stage.parentNode.insertBefore(backStage, stage);
      } else if (document.body && typeof document.body.appendChild === 'function') {
        document.body.appendChild(backStage);
      }
    }

    let backCanvas = typeof document.getElementById === 'function' ? document.getElementById('ravnBirdCanvasBack') : null;
    if (!backCanvas) {
      backCanvas = document.createElement('canvas');
      backCanvas.id = 'ravnBirdCanvasBack';
      backCanvas.className = 'ravn-bird-canvas';
      backCanvas.setAttribute('aria-hidden', 'true');
      backStage.appendChild(backCanvas);
    }

    let canvas = typeof document.getElementById === 'function' ? document.getElementById('ravnBirdCanvas') : null;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'ravnBirdCanvas';
      canvas.className = 'ravn-bird-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      stage.appendChild(canvas);
    }

    const palette = [
      { head: '#dce7fa', mid: '#849bc4', tip: '#223358' },
      { head: '#00d4ff', mid: '#0a84ff', tip: '#183676' },
      { head: '#5b4bff', mid: '#7c3aed', tip: '#241856' }
    ];

    let viewW = window.innerWidth || 1440;
    let viewH = window.innerHeight || 900;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    function syncSize() {
      viewW = Math.max(320, window.innerWidth || 1440);
      viewH = Math.max(320, window.innerHeight || 900);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      backCanvas.width = canvas.width;
      backCanvas.height = canvas.height;
    }
    syncSize();
    window.addEventListener('resize', syncSize, { passive: true });

    const spriteSpecs = {
      upstroke: { src: '/assets/bird-3d/raven-upstroke.png?v=20261215-32', eye: [0.6766, 0.4667] },
      glide: { src: '/assets/bird-3d/raven-glide.png?v=20261215-32', eye: [0.6773, 0.4674] },
      downstroke: { src: '/assets/bird-3d/raven-downstroke.png?v=20261215-32', eye: [0.6769, 0.4675] },
      swoop: { src: '/assets/bird-3d/raven-swoop.png?v=20261215-32', eye: [0.6769, 0.4670] },
      bank: { src: '/assets/bird-3d/raven-bank.png?v=20261215-32', eye: [0.6768, 0.4672] },
      perch: { src: '/assets/bird-3d/raven-perch.png?v=20261215-32', eye: [0.6013, 0.3353] }
    };

    let reducedDrawReady = false;
    const glRenderer = createRavnWebGLRenderer(canvas, spriteSpecs, (key) => {
      if (prefersReduced && reducedDrawReady && (key === 'glide' || key === 'rig3d') && typeof drawFrame === 'function') {
        drawFrame(0);
      }
    });
    const glBackRenderer = glRenderer ? createRavnWebGLRenderer(backCanvas, spriteSpecs) : null;
    const ctxFront = glRenderer ? null : (typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null);
    const ctxBack = glRenderer ? null : (typeof backCanvas.getContext === 'function' ? backCanvas.getContext('2d') : null);
    let ctx = ctxFront;
    if (!glRenderer && !ctxFront) return;

    window.ravnRenderBackend = glRenderer ? 'webgl' : 'canvas2d';

    // Fallback Canvas 2D offscreen caches (only populated if WebGL is unavailable)
    function makeOffscreenCanvas(w, h) {
      if (glRenderer || typeof document.createElement !== 'function') return null;
      const oc = document.createElement('canvas');
      if (!oc || typeof oc.getContext !== 'function') return null;
      oc.width = w;
      oc.height = h;
      const octx = oc.getContext('2d');
      if (!octx || typeof octx.createRadialGradient !== 'function') return null;
      return { canvas: oc, ctx: octx };
    }

    const auraCache = {};
    ['0, 212, 255', '10, 132, 255', '48, 209, 88', '139, 92, 246'].forEach((rgb) => {
      const box = makeOffscreenCanvas(220, 220);
      if (!box) return;
      const g = box.ctx.createRadialGradient(110, 110, 10, 110, 110, 108);
      g.addColorStop(0, 'rgba(' + rgb + ', 0.28)');
      g.addColorStop(0.45, 'rgba(10, 132, 255, 0.15)');
      g.addColorStop(0.78, 'rgba(124, 58, 237, 0.08)');
      g.addColorStop(1, 'rgba(0, 212, 255, 0)');
      box.ctx.fillStyle = g;
      box.ctx.beginPath();
      box.ctx.arc(110, 110, 108, 0, Math.PI * 2);
      box.ctx.fill();
      auraCache[rgb] = box.canvas;
    });

    const eyeCache = {};
    ['0, 212, 255', '10, 132, 255', '48, 209, 88', '139, 92, 246'].forEach((rgb) => {
      const box = makeOffscreenCanvas(48, 48);
      if (!box) return;
      const g = box.ctx.createRadialGradient(24, 24, 1, 24, 24, 22);
      g.addColorStop(0, 'rgba(' + rgb + ', 0.96)');
      g.addColorStop(0.45, 'rgba(10, 132, 255, 0.28)');
      g.addColorStop(1, 'rgba(0, 212, 255, 0)');
      box.ctx.fillStyle = g;
      box.ctx.beginPath();
      box.ctx.arc(24, 24, 22, 0, Math.PI * 2);
      box.ctx.fill();
      eyeCache[rgb] = box.canvas;
    });

    const featherSprites = palette.map((tone) => {
      const box = makeOffscreenCanvas(40, 20);
      if (!box || typeof box.ctx.createLinearGradient !== 'function') return null;
      const fg = box.ctx.createLinearGradient(4, 10, 36, 10);
      fg.addColorStop(0, tone.tip);
      fg.addColorStop(0.5, tone.mid);
      fg.addColorStop(1, tone.head);
      box.ctx.beginPath();
      box.ctx.moveTo(4, 10);
      box.ctx.quadraticCurveTo(20, 2, 36, 10);
      box.ctx.quadraticCurveTo(20, 17, 4, 10);
      box.ctx.closePath();
      box.ctx.fillStyle = fg;
      box.ctx.fill();
      return box.canvas;
    });

    function bakeSpriteWithOuterGlow(im) {
      const bw = 465;
      const bh = 360;
      const pad = 24;
      const box = makeOffscreenCanvas(bw + pad * 2, bh + pad * 2);
      if (!box || typeof box.ctx.drawImage !== 'function') return im;
      box.ctx.shadowColor = 'rgba(0, 212, 255, 0.62)';
      box.ctx.shadowBlur = 13;
      box.ctx.drawImage(im, pad, pad, bw, bh);
      box.ctx.shadowBlur = 0;
      return box.canvas;
    }

    function performanceNow() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }

    const pointer = { x: viewW * 0.72, y: 210, smoothX: viewW * 0.72, smoothY: 210, active: false, lastMoveTs: 0, speed: 0 };
    const featherShards = [];
    const sonicRings = [];
    const airMotes = [];
    let scrollEnergy = 0;
    let lastScrollY = window.scrollY || 0;
    let swoopBoostUntil = 0;
    let helixUntil = 0;
    let crossPassUntil = 0;
    let autoShowCount = 0;
    let nextAutoHelixAt = performanceNow() + 10500;
    let helixCenter = { x: viewW * 0.5, y: Math.min(viewH * 0.4, 240) };
    let hoverAccentRgb = '0, 212, 255';
    let crestHoverTarget = null;

    // Load 2D fallback bitmaps only when WebGL is inactive
    const spriteBank = {};
    if (!glRenderer) {
      Object.keys(spriteSpecs).forEach((key) => {
        const spec = spriteSpecs[key];
        const entry = { img: null, bmp: null, loaded: false, eye: spec.eye };
        if (typeof Image === 'function') {
          const im = new Image();
          im.onload = () => {
            entry.bmp = bakeSpriteWithOuterGlow(im);
            entry.loaded = true;
          };
          im.src = spec.src;
          entry.img = im;
        }
        spriteBank[key] = entry;
      });
    }

    function createBirdRig(opts) {
      return {
        idx: opts.idx,
        role: opts.role,
        isLead: opts.isLead,
        roleAccent: opts.roleAccent || null,
        x: opts.x,
        y: opts.y,
        z: opts.z,
        vx: opts.vx,
        vy: opts.vy,
        vz: opts.vz || 0,
        tx: opts.tx,
        ty: opts.ty,
        tz: opts.tz || opts.z,
        scale: opts.scale,
        alpha: opts.alpha,
        flapPhase: opts.flapPhase,
        orbitPhase: opts.orbitPhase,
        yaw: opts.yaw,
        pitch: opts.pitch || 0,
        bankRoll: opts.bankRoll || 0,
        spinRoll: 0,
        rollSpinVel: 0,
        headYaw: 0,
        headPitch: 0,
        headRoll: 0,
        wingFold: 0,
        flareBrake: 0,
        legExtend: 0,
        talonGrip: 0,
        beakOpen: 0,
        tailSpread: 0.24,
        ruffleAmp: 0,
        callUntil: 0,
        turnCarveSign: opts.idx % 2 === 0 ? 1 : -1,
        perchBlend: 0,
        perchUntil: 0,
        blinkClock: 2.2 + opts.idx * 1.4,
        dodgeCooldown: 0,
        leftTrail: [],
        rightTrail: [],
        leftTrail3D: [],
        rightTrail3D: [],
        trail: []
      };
    }

    // 3-Bird Articulated OpenGL Fleet: Sovereign Alpha RAVN + Sentinel Wingman + Scout Umbra
    const birds = [
      createBirdRig({
        idx: 0,
        role: 'alpha',
        isLead: true,
        roleAccent: null,
        x: Math.max(96, viewW * 0.18),
        y: 148,
        z: 36,
        vx: 195,
        vy: 14,
        vz: 24,
        tx: viewW * 0.82,
        ty: 175,
        scale: 1.06,
        alpha: 0.98,
        flapPhase: 0.45,
        orbitPhase: 0.2,
        yaw: -0.12
      }),
      createBirdRig({
        idx: 1,
        role: 'sentinel',
        isLead: false,
        roleAccent: [0.04, 0.52, 1.0],
        x: Math.max(60, viewW * 0.10),
        y: 232,
        z: -95,
        vx: 155,
        vy: 8,
        vz: -18,
        tx: viewW * 0.74,
        ty: 256,
        scale: 0.74,
        alpha: 0.84,
        flapPhase: 2.1,
        orbitPhase: 2.3,
        yaw: 0.1
      }),
      createBirdRig({
        idx: 2,
        role: 'scout',
        isLead: false,
        roleAccent: [0.55, 0.25, 0.96],
        x: Math.min(viewW - 90, viewW * 0.82),
        y: 120,
        z: -145,
        vx: -140,
        vy: 18,
        vz: 22,
        tx: viewW * 0.22,
        ty: 210,
        scale: 0.54,
        alpha: 0.72,
        flapPhase: 3.9,
        orbitPhase: 4.1,
        yaw: Math.PI - 0.16
      })
    ];

    function spawnSonicRing(x, y, rgbStr, maxR, zDepth) {
      if (prefersReduced) return;
      if (sonicRings.length >= 16) sonicRings.shift();
      sonicRings.push({
        x,
        y,
        z: typeof zDepth === 'number' ? zDepth : 35,
        r: 12,
        maxR: maxR || 110,
        rgb: rgbStr || hoverAccentRgb,
        life: 1.0
      });
    }

    function spawnFeatherShard(x, y, vx, vy, count) {
      if (prefersReduced) return;
      for (let i = 0; i < count; i++) {
        if (featherShards.length >= 84) featherShards.shift();
        const angle = (Math.PI * 2 * i) / Math.max(1, count) + (i % 2 ? 0.24 : -0.19);
        const speed = 46 + ((i * 31) % 128);
        featherShards.push({
          x,
          y,
          vx: vx * 0.22 + Math.cos(angle) * speed,
          vy: vy * 0.18 + Math.sin(angle) * speed - 20,
          rot: angle,
          tiltPhase: i * 0.9,
          spin: (i % 2 === 0 ? 1 : -1) * (2.1 + (i % 4) * 0.75),
          len: 10 + (i % 3) * 5,
          wid: 3.2 + (i % 2) * 1.4,
          tone: palette[i % palette.length],
          life: 1.0,
          decay: 0.52 + (i % 3) * 0.14
        });
      }
    }

    function triggerRavnBirdSwoop(targetX, targetY) {
      const lead = birds[0];
      const tx = typeof targetX === 'number' && Number.isFinite(targetX) ? targetX : viewW * 0.5;
      const ty = typeof targetY === 'number' && Number.isFinite(targetY) ? targetY : Math.min(viewH * 0.36, 290);
      const now = performanceNow();
      lead.perchUntil = 0;
      lead.tx = tx;
      lead.ty = ty;
      lead.tz = 135;
      const dx = tx - lead.x;
      const dy = ty - lead.y;
      const dz = lead.tz - lead.z;
      const dist = Math.hypot(dx, dy, dz) || 1;
      lead.vx = (dx / dist) * 470;
      lead.vy = (dy / dist) * 470;
      lead.vz = (dz / dist) * 280;
      lead.callUntil = now + 450;
      swoopBoostUntil = now + 1900;
      helixUntil = 0;
      spawnSonicRing(lead.x, lead.y, hoverAccentRgb, 132, lead.z);
      spawnFeatherShard(lead.x, lead.y, lead.vx, lead.vy, 12);

      birds[1].tx = Math.max(70, Math.min(viewW - 70, tx + (tx > viewW * 0.5 ? -215 : 215)));
      birds[1].ty = Math.max(85, Math.min(viewH - 90, ty + 66));
      birds[1].tz = -40;
      birds[2].tx = Math.max(70, Math.min(viewW - 70, tx + (tx > viewW * 0.5 ? -130 : 130)));
      birds[2].ty = Math.max(76, Math.min(viewH - 90, ty - 72));
      birds[2].tz = -130;
    }

    function triggerRavnBarrelRoll(targetX, targetY) {
      const lead = birds[0];
      triggerRavnBirdSwoop(targetX, targetY);
      lead.rollSpinVel = Math.PI * 3.8;
      birds[1].rollSpinVel = -Math.PI * 3.4;
      birds[2].rollSpinVel = Math.PI * 4.4;
      lead.ruffleAmp = 0.45;
      spawnSonicRing(lead.x, lead.y, '124, 58, 237', 165, lead.z);
      spawnFeatherShard(lead.x, lead.y, lead.vx, lead.vy, 16);
    }

    function triggerRavnPerch(targetX, targetY, durationMs) {
      const lead = birds[0];
      const now = performanceNow();
      helixUntil = 0;
      lead.tx = Math.max(80, Math.min(viewW - 80, typeof targetX === 'number' ? targetX : viewW * 0.5));
      lead.ty = Math.max(86, Math.min(viewH - 86, typeof targetY === 'number' ? targetY : 185));
      lead.tz = 48;
      lead.perchUntil = now + (durationMs || 3200);
      lead.ruffleAmp = 0.65;
    }

    function triggerRavnHelixOrbit(targetX, targetY, durationMs) {
      const now = performanceNow();
      const cx = typeof targetX === 'number' && Number.isFinite(targetX) ? targetX : (pointer.active ? pointer.x : viewW * 0.5);
      const cy = typeof targetY === 'number' && Number.isFinite(targetY) ? targetY : Math.min(viewH * 0.42, 240);
      helixCenter = { x: Math.max(150, Math.min(viewW - 150, cx)), y: Math.max(120, Math.min(viewH - 120, cy)) };
      birds[0].perchUntil = 0;
      crossPassUntil = 0;
      helixUntil = now + (durationMs || 4400);
      nextAutoHelixAt = helixUntil + 14000;
      birds.forEach((b) => {
        b.rollSpinVel = (b.idx % 2 === 0 ? 1 : -1) * Math.PI * 2.2;
      });
      spawnSonicRing(helixCenter.x, helixCenter.y, hoverAccentRgb, 180, 20);
      spawnSonicRing(helixCenter.x, helixCenter.y, '124, 58, 237', 135, 10);
    }

    function triggerRavnCrossPass(targetX, targetY, durationMs) {
      const now = performanceNow();
      const cx = typeof targetX === 'number' && Number.isFinite(targetX) ? targetX : (pointer.active ? pointer.x : viewW * 0.5);
      const cy = typeof targetY === 'number' && Number.isFinite(targetY) ? targetY : Math.min(viewH * 0.36, 225);
      helixCenter = { x: Math.max(150, Math.min(viewW - 150, cx)), y: Math.max(120, Math.min(viewH - 120, cy)) };
      birds[0].perchUntil = 0;
      helixUntil = 0;
      crossPassUntil = now + (durationMs || 3400);
      nextAutoHelixAt = crossPassUntil + 14000;
      // Alpha pitches up into Immelmann roll while Sentinel & Scout execute mirrored high-speed cross-passes
      birds[0].rollSpinVel = Math.PI * 3.1;
      birds[0].callUntil = now + 480;
      birds[1].vx = -420;
      birds[1].vz = 140;
      birds[2].vx = 420;
      birds[2].vz = -140;
      spawnSonicRing(cx, cy, '10, 132, 255', 160, 45);
      spawnSonicRing(cx, cy, hoverAccentRgb, 118, -20);
      spawnFeatherShard(birds[0].x, birds[0].y, birds[0].vx, birds[0].vy, 10);
    }

    function triggerRavnCry(targetX, targetY) {
      const now = performanceNow();
      birds.forEach((b, i) => {
        b.callUntil = now + 680 - i * 90;
        b.ruffleAmp = Math.max(b.ruffleAmp, 0.72);
        spawnSonicRing(b.x, b.y, b.idx === 0 ? hoverAccentRgb : b.idx === 1 ? '10, 132, 255' : '139, 92, 246', 148 - i * 24, b.z + 18);
      });
      if (typeof targetX === 'number' && typeof targetY === 'number') {
        birds[0].tx = targetX;
        birds[0].ty = targetY;
      }
      spawnFeatherShard(birds[0].x, birds[0].y, birds[0].vx, birds[0].vy, 9);
    }

    window.triggerRavnBirdSwoop = triggerRavnBirdSwoop;
    window.triggerRavnBarrelRoll = triggerRavnBarrelRoll;
    window.triggerRavnPerch = triggerRavnPerch;
    window.triggerRavnHelixOrbit = triggerRavnHelixOrbit;
    window.triggerRavnCrossPass = triggerRavnCrossPass;
    window.triggerRavnCry = triggerRavnCry;

    // Interactive pointer glide, evasion, click dive & double-click 3D barrel roll
    window.addEventListener('pointermove', (e) => {
      const now = performanceNow();
      const dt = Math.max(0.008, (now - (pointer.lastMoveTs || now)) / 1000);
      pointer.speed = Math.min(1800, Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) / dt);
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
      pointer.lastMoveTs = now;
    }, { passive: true });

    window.addEventListener('pointerdown', (e) => {
      const target = e.target;
      const isInteractiveEl = target && typeof target.closest === 'function' && target.closest('a, button, input, select, textarea, summary, [role="button"], .hero-stage-crest-wrap');
      if (isInteractiveEl) return;
      triggerRavnBirdSwoop(e.clientX, e.clientY);
    }, { passive: true });

    window.addEventListener('dblclick', (e) => {
      const target = e.target;
      const isInteractiveEl = target && typeof target.closest === 'function' && target.closest('a, button, input, select, textarea, summary');
      if (isInteractiveEl) return;
      triggerRavnBarrelRoll(e.clientX, e.clientY);
    }, { passive: true });

    let lastSectionCheckAt = 0;
    const sectionThemes = typeof document.getElementById === 'function'
      ? [
          { el: document.getElementById('player-pro'), rgb: '10, 132, 255' },
          { el: document.getElementById('dm-turbo'), rgb: '48, 209, 88' },
          { el: document.getElementById('remote-play'), rgb: '191, 90, 242' },
          { el: document.getElementById('overview'), rgb: '0, 212, 255' }
        ].filter((s) => s.el && typeof s.el.getBoundingClientRect === 'function')
      : [];

    window.addEventListener('scroll', () => {
      const curY = window.scrollY || 0;
      scrollEnergy = Math.min(1.6, scrollEnergy + Math.abs(curY - lastScrollY) * 0.0045);
      lastScrollY = curY;

      const now = performanceNow();
      if (sectionThemes.length && now - lastSectionCheckAt > 120) {
        lastSectionCheckAt = now;
        const midY = viewH * 0.45;
        for (let i = 0; i < sectionThemes.length; i++) {
          const rect = sectionThemes[i].el.getBoundingClientRect();
          if (rect.top <= midY && rect.bottom >= midY) {
            hoverAccentRgb = sectionThemes[i].rgb;
            break;
          }
        }
      }
    }, { passive: true });

    window.addEventListener('keydown', (e) => {
      const t = e.target;
      const tag = t && t.tagName ? String(t.tagName).toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) return;
      if (e.key === 'r' || e.key === 'R' || e.key === 's' || e.key === 'S') {
        triggerRavnBirdSwoop(viewW * 0.5, Math.min(viewH * 0.34, 280));
      } else if (e.key === 'b' || e.key === 'B') {
        triggerRavnBarrelRoll(viewW * 0.5, Math.min(viewH * 0.34, 280));
      } else if (e.key === 'f' || e.key === 'F') {
        triggerRavnHelixOrbit(viewW * 0.5, Math.min(viewH * 0.38, 250), 4600);
      } else if (e.key === 'x' || e.key === 'X') {
        triggerRavnCrossPass(viewW * 0.5, Math.min(viewH * 0.36, 230), 3400);
      } else if (e.key === 'c' || e.key === 'C') {
        triggerRavnCry();
      } else if (e.key === 'p' || e.key === 'P') {
        const cw = typeof document.getElementById === 'function' ? document.getElementById('heroStageCrestWrap') : null;
        if (cw && typeof cw.getBoundingClientRect === 'function') {
          const r = cw.getBoundingClientRect();
          crestHoverTarget = { x: r.left + r.width * 0.5, y: Math.max(82, r.top - 42) };
          triggerRavnPerch(crestHoverTarget.x, crestHoverTarget.y, 4500);
        } else {
          triggerRavnPerch(viewW * 0.5, 190, 4500);
        }
      }
    });

    // Hero RAVN Crest: Hover invites RAVN to perch atop crest; Click launches 360° 3D spiral roll!
    const crestWrap = typeof document.getElementById === 'function' ? document.getElementById('heroStageCrestWrap') : null;
    if (crestWrap && typeof crestWrap.addEventListener === 'function') {
      crestWrap.addEventListener('mouseenter', () => {
        const rect = typeof crestWrap.getBoundingClientRect === 'function'
          ? crestWrap.getBoundingClientRect()
          : { left: viewW * 0.5 - 66, top: 210, width: 132, height: 132 };
        crestHoverTarget = { x: rect.left + rect.width * 0.5, y: Math.max(82, rect.top - 42) };
        hoverAccentRgb = '0, 212, 255';
        triggerRavnPerch(crestHoverTarget.x, crestHoverTarget.y, 4000);
      });
      crestWrap.addEventListener('mouseleave', () => {
        crestHoverTarget = null;
        birds[0].perchUntil = 0;
      });
      crestWrap.addEventListener('click', () => {
        const rect = typeof crestWrap.getBoundingClientRect === 'function'
          ? crestWrap.getBoundingClientRect()
          : { left: viewW * 0.5, top: 210, width: 132, height: 132 };
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        crestHoverTarget = null;
        // Smooth launch from current position through crest arc (zero abrupt teleport!)
        triggerRavnBarrelRoll(cx + (birds[0].x > cx ? -240 : 240), Math.max(115, cy - 90));
        if (crestWrap.classList) {
          crestWrap.classList.add('is-bird-awakened');
          setTimeout(() => crestWrap.classList.remove('is-bird-awakened'), 950);
        }
      });
    }

    // Card hover integration: tints outer aura cleanly and banks wingmen smoothly near hovered cards
    if (typeof document.querySelectorAll === 'function') {
      const dockCards = Array.from(document.querySelectorAll('.hero-dock-card, .hero-stage-card, .plan-card'));
      dockCards.forEach((card) => {
        if (!card || typeof card.addEventListener !== 'function') return;
        card.addEventListener('mouseenter', () => {
          const id = (card.id || '') + ' ' + (card.getAttribute('href') || '') + ' ' + (card.getAttribute('data-product') || '');
          if (id.includes('dm') || id.includes('demo')) hoverAccentRgb = '48, 209, 88';
          else if (id.includes('remote')) hoverAccentRgb = '191, 90, 242';
          else if (id.includes('player') || id.includes('promo')) hoverAccentRgb = '10, 132, 255';
          else hoverAccentRgb = '0, 212, 255';
          if (typeof card.getBoundingClientRect === 'function') {
            const cr = card.getBoundingClientRect();
            if (cr.width && cr.height) {
              birds[1].tx = cr.left + cr.width * 0.85;
              birds[1].ty = Math.max(82, cr.top - 16);
              birds[1].tz = 72;
              birds[2].tx = cr.left + cr.width * 0.18;
              birds[2].ty = Math.max(82, cr.top + cr.height * 0.25);
              birds[2].tz = -65;
            }
          }
        }, { passive: true });
        card.addEventListener('mouseleave', () => {
          hoverAccentRgb = '0, 212, 255';
        }, { passive: true });
        card.addEventListener('click', () => {
          if (typeof card.getBoundingClientRect === 'function') {
            const cr = card.getBoundingClientRect();
            if (cr.width && cr.height) {
              spawnSonicRing(cr.left + cr.width * 0.5, Math.max(80, cr.top + 28), hoverAccentRgb, 118, 45);
              birds[1].rollSpinVel = Math.PI * 2.2;
            }
          }
        }, { passive: true });
      });
    }

    // ── True 3D Euler Matrix Projection (Yaw + Pitch + Roll + Perspective Scale) ──
    function makePose3D(bird, yaw, pitch, roll) {
      return {
        cx: bird.x,
        cy2d: bird.y,
        scale: bird.scale,
        camDist: 340,
        cy: Math.cos(yaw),
        sy: Math.sin(yaw),
        cp: Math.cos(pitch),
        sp: Math.sin(pitch),
        cr: Math.cos(roll),
        sr: Math.sin(roll)
      };
    }

    function project3D(lx, ly, lz, pose) {
      // 1. Roll around +X forward axis
      const y1 = ly * pose.cr - lz * pose.sr;
      const z1 = ly * pose.sr + lz * pose.cr;
      // 2. Pitch around +Z wing-span axis
      const x2 = lx * pose.cp - y1 * pose.sp;
      const y2 = lx * pose.sp + y1 * pose.cp;
      // 3. Yaw around +Y vertical axis
      const x3 = x2 * pose.cy + z1 * pose.sy;
      const z3 = -x2 * pose.sy + z1 * pose.cy;
      const p = pose.camDist / Math.max(95, pose.camDist + z3);
      return {
        x: pose.cx + x3 * pose.scale * p,
        y: pose.cy2d + y2 * pose.scale * p,
        z: z3,
        p
      };
    }

    function drawFeather3D(pBase, pTip, baseW, tipSpread, bendLift, fillStops, rimStroke, quillAlpha, shade01) {
      const dx = pTip.x - pBase.x;
      const dy = pTip.y - pBase.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const midX = (pBase.x + pTip.x) * 0.5 + nx * bendLift;
      const midY = (pBase.y + pTip.y) * 0.5 + ny * bendLift;

      const grad = ctx.createLinearGradient(pBase.x, pBase.y, pTip.x, pTip.y);
      grad.addColorStop(0, fillStops[0]);
      grad.addColorStop(0.55, fillStops[1]);
      grad.addColorStop(1, fillStops[2]);

      ctx.beginPath();
      ctx.moveTo(pBase.x + nx * baseW * 0.55, pBase.y + ny * baseW * 0.55);
      ctx.quadraticCurveTo(
        midX + nx * tipSpread * 0.85,
        midY + ny * tipSpread * 0.85,
        pTip.x,
        pTip.y
      );
      ctx.quadraticCurveTo(
        midX - nx * tipSpread * 0.72,
        midY - ny * tipSpread * 0.72,
        pBase.x - nx * baseW * 0.45,
        pBase.y - ny * baseW * 0.45
      );
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Lit leading barb highlight
      if (rimStroke) {
        ctx.beginPath();
        ctx.moveTo(pBase.x + nx * baseW * 0.45, pBase.y + ny * baseW * 0.45);
        ctx.quadraticCurveTo(
          midX + nx * tipSpread * 0.8,
          midY + ny * tipSpread * 0.8,
          pTip.x,
          pTip.y
        );
        ctx.strokeStyle = rimStroke;
        ctx.lineWidth = Math.max(0.75, (0.9 + shade01 * 0.7) * pTip.p);
        ctx.stroke();
      }

      // Central 3D Rachis Quill Shaft for authentic realistic feather texture
      if (quillAlpha > 0) {
        ctx.beginPath();
        ctx.moveTo(pBase.x, pBase.y);
        ctx.quadraticCurveTo(midX, midY, pTip.x, pTip.y);
        ctx.strokeStyle = 'rgba(206, 224, 255, ' + quillAlpha.toFixed(2) + ')';
        ctx.lineWidth = Math.max(0.65, 0.9 * pTip.p);
        ctx.stroke();
      }
    }

    function draw3DWing(side, pose, bird, isFar) {
      const flapLift = Math.sin(bird.flapPhase);
      const perchRelax = bird.perchBlend;
      const strokeSpeed = Math.cos(bird.flapPhase);
      // Natural avian asymmetrical wing flexion: fold wrist cleanly on upstroke & fast dives
      const upstrokeFold = flapLift < 0 ? Math.abs(flapLift) * 0.28 : 0;
      const fold = Math.min(0.88, Math.max(upstrokeFold, bird.wingFold || 0) + perchRelax * 0.38);

      const shoulder = { x: 4, y: -2, z: side * 8 };
      const elbowY = (-6 - flapLift * 14) * (1 - perchRelax * 0.6) + perchRelax * 4;
      const wristY = (-8 - flapLift * 29) * (1 - perchRelax * 0.62) + perchRelax * 8;
      const tipY = (-12 - flapLift * 44) * (1 - perchRelax * 0.66) + perchRelax * 14;

      const span1 = 23 * (1 - fold * 0.25);
      const span2 = 43 * (1 - fold * 0.45);
      const span3 = 76 * (1 - fold * 0.42);
      const sweepElbow = -4 + strokeSpeed * 3.5;
      const sweepWrist = 9 - fold * 14 + strokeSpeed * 4;
      const sweepTip = -18 - fold * 16 + strokeSpeed * 6;

      const pSh = project3D(shoulder.x, shoulder.y, shoulder.z, pose);
      const pEl = project3D(sweepElbow, elbowY, side * span1, pose);
      const pWr = project3D(sweepWrist, wristY, side * span2, pose);
      const pTip = project3D(sweepTip, tipY, side * span3, pose);

      const shade = isFar ? 0.35 : 0.9;
      const darkBase = isFar ? '#050812' : '#0b1224';
      const covertMid = isFar ? '#121d38' : '#1b2c52';
      const covertEdge = isFar ? '#20325a' : '#354f85';

      // Layer 1: Secondary Flight Feathers (Elbow -> Wrist span trailing rear edge)
      for (let i = 0; i < 5; i++) {
        const u = i / 4;
        const bx = shoulder.x * (1 - u) + sweepWrist * u;
        const by = shoulder.y * (1 - u) + wristY * u;
        const bz = side * (shoulder.z * (1 - u) + span2 * u);
        const pb = project3D(bx, by, bz, pose);
        const pt = project3D(bx - 21 - u * 4, by + 6 + Math.abs(flapLift) * 2, bz + side * 4, pose);
        drawFeather3D(
          pb,
          pt,
          8.5 * pb.p,
          6 * pt.p,
          side * 2,
          [darkBase, covertMid, covertEdge],
          isFar ? null : 'rgba(186, 212, 248, 0.22)',
          0.16 * shade,
          shade
        );
      }

      // Layer 2: Upper Wing Covert Mantle & Alula Crest (3D volumetric shoulder musculature)
      drawFeather3D(
        pSh,
        pWr,
        13 * pSh.p,
        8.5 * pWr.p,
        -2.5,
        [darkBase, '#162444', '#415788'],
        'rgba(220, 234, 255, ' + (0.48 * shade).toFixed(2) + ')',
        0.24 * shade,
        shade
      );

      // Layer 3: 5 Slotted Anatomical Raven Primary Flight Feathers + Signature Logo Spectrum
      const primaryColors = [
        [darkBase, '#3d517a', '#dce7fa'], // Blade 1: Brushed Silver-Steel Leading Primary
        [darkBase, '#0a84ff', '#00e5ff'], // Blade 2: Cyber-Cyan -> Electric Sapphire Primary
        ['#14103c', '#5b4bff', '#8c35ff'], // Blade 3: Royal Indigo -> Violet Primary
        [darkBase, '#182b54', '#38bdf8'], // Outer Slotted Finger Primary 4
        [darkBase, '#15203c', '#7c93c2']  // Inner Primary 5
      ];
      const rimAccents = [
        'rgba(232, 244, 255, ' + (0.85 * shade).toFixed(2) + ')',
        'rgba(' + hoverAccentRgb + ', ' + (0.88 * shade).toFixed(2) + ')',
        'rgba(167, 139, 250, ' + (0.76 * shade).toFixed(2) + ')',
        'rgba(56, 189, 248, ' + (0.48 * shade).toFixed(2) + ')',
        'rgba(148, 174, 224, ' + (0.34 * shade).toFixed(2) + ')'
      ];

      for (let i = 0; i < 5; i++) {
        const u = i / 4;
        const bx = sweepWrist * (1 - u * 0.35) + sweepElbow * (u * 0.35);
        const by = wristY * (1 - u * 0.3) + elbowY * (u * 0.3);
        const bz = side * (span2 * (1 - u * 0.32) + span1 * (u * 0.32));
        const fanAngle = (i - 1.5) * 0.24;
        const tx = sweepTip - i * 4.5 + Math.sin(fanAngle) * 4;
        const ty = tipY - (2 - i) * 3.8 + (flapLift > 0 ? -4 : 3); // Aeroelastic tip upward bend
        const tz = side * (span3 - i * 8.5 + (perchRelax * -6));

        const pb = project3D(bx, by, bz, pose);
        const pt = project3D(tx, ty, tz, pose);
        drawFeather3D(
          pb,
          pt,
          7.6 * pb.p,
          4.2 * pt.p,
          (i - 2) * 1.6,
          primaryColors[i],
          rimAccents[i],
          0.26 * shade,
          shade
        );
      }

      return pTip;
    }

    function draw3DTailFan(pose, bird) {
      const fanDeg = bird.perchBlend > 0.2 ? 0.95 : (performanceNow() < swoopBoostUntil ? 0.42 : 0.68);
      // 7-rectrix graduated raven wedge/diamond tail
      for (let i = -3; i <= 3; i++) {
        const frac = i / 3;
        const len = 36 - Math.abs(frac) * 11; // Classic diamond wedge profile
        const pb = project3D(-18, 3, i * 2.1, pose);
        const pt = project3D(-18 - len, 5 + bird.perchBlend * 8, i * 8.2 * fanDeg, pose);
        const stops = Math.abs(i) === 1
          ? ['#080c17', '#1c2d5c', '#5b4bff']
          : ['#070b14', '#162342', '#3a548e'];
        drawFeather3D(
          pb,
          pt,
          5.6 * pb.p,
          4.6 * pt.p,
          i * 0.6,
          stops,
          'rgba(165, 200, 255, 0.24)',
          0.16,
          0.7
        );
      }
    }

    function draw3DBodyAndHead(pose, bird, nowMs) {
      // Sculpted 3D fuselage spine & chest keel
      const nSpine = project3D(-17, 2, 0, pose);
      const nBreast = project3D(6, 5, 0, pose);
      const nDorsal = project3D(-1, -7, 0, pose);
      const nNeck = project3D(14, -4, 0, pose);
      const nKeel = project3D(-4, 13 + bird.perchBlend * 7, 0, pose);

      const torsoGrad = ctx.createLinearGradient(nDorsal.x, nDorsal.y, nKeel.x, nKeel.y);
      torsoGrad.addColorStop(0, '#2a3d6d');
      torsoGrad.addColorStop(0.38, '#131d36');
      torsoGrad.addColorStop(0.78, '#080d1a');
      torsoGrad.addColorStop(1, '#04060e');

      ctx.beginPath();
      ctx.moveTo(nSpine.x, nSpine.y);
      ctx.quadraticCurveTo(nDorsal.x, nDorsal.y - 3 * nDorsal.p, nNeck.x, nNeck.y - 5 * nNeck.p);
      ctx.quadraticCurveTo(nBreast.x + 12 * nBreast.p, nBreast.y + 2 * nBreast.p, nKeel.x, nKeel.y);
      ctx.quadraticCurveTo(nSpine.x - 4 * nSpine.p, nSpine.y + 6 * nSpine.p, nSpine.x, nSpine.y);
      ctx.closePath();
      ctx.fillStyle = torsoGrad;
      ctx.fill();

      // Subtle dorsal specular plumage gleam catching key light
      ctx.beginPath();
      ctx.moveTo(nSpine.x, nSpine.y - 2 * nSpine.p);
      ctx.quadraticCurveTo(nDorsal.x, nDorsal.y - 3.5 * nDorsal.p, nNeck.x, nNeck.y - 5 * nNeck.p);
      ctx.strokeStyle = 'rgba(206, 224, 255, 0.42)';
      ctx.lineWidth = Math.max(0.9, 1.3 * nNeck.p);
      ctx.stroke();

      // Shaggy Raven Throat Hackles (3 lance-shaped neck plumes)
      for (let h = 0; h < 3; h++) {
        const hb = project3D(9 - h * 2.5, 2 + h * 2.2, (h - 1) * 1.5, pose);
        const ht = project3D(2 - h * 3.5, 9 + h * 2.6 + bird.perchBlend * 3, (h - 1) * 2.5, pose);
        drawFeather3D(hb, ht, 4.2 * hb.p, 2.2 * ht.p, 0.8, ['#080d1a', '#162444', '#2c4170'], null, 0, 0.5);
      }

      // Tucked / Extended 3D Obsidian Talons (visibly extend smoothly during brake & perch!)
      if ((bird.legExtend || bird.perchBlend) > 0.08) {
        const ext = Math.max(bird.legExtend || 0, bird.perchBlend);
        for (let s = -1; s <= 1; s += 2) {
          const hip = project3D(-4, 9, s * 4.5, pose);
          const foot = project3D(-2 + ext * 5, 13 + ext * 11, s * 5.2, pose);
          ctx.beginPath();
          ctx.moveTo(hip.x, hip.y);
          ctx.lineTo(foot.x, foot.y);
          ctx.lineTo(foot.x + 4 * foot.p, foot.y + 2.5 * foot.p);
          ctx.moveTo(foot.x, foot.y);
          ctx.lineTo(foot.x - 3 * foot.p, foot.y + 2.5 * foot.p);
          ctx.strokeStyle = '#9db4db';
          ctx.lineWidth = 1.6 * foot.p;
          ctx.stroke();
        }
      }

      // Articulated 3D Raven Head + Independent Cursor Look-At + Cock + Jaw Open
      const headPose = makePose3D(bird, bird.yaw + bird.headYaw, bird.pitch + bird.headPitch, (bird.bankRoll + bird.spinRoll) * 0.45 + (bird.headRoll || 0) * 0.65);
      const pSkullBack = project3D(11, -13, 0, headPose);
      const pCrown = project3D(18, -19, 0, headPose);
      const pBrow = project3D(25, -16, 0, headPose);
      const pBeakBaseTop = project3D(28, -12, 0, headPose);
      const pBeakTip = project3D(45, -4.5, 0, headPose);
      const jawDrop = (bird.beakOpen || 0) * 14;
      const pBeakJaw = project3D(29, -5.5 + jawDrop * 0.45, 0, headPose);
      const pBeakJawTip = project3D(41, -4.2 + jawDrop, 0, headPose);
      const pThroat = project3D(17, -2, 0, headPose);

      const headGrad = ctx.createLinearGradient(pSkullBack.x, pCrown.y, pBeakTip.x, pThroat.y);
      headGrad.addColorStop(0, '#10192f');
      headGrad.addColorStop(0.5, '#1d2d52');
      headGrad.addColorStop(1, '#364d7d');

      ctx.beginPath();
      ctx.moveTo(pThroat.x, pThroat.y);
      ctx.quadraticCurveTo(pSkullBack.x - 4 * pSkullBack.p, pSkullBack.y, pCrown.x, pCrown.y);
      // 3 crisp sculpted crown plumes echoing `/assets/logo.png`
      const cSpike = project3D(6, -18, 0, headPose);
      ctx.lineTo(cSpike.x, cSpike.y);
      ctx.quadraticCurveTo(pCrown.x + 2 * pCrown.p, pCrown.y - 2 * pCrown.p, pBrow.x, pBrow.y);
      ctx.quadraticCurveTo(pBeakBaseTop.x + 12 * pBeakTip.p, pBeakBaseTop.y - 2 * pBeakTip.p, pBeakTip.x, pBeakTip.y);
      ctx.quadraticCurveTo(pBeakJawTip.x, pBeakJawTip.y, pBeakJaw.x, pBeakJaw.y);
      ctx.quadraticCurveTo(pThroat.x + 4 * pThroat.p, pThroat.y, pThroat.x, pThroat.y);
      ctx.closePath();
      ctx.fillStyle = headGrad;
      ctx.fill();

      // Brushed titanium culmen highlight along upper hooked beak + nasal bristle tufts
      ctx.beginPath();
      ctx.moveTo(pCrown.x, pCrown.y);
      ctx.quadraticCurveTo(pBeakBaseTop.x + 11 * pBeakTip.p, pBeakBaseTop.y - 2.2 * pBeakTip.p, pBeakTip.x, pBeakTip.y);
      ctx.strokeStyle = 'rgba(232, 242, 255, 0.88)';
      ctx.lineWidth = Math.max(1.1, 1.85 * pBeakTip.p);
      ctx.stroke();

      // Beak commissure seam line & delicate nasal rictal bristles
      ctx.beginPath();
      ctx.moveTo(pBeakJaw.x, pBeakJaw.y - 1.2 * pBeakJaw.p);
      ctx.quadraticCurveTo((pBeakJaw.x + pBeakTip.x) * 0.5, (pBeakJaw.y + pBeakTip.y) * 0.5 - 1, pBeakTip.x - 1, pBeakTip.y);
      ctx.strokeStyle = 'rgba(130, 170, 224, 0.55)';
      ctx.lineWidth = 0.9 * pBeakTip.p;
      ctx.stroke();

      // 3D Iridescent Glowing Cyber-Cyan Eye (renders near side + both eyes when turning directly toward viewer!)
      const isBlinking = bird.blinkClock > 0 && bird.blinkClock < 0.14;
      if (!isBlinking) {
        const nearEyeSide = headPose.cy >= 0 ? -1 : 1;
        const eyeSides = Math.abs(headPose.cy) < 0.48 ? [-1, 1] : [nearEyeSide];
        eyeSides.forEach((eSide) => {
          const pEye = project3D(24, -12, eSide * 4.2, headPose);
          const er = Math.max(2.1, 3.1 * pEye.p);
          const eyeGlow = ctx.createRadialGradient(pEye.x, pEye.y, 0.5, pEye.x, pEye.y, er * 4.5);
          eyeGlow.addColorStop(0, 'rgba(' + hoverAccentRgb + ', 0.96)');
          eyeGlow.addColorStop(0.45, 'rgba(10, 132, 255, 0.36)');
          eyeGlow.addColorStop(1, 'rgba(0, 212, 255, 0)');
          ctx.fillStyle = eyeGlow;
          ctx.beginPath();
          ctx.arc(pEye.x, pEye.y, er * 4.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.arc(pEye.x, pEye.y, er * 1.15, 0, Math.PI * 2);
          ctx.fillStyle = '#040710';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(pEye.x, pEye.y, er * 0.85, 0, Math.PI * 2);
          ctx.fillStyle = 'rgb(' + hoverAccentRgb + ')';
          ctx.fill();

          ctx.beginPath();
          ctx.arc(pEye.x + er * 0.25, pEye.y - er * 0.25, Math.max(0.8, er * 0.34), 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        });
      }
    }

    function drawPhotoreal3DRavn(bird, nowMs) {
      const glideReady = spriteBank.glide && spriteBank.glide.loaded;
      if (!glideReady || typeof ctx.drawImage !== 'function') {
        return null;
      }

      const speed = Math.hypot(bird.vx, bird.vy, bird.vz || 0);
      const cosYaw = Math.cos(bird.yaw);
      if (Math.abs(cosYaw) < 0.54) {
        return null;
      }
      const isTurning = Math.abs(cosYaw) < 0.48;
      const isSwoop = bird.isLead && nowMs < swoopBoostUntil && speed > 310;
      const isBanking = isTurning || Math.abs(bird.bankRoll) > 0.25 || Math.abs(bird.rollSpinVel) > 0.35;
      const flapSin = Math.sin(bird.flapPhase);

      // Select ONE razor-crisp skull-aligned pose cleanly per state (eliminates double-bird ghosting)
      let primaryKey = 'glide';
      if (bird.perchBlend > 0.52 && spriteBank.perch && spriteBank.perch.loaded) {
        primaryKey = 'perch';
      } else if (isSwoop && spriteBank.swoop && spriteBank.swoop.loaded) {
        primaryKey = 'swoop';
      } else if (isBanking && spriteBank.bank && spriteBank.bank.loaded) {
        primaryKey = 'bank';
      } else if (flapSin > 0.36 && spriteBank.upstroke && spriteBank.upstroke.loaded) {
        primaryKey = 'upstroke';
      } else if (flapSin < -0.32 && spriteBank.downstroke && spriteBank.downstroke.loaded) {
        primaryKey = 'downstroke';
      }

      const activeEntry = spriteBank[primaryKey] || spriteBank.glide;
      const mobileFit = viewW < 640 ? 0.68 : viewW < 1024 ? 0.86 : 1.0;
      const pulse = (bird.isLead && nowMs < swoopBoostUntil ? 1.08 : 1.0) * mobileFit;
      const padRatio = activeEntry.bmp && activeEntry.bmp !== activeEntry.img ? (465 + 48) / 465 : 1;
      const drawW = 408 * bird.scale * pulse * padRatio;
      const drawH = 316 * bird.scale * pulse * padRatio;

      // Smooth 3D yaw scale passes continuously across 0 without popping -0.24 <-> +0.24
      const scaleX3D = cosYaw >= 0 ? Math.max(0.06, cosYaw) : Math.min(-0.06, cosYaw);
      const rollCombined = bird.bankRoll + bird.spinRoll;
      const scaleY3D = 1 - Math.min(0.32, Math.abs(Math.sin(rollCombined)) * 0.28);
      const flapMicroFlex = bird.perchBlend > 0.4 ? 1 + Math.sin(nowMs * 0.0042) * 0.022 : 1 + flapSin * 0.028;
      const idleGlance = bird.perchBlend > 0.4 ? Math.sin(nowMs * 0.0022) * 0.07 : 0;
      const turnSoftAlpha = Math.min(1, 0.56 + Math.abs(cosYaw) * 1.15);

      ctx.save();
      ctx.globalAlpha = bird.alpha * turnSoftAlpha;

      // Single blitted pre-baked volumetric outer halo
      const auraR = (bird.isLead && nowMs < swoopBoostUntil ? 112 : 86) * bird.scale * mobileFit;
      const haloBmp = auraCache[hoverAccentRgb] || auraCache['0, 212, 255'];
      if (haloBmp) {
        ctx.drawImage(haloBmp, bird.x - auraR, bird.y - auraR, auraR * 2, auraR * 2);
      }

      ctx.translate(bird.x, bird.y);
      ctx.rotate(-bird.pitch * 0.55 * (cosYaw >= 0 ? 1 : -1) + rollCombined * 0.24 + idleGlance);
      ctx.scale(scaleX3D * flapMicroFlex, scaleY3D * flapMicroFlex);

      const activeBmp = activeEntry.bmp || activeEntry.img;
      ctx.drawImage(activeBmp, -drawW * 0.5, -drawH * 0.5, drawW, drawH);

      // Synced Cyber-Cyan Eye Glow Accent pinned strictly to invariant skull eyeUV
      const eyeUv = activeEntry.eye;
      const contentW = drawW / padRatio;
      const contentH = drawH / padRatio;
      const ex = (eyeUv[0] - 0.5) * contentW;
      const ey = (eyeUv[1] - 0.5) * contentH;
      const isBlinking = bird.blinkClock > 0 && bird.blinkClock < 0.13;
      const eyeFlare = eyeCache[hoverAccentRgb] || eyeCache['0, 212, 255'];
      if (!isBlinking) {
        ctx.globalAlpha = bird.alpha * turnSoftAlpha * (bird.isLead ? 0.72 : 0.42);
        const er = 12 * bird.scale * mobileFit;
        if (eyeFlare) {
          ctx.drawImage(eyeFlare, ex - er, ey - er, er * 2, er * 2);
        }
      } else {
        ctx.globalAlpha = bird.alpha * 0.92;
        ctx.fillStyle = '#090e1b';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.8 * bird.scale * mobileFit, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      const tipSpanY = bird.perchBlend > 0.4 ? 10 : -32 - flapSin * 28;
      const tipSpanX = bird.perchBlend > 0.4 ? -22 : -contentW * 0.24;
      const rotTotal = -bird.pitch * 0.55 * (cosYaw >= 0 ? 1 : -1) + rollCombined * 0.24 + idleGlance;
      const cr = Math.cos(rotTotal);
      const sr = Math.sin(rotTotal);
      const lx1 = tipSpanX * scaleX3D;
      const ly1 = tipSpanY * scaleY3D;
      const lx2 = (-contentW * 0.16) * scaleX3D;
      const ly2 = (tipSpanY + 34) * scaleY3D;

      return {
        leftTip2D: { x: bird.x + lx1 * cr - ly1 * sr, y: bird.y + lx1 * sr + ly1 * cr },
        rightTip2D: { x: bird.x + lx2 * cr - ly2 * sr, y: bird.y + lx2 * sr + ly2 * cr }
      };
    }

    function draw3DRavn(bird, nowMs) {
      const spriteTips = drawPhotoreal3DRavn(bird, nowMs);
      if (spriteTips) {
        return spriteTips;
      }
      const totalRoll = bird.bankRoll + bird.spinRoll;
      const pose = makePose3D(bird, bird.yaw, bird.pitch, totalRoll);

      ctx.save();
      ctx.globalAlpha = bird.alpha;

      const auraR = (bird.isLead && nowMs < swoopBoostUntil ? 86 : 68) * bird.scale;
      const haloBmp = auraCache[hoverAccentRgb] || auraCache['0, 212, 255'];
      if (haloBmp) {
        ctx.drawImage(haloBmp, bird.x - auraR, bird.y - auraR, auraR * 2, auraR * 2);
      } else {
        const aura = ctx.createRadialGradient(bird.x, bird.y, 6, bird.x, bird.y, auraR);
        aura.addColorStop(0, 'rgba(' + hoverAccentRgb + ', 0.34)');
        aura.addColorStop(1, 'rgba(0, 212, 255, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(bird.x, bird.y, auraR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Depth-sort Far Wing, 3D Tail Wedge, 3D Body+Head, and Near Wing by camera depth (+Z = further away)
      const pLeftRoot = project3D(0, 0, -28, pose);
      const pRightRoot = project3D(0, 0, 28, pose);
      const pTailRoot = project3D(-22, 2, 0, pose);
      const pBodyCenter = project3D(6, -2, 0, pose);

      let leftTip2D = null;
      let rightTip2D = null;

      const drawOrder = [
        { key: 'leftWing', z: pLeftRoot.z },
        { key: 'rightWing', z: pRightRoot.z },
        { key: 'tail', z: pTailRoot.z },
        { key: 'body', z: pBodyCenter.z }
      ].sort((a, b) => b.z - a.z);

      drawOrder.forEach((part, idx) => {
        const isFar = idx === 0;
        if (part.key === 'leftWing') {
          leftTip2D = draw3DWing(-1, pose, bird, isFar);
        } else if (part.key === 'rightWing') {
          rightTip2D = draw3DWing(1, pose, bird, isFar);
        } else if (part.key === 'tail') {
          draw3DTailFan(pose, bird);
        } else {
          draw3DBodyAndHead(pose, bird, nowMs);
        }
      });

      ctx.shadowBlur = 0;
      ctx.restore();

      return { leftTip2D, rightTip2D };
    }

    function drawTwinVortexTrails(bird) {
      const streams = [
        { pts: bird.leftTrail, rgb: hoverAccentRgb, width: 2.0 },
        { pts: bird.rightTrail, rgb: '124, 58, 237', width: 1.85 }
      ];
      streams.forEach((s) => {
        if (s.pts.length < 4) return;
        ctx.beginPath();
        ctx.moveTo(s.pts[0].x, s.pts[0].y);
        for (let i = 1; i < s.pts.length - 1; i++) {
          const xc = (s.pts[i].x + s.pts[i + 1].x) * 0.5;
          const yc = (s.pts[i].y + s.pts[i + 1].y) * 0.5;
          ctx.quadraticCurveTo(s.pts[i].x, s.pts[i].y, xc, yc);
        }
        const last = s.pts[s.pts.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(' + s.rgb + ', ' + (0.28 * bird.alpha).toFixed(2) + ')';
        ctx.lineWidth = s.width * bird.scale;
        ctx.stroke();
      });
    }

    function drawSonicRingsAndFeathers() {
      for (let i = 0; i < sonicRings.length; i++) {
        const rg = sonicRings[i];
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(' + rg.rgb + ', ' + (rg.life * 0.55).toFixed(2) + ')';
        ctx.lineWidth = 2.2 * rg.life;
        ctx.stroke();
      }

      for (let i = 0; i < airMotes.length; i++) {
        const m = airMotes[i];
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + m.rgb + ', ' + (m.life * 0.72).toFixed(2) + ')';
        ctx.fill();
      }

      for (let i = 0; i < featherShards.length; i++) {
        const s = featherShards[i];
        const toneIdx = s.tone === palette[0] ? 0 : s.tone === palette[1] ? 1 : 2;
        const fBmp = featherSprites[toneIdx];
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.scale(1, 0.55 + Math.abs(Math.cos(s.tiltPhase)) * 0.65);
        ctx.globalAlpha = Math.max(0, s.life * 0.94);
        if (fBmp && typeof ctx.drawImage === 'function') {
          const fw = s.len * 2.2;
          const fh = s.wid * 2.6;
          ctx.drawImage(fBmp, -fw * 0.5, -fh * 0.5, fw, fh);
        } else {
          ctx.beginPath();
          ctx.moveTo(-s.len, 0);
          ctx.quadraticCurveTo(0, -s.wid, s.len, 0);
          ctx.quadraticCurveTo(0, s.wid * 0.8, -s.len, 0);
          ctx.closePath();
          ctx.fillStyle = s.tone.head;
          ctx.fill();
        }
        ctx.restore();
      }
    }

    function updatePhysics(dt, nowMs) {
      const clampedDt = Math.min(0.034, Math.max(0.006, dt));
      scrollEnergy = Math.max(0, scrollEnergy - clampedDt * 1.45);
      pointer.smoothX += (pointer.x - pointer.smoothX) * Math.min(1, clampedDt * 8.5);
      pointer.smoothY += (pointer.y - pointer.smoothY) * Math.min(1, clampedDt * 8.5);

      if (nowMs > nextAutoHelixAt && nowMs > swoopBoostUntil && !crestHoverTarget) {
        autoShowCount++;
        const cx = pointer.active ? pointer.x : viewW * 0.5;
        const cy = Math.min(viewH * 0.38, 240);
        if (autoShowCount % 2 === 1) {
          triggerRavnHelixOrbit(cx, cy, 3800);
        } else {
          triggerRavnCrossPass(cx, cy, 3200);
        }
      }

      const isSwooping = nowMs < swoopBoostUntil;
      const isCross = nowMs < crossPassUntil && !isSwooping;
      const isHelix = nowMs < helixUntil && !isSwooping && !isCross;
      const pointerFresh = pointer.active && nowMs - pointer.lastMoveTs < 3600;
      const leadBird = birds[0];

      birds.forEach((bird, idx) => {
        bird.orbitPhase += clampedDt * (bird.isLead ? 0.46 : idx === 1 ? 0.38 : 0.56);
        bird.blinkClock -= clampedDt;
        if (bird.blinkClock < -0.1) {
          bird.blinkClock = 2.9 + idx * 1.25;
        }
        bird.dodgeCooldown = Math.max(0, bird.dodgeCooldown - clampedDt);
        bird.ruffleAmp = (bird.ruffleAmp || 0) * Math.pow(0.06, clampedDt);

        const isPerching = bird.isLead && nowMs < bird.perchUntil && !isSwooping && !isHelix && !isCross;
        bird.perchBlend += ((isPerching ? 1 : 0) - bird.perchBlend) * Math.min(1, clampedDt * 4.5);

        if (isCross) {
          const p = 1.0 - Math.max(0, Math.min(1, (crossPassUntil - nowMs) / 3400));
          if (idx === 0) {
            bird.tx = helixCenter.x + Math.sin(p * Math.PI * 2) * 165;
            bird.ty = Math.max(76, helixCenter.y - Math.sin(p * Math.PI) * 125);
            bird.tz = 135;
          } else if (idx === 1) {
            bird.tx = viewW * (0.85 - p * 0.7);
            bird.ty = Math.min(viewH - 85, helixCenter.y + 42);
            bird.tz = 120 - p * 260;
          } else {
            bird.tx = viewW * (0.15 + p * 0.7);
            bird.ty = Math.max(82, helixCenter.y - 36);
            bird.tz = -195 + p * 185;
          }
        } else if (isHelix) {
          const ang = nowMs * 0.0024 + (idx * Math.PI * 2) / 3;
          const rxH = Math.min(265, viewW * 0.27) * (idx === 0 ? 1.0 : idx === 1 ? 0.88 : 0.76);
          const rzH = 195;
          bird.tx = helixCenter.x + Math.cos(ang) * rxH;
          bird.ty = Math.max(84, Math.min(viewH - 80, helixCenter.y + Math.sin(ang * 1.3) * 68 - 24));
          bird.tz = Math.sin(ang) * rzH - (idx === 2 ? 30 : 0);
        } else if (isPerching && crestHoverTarget) {
          bird.tx = crestHoverTarget.x;
          bird.ty = crestHoverTarget.y;
          bird.tz = 58;
        } else if (!isSwooping) {
          if (bird.isLead && pointerFresh) {
            bird.tx = Math.max(82, Math.min(viewW - 82, pointer.smoothX + Math.cos(bird.orbitPhase * 1.45) * 185));
            bird.ty = Math.min(viewH - 82, Math.max(82, pointer.smoothY - 68 + Math.sin(bird.orbitPhase * 2.0) * 48));
            // Weave Alpha cleanly from foreground (+165) around hero cards into behind-UI space (-165)
            bird.tz = Math.sin(bird.orbitPhase * 1.15) * 165;
          } else if (idx === 1 && pointerFresh) {
            // Sentinel weaves across UI midground/background behind glass cards
            const trailOffX = -Math.cos(leadBird.yaw) * 145 + Math.sin(leadBird.yaw) * 95;
            const trailOffZ = Math.sin(leadBird.yaw) * 115 - 125;
            bird.tx = Math.max(66, Math.min(viewW - 66, leadBird.x + trailOffX));
            bird.ty = Math.max(82, Math.min(viewH - 76, leadBird.y + 52));
            bird.tz = Math.max(-235, Math.min(130, leadBird.z + trailOffZ));
          } else {
            const cx = viewW * 0.5;
            const rx = Math.max(155, viewW * (idx === 2 ? 0.36 : 0.41));
            const ry = Math.max(76, viewH * 0.24);
            const t = bird.orbitPhase + idx * 2.1;
            bird.tx = cx + Math.sin(t) * rx;
            bird.ty = Math.min(viewH * 0.72, (idx === 2 ? 132 : 172) + Math.sin(t * 2) * ry * 0.5 + ry * 0.38);
            bird.tz = (idx === 0 ? 15 : idx === 1 ? -95 : -155) + Math.cos(t * 1.05) * (idx === 2 ? 120 : 155);
          }
        }

        // Interactive hover-over-bird evasive 3D bank + barrel roll + feather burst
        const pointerDist = pointer.active && !isPerching && !isHelix ? Math.hypot(pointer.x - bird.x, pointer.y - bird.y) : 9999;
        if (pointerDist < 96 && bird.dodgeCooldown <= 0) {
          bird.dodgeCooldown = 0.85;
          const awayX = bird.x - pointer.x || 1;
          const awayY = bird.y - pointer.y || -1;
          const norm = Math.hypot(awayX, awayY) || 1;
          bird.vx += (awayX / norm) * 260;
          bird.vy += (awayY / norm) * 190 - 70;
          bird.vz += bird.turnCarveSign * 145;
          bird.rollSpinVel = (idx % 2 === 0 ? 1 : -1) * Math.PI * 2.8;
          bird.ruffleAmp = 0.55;
          spawnFeatherShard(bird.x, bird.y, bird.vx, bird.vy, bird.isLead ? 8 : 4);
        }

        const dx = bird.tx - bird.x;
        const dy = bird.ty - bird.y;
        const dz = (bird.tz || 0) - (bird.z || 0);
        const steer = isPerching ? 5.2 : isSwooping ? 3.8 : isHelix ? 3.5 : bird.isLead ? 2.25 : 1.75;

        // 3D Carved U-Turn Steering Force: propel tangential depth velocity (vz) across turns instead of stalling flat
        const curDirX = Math.cos(bird.yaw);
        const curDirZ = -Math.sin(bird.yaw);
        const distXZ = Math.hypot(dx, dz) || 1;
        const fwdAlign = (dx * curDirX + dz * curDirZ) / distXZ;
        let desVx = dx * steer;
        let desVz = dz * steer;
        if (!isPerching && fwdAlign < -0.1) {
          const carveStrength = Math.min(260, distXZ * 1.45) * (0.45 - fwdAlign * 0.55);
          desVx += -curDirZ * bird.turnCarveSign * carveStrength * 0.55;
          desVz += curDirX * bird.turnCarveSign * carveStrength;
        }

        const blendVel = Math.min(1, clampedDt * (isPerching ? 4.8 : 3.2));
        bird.vx += (desVx - bird.vx) * blendVel;
        bird.vy += (dy * steer - bird.vy) * blendVel;
        bird.vz += (desVz - (bird.vz || 0)) * blendVel;

        // Maintain forward aerodynamic cruise speed during turns so bird always flies smoothly on a curved trajectory
        const hSpeedPre = Math.hypot(bird.vx, bird.vz);
        const minCruise = isPerching ? 0 : isHelix ? 175 : 120;
        if (minCruise > 0 && hSpeedPre < minCruise) {
          if (hSpeedPre > 6) {
            const boostRatio = minCruise / hSpeedPre;
            bird.vx *= boostRatio;
            bird.vz *= boostRatio;
          } else {
            bird.vx = curDirX * minCruise;
            bird.vz = curDirZ * minCruise;
          }
        }

        const maxSpeed = isPerching ? 190 : isSwooping ? 560 : isHelix ? 410 : 300 + scrollEnergy * 140;
        const speed = Math.hypot(bird.vx, bird.vy, bird.vz);
        if (speed > maxSpeed) {
          const clampRatio = maxSpeed / speed;
          bird.vx *= clampRatio;
          bird.vy *= clampRatio;
          bird.vz *= clampRatio;
        }

        bird.x = Math.max(48, Math.min(viewW - 48, bird.x + bird.vx * clampedDt));
        bird.y = Math.max(70, Math.min(viewH - 48, bird.y + bird.vy * clampedDt));
        bird.z = Math.max(-270, Math.min(185, (bird.z || 0) + bird.vz * clampedDt));
        if (!isPerching && Math.abs(bird.z) < 22 && Math.abs(bird.vz) < 75) {
          bird.vz += (bird.vz >= 0 ? 1 : -1) * 110 * clampedDt;
        }

        // Continuous 3D Velocity-Locked Yaw + Angular-Rate Aerodynamic Banking Roll + 360° Spin Roll
        const hSpeed = Math.hypot(bird.vx, bird.vz);
        const baseYaw = isPerching
          ? Math.atan2(-90, pointer.active ? (pointer.x - bird.x || (idx % 2 === 0 ? 45 : -45)) : (idx % 2 === 0 ? 45 : -45))
          : hSpeed > 18
            ? Math.atan2(-bird.vz, bird.vx)
            : bird.yaw;
        let yawDiff = baseYaw - bird.yaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        const maxTurnStep = (isPerching ? 4.4 : isHelix ? 6.4 : 5.0) * clampedDt;
        const rawStep = yawDiff * Math.min(1, clampedDt * (isPerching ? 4.4 : 5.6));
        const yawStep = Math.max(-maxTurnStep, Math.min(maxTurnStep, rawStep));
        bird.yaw += yawStep;
        const yawRate = yawStep / clampedDt;

        const targetPitch = isPerching ? -0.16 : Math.max(-0.56, Math.min(0.56, -(bird.vy / 340)));
        bird.pitch += (targetPitch - bird.pitch) * Math.min(1, clampedDt * 5.2);

        const turnBank = isPerching ? 0.04 : Math.max(-1.02, Math.min(1.02, -yawRate * 0.35 + (bird.vx * dy - bird.vy * dx) * 0.000012));
        bird.bankRoll += (turnBank - bird.bankRoll) * Math.min(1, clampedDt * 5.4);

        if (Math.abs(bird.rollSpinVel) > 0.05) {
          bird.spinRoll += bird.rollSpinVel * clampedDt;
          bird.rollSpinVel *= Math.pow(0.18, clampedDt);
        } else {
          bird.spinRoll *= Math.pow(0.08, clampedDt);
        }

        // Independent 3D Neck+Head Look-Ahead Gimbal (anticipates turns + curious head cocking while perched!)
        const lookDx = pointer.active ? pointer.x - bird.x : dx;
        const lookDy = pointer.active ? pointer.y - bird.y : dy;
        const lookDz = pointer.active ? 75 - bird.z : dz;
        const worldLookYaw = Math.atan2(-lookDz, lookDx);
        let relHeadYaw = worldLookYaw - bird.yaw;
        while (relHeadYaw > Math.PI) relHeadYaw -= Math.PI * 2;
        while (relHeadYaw < -Math.PI) relHeadYaw += Math.PI * 2;
        const desiredHeadYaw = Math.max(-0.82, Math.min(0.82, relHeadYaw));
        const desiredHeadPitch = Math.max(-0.38, Math.min(0.38, -(lookDy / (Math.hypot(lookDx, lookDy) || 1)) * 0.36));
        const desiredHeadRoll = isPerching ? Math.sin(nowMs * 0.0022 + idx) * 0.28 : turnBank * -0.35;
        bird.headYaw += (desiredHeadYaw - bird.headYaw) * Math.min(1, clampedDt * 7.2);
        bird.headPitch += (desiredHeadPitch - bird.headPitch) * Math.min(1, clampedDt * 6.4);
        bird.headRoll += (desiredHeadRoll - (bird.headRoll || 0)) * Math.min(1, clampedDt * 5.5);

        // Articulated Multi-Rig Joint Channels: Wing Fold, Brake Flare, Talons, Beak Cry & Tail Rudder
        const targetFold = isPerching && bird.perchBlend > 0.65
          ? 0.92
          : isSwooping && bird.isLead && speed > 270
            ? 0.80
            : Math.min(0.28, Math.max(0, Math.sin(bird.flapPhase)) * 0.22);
        const targetFlare = isPerching && bird.perchBlend > 0.06 && bird.perchBlend < 0.78
          ? (1.0 - bird.perchBlend) * 1.1
          : (!isPerching && Math.abs(yawRate) > 1.35 ? Math.min(0.55, Math.abs(yawRate) * 0.22) : 0);
        const targetLeg = isPerching ? Math.min(1.0, bird.perchBlend * 1.45) : targetFlare * 0.55;
        const targetGrip = bird.perchBlend > 0.68 ? 0.78 + 0.16 * Math.sin(nowMs * 0.0032 + idx) : 0.12;
        const targetBeak = nowMs < (bird.callUntil || 0) ? 0.38 * (0.5 + 0.5 * Math.sin(nowMs * 0.025)) : 0;
        const targetTail = isSwooping && bird.isLead ? 0.08 : Math.min(1.0, 0.24 + Math.abs(yawRate) * 0.22 + targetFlare * 0.55);

        const jointLerp = Math.min(1, clampedDt * 7.5);
        bird.wingFold += (targetFold - (bird.wingFold || 0)) * jointLerp;
        bird.flareBrake += (targetFlare - (bird.flareBrake || 0)) * jointLerp;
        bird.legExtend += (targetLeg - (bird.legExtend || 0)) * jointLerp;
        bird.talonGrip += (targetGrip - (bird.talonGrip || 0)) * jointLerp;
        bird.beakOpen += (targetBeak - (bird.beakOpen || 0)) * Math.min(1, clampedDt * 14);
        bird.tailSpread += (targetTail - (bird.tailSpread || 0.24)) * jointLerp;

        const wingFreqScale = idx === 2 ? 1.24 : idx === 1 ? 1.08 : 1.0;
        bird.flapPhase += clampedDt * (isPerching ? 2.0 : (5.4 + (speed / 120) * 1.9 + scrollEnergy * 2.5) * wingFreqScale);
      });

      for (let i = sonicRings.length - 1; i >= 0; i--) {
        const rg = sonicRings[i];
        rg.r += (rg.maxR - rg.r) * Math.min(1, clampedDt * 6.5);
        rg.life -= clampedDt * 1.75;
        if (rg.life <= 0) sonicRings.splice(i, 1);
      }

      for (let i = airMotes.length - 1; i >= 0; i--) {
        const m = airMotes[i];
        m.x += m.vx * clampedDt;
        m.y += m.vy * clampedDt;
        m.life -= clampedDt * 0.9;
        if (m.life <= 0) airMotes.splice(i, 1);
      }

      for (let i = featherShards.length - 1; i >= 0; i--) {
        const s = featherShards[i];
        s.x += s.vx * clampedDt;
        s.y += s.vy * clampedDt;
        s.vy += 28 * clampedDt;
        s.rot += s.spin * clampedDt;
        s.tiltPhase += clampedDt * 8.5;
        s.life -= s.decay * clampedDt;
        if (s.life <= 0) featherShards.splice(i, 1);
      }
    }

    let hadBackGl = false;
    let hadFrontGl = false;
    let frontNeedsInitClear = true;
    let hadBack2d = false;

    function drawFrame(nowMs) {
      const backBirds = [];
      const frontBirds = [];
      for (let i = 0; i < birds.length; i++) {
        if ((birds[i].z || 0) < 0) backBirds.push(birds[i]);
        else frontBirds.push(birds[i]);
      }

      if (glRenderer) {
        const backRings = sonicRings.filter((r) => (r.z || 0) < 0);
        const frontRings = sonicRings.filter((r) => (r.z || 0) >= 0);
        const backShards = featherShards.filter((s) => (s.z || 0) < 0);
        const frontShards = featherShards.filter((s) => (s.z || 0) >= 0);
        const backMotes = airMotes.filter((m) => (m.z || 0) < 0);
        const frontMotes = airMotes.filter((m) => (m.z || 0) >= 0);

        if (glBackRenderer) {
          if (backBirds.length || backRings.length || backShards.length || backMotes.length) {
            glBackRenderer.render({
              viewW,
              viewH,
              nowMs,
              swoopBoostUntil,
              helixUntil,
              hoverAccentRgb,
              pointer,
              palette,
              birds: backBirds,
              sonicRings: backRings,
              featherShards: backShards,
              airMotes: backMotes
            });
            hadBackGl = true;
          } else if (hadBackGl) {
            glBackRenderer.clear();
            hadBackGl = false;
          }
        }

        const hasFrontContent = frontBirds.length || frontRings.length || frontShards.length || frontMotes.length || !glBackRenderer;
        if (hasFrontContent) {
          glRenderer.render({
            viewW,
            viewH,
            nowMs,
            swoopBoostUntil,
            helixUntil,
            hoverAccentRgb,
            pointer,
            palette,
            birds: glBackRenderer ? frontBirds : birds,
            sonicRings: glBackRenderer ? frontRings : sonicRings,
            featherShards: glBackRenderer ? frontShards : featherShards,
            airMotes: glBackRenderer ? frontMotes : airMotes
          });
          hadFrontGl = true;
          frontNeedsInitClear = false;
        } else if (hadFrontGl || frontNeedsInitClear) {
          glRenderer.clear();
          hadFrontGl = false;
          frontNeedsInitClear = false;
        }

        for (let i = 0; i < birds.length; i++) {
          const b = birds[i];
          if (b._tips3D && !prefersReduced) {
            b.leftTrail3D.push(b._tips3D.left);
            b.rightTrail3D.push(b._tips3D.right);
            const maxLen = b.isLead ? 24 : 14;
            if (b.leftTrail3D.length > maxLen) b.leftTrail3D.shift();
            if (b.rightTrail3D.length > maxLen) b.rightTrail3D.shift();
            if (airMotes.length < 48 && (Math.abs(b.bankRoll) > 0.42 || nowMs < swoopBoostUntil || nowMs < helixUntil || nowMs < crossPassUntil || (b.isLead && Math.sin(b.flapPhase * 2.3) > 0.85))) {
              const tip = Math.sin(b.flapPhase) >= 0 ? b._tips3D.left : b._tips3D.right;
              const moteRgb = b.idx === 1 ? '10, 132, 255' : b.idx === 2 ? '139, 92, 246' : hoverAccentRgb;
              airMotes.push({
                x: tip.wx + viewW * 0.5,
                y: viewH * 0.5 - tip.wy,
                z: tip.wz,
                vx: -b.vx * 0.09,
                vy: -16 - Math.abs(b.vy) * 0.05,
                r: b.isLead ? 1.95 : 1.45,
                rgb: moteRgb,
                life: 0.95
              });
            }
          }
        }
        return;
      }

      if (ctxBack && (backBirds.length || hadBack2d)) {
        ctx = ctxBack;
        if (typeof ctx.setTransform === 'function') ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, viewW, viewH);
        for (let i = backBirds.length - 1; i >= 0; i--) {
          const b = backBirds[i];
          drawTwinVortexTrails(b);
          const tips = draw3DRavn(b, nowMs);
          if (tips && tips.leftTip2D && tips.rightTip2D && !prefersReduced) {
            b.leftTrail.push({ x: tips.leftTip2D.x, y: tips.leftTip2D.y });
            b.rightTrail.push({ x: tips.rightTip2D.x, y: tips.rightTip2D.y });
            const maxLen = b.isLead ? 22 : 13;
            if (b.leftTrail.length > maxLen) b.leftTrail.shift();
            if (b.rightTrail.length > maxLen) b.rightTrail.shift();
          }
        }
        hadBack2d = backBirds.length > 0;
      }

      ctx = ctxFront;
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      ctx.clearRect(0, 0, viewW, viewH);

      const frontDrawList = ctxBack ? frontBirds : birds;
      for (let i = frontDrawList.length - 1; i >= 0; i--) {
        const b = frontDrawList[i];
        drawTwinVortexTrails(b);
        const tips = draw3DRavn(b, nowMs);
        if (tips && tips.leftTip2D && tips.rightTip2D && !prefersReduced) {
          b.leftTrail.push({ x: tips.leftTip2D.x, y: tips.leftTip2D.y });
          b.rightTrail.push({ x: tips.rightTip2D.x, y: tips.rightTip2D.y });
          const maxLen = b.isLead ? 22 : 13;
          if (b.leftTrail.length > maxLen) b.leftTrail.shift();
          if (b.rightTrail.length > maxLen) b.rightTrail.shift();
          if (b.isLead && airMotes.length < 32 && Math.sin(b.flapPhase * 2.3) > 0.88) {
            airMotes.push({
              x: tips.leftTip2D.x,
              y: tips.leftTip2D.y,
              vx: -b.vx * 0.08,
              vy: -14 - Math.abs(b.vy) * 0.05,
              r: 1.5,
              rgb: hoverAccentRgb,
              life: 0.95
            });
          }
        }
      }
      drawSonicRingsAndFeathers();
    }

    if (prefersReduced) {
      reducedDrawReady = true;
      birds[0].x = Math.max(120, viewW * 0.84);
      birds[0].y = 144;
      birds[0].z = 55;
      birds[0].vx = -40;
      birds[0].yaw = Math.PI - 0.35;
      birds[0].bankRoll = 0.22;
      birds[0].flapPhase = 0.35;
      birds[1].x = Math.max(90, viewW * 0.16);
      birds[1].y = 185;
      birds[1].z = -95;
      birds[1].vx = 40;
      birds[1].yaw = -0.35;
      birds[2].x = Math.max(100, viewW * 0.52);
      birds[2].y = 110;
      birds[2].z = -175;
      birds[2].vx = 35;
      birds[2].yaw = 0.48;
      birds[2].bankRoll = -0.25;
      drawFrame(0);
      return;
    }

    let birdRaf = 0;
    let lastTs = 0;

    function loop(ts) {
      if (document.hidden) {
        birdRaf = 0;
        return;
      }
      const dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
      lastTs = ts;
      updatePhysics(dt, ts);
      drawFrame(ts);
      birdRaf = requestAnimationFrame(loop);
    }

    if (typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && birdRaf) {
          cancelAnimationFrame(birdRaf);
          birdRaf = 0;
        } else if (!document.hidden && !birdRaf) {
          lastTs = 0;
          birdRaf = requestAnimationFrame(loop);
        }
      });
    }

    birdRaf = requestAnimationFrame(loop);
  }


  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
