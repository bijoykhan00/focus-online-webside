/* Focus Online: site script. Loaded with defer; no inline JS anywhere (strict CSP). */
(() => {
  'use strict';

  const root = document.documentElement;
  root.classList.add('js');

  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mqFine = window.matchMedia('(hover: hover) and (pointer: fine)');
  let reduce = mqReduce.matches;

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  /* ===== Footer year ===== */
  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  /* ===== Toast (accessible replacement for alert) ===== */
  const toastEl = document.querySelector('.toast');
  let toastTimer = 0;
  function toast(message) {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    // Clear first so a repeated message is announced again by screen readers.
    toastEl.textContent = '';
    toastEl.classList.remove('is-visible');
    requestAnimationFrame(() => {
      toastEl.textContent = message;
      toastEl.classList.add('is-visible');
      toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 6000);
    });
  }

  /* ===== Custom cursor: fine pointers only, never under reduced motion ===== */
  function initCursor() {
    const dot = document.querySelector('.cursor-dot');
    const ring = document.querySelector('.cursor-ring');
    if (!dot || !ring || reduce || !mqFine.matches) return;
    root.classList.add('has-cursor');

    let mx = 0, my = 0, rx = 0, ry = 0, raf = 0, inside = false;
    const follow = () => {
      rx += (mx - rx) * 0.2;
      ry += (my - ry) * 0.2;
      ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
      raf = Math.abs(mx - rx) + Math.abs(my - ry) > 0.3 ? requestAnimationFrame(follow) : 0;
    };
    window.addEventListener('mousemove', (e) => {
      mx = e.clientX; my = e.clientY;
      dot.style.transform = `translate3d(${mx}px,${my}px,0)`;
      if (!inside) { inside = true; rx = mx; ry = my; root.classList.add('cursor-in'); }
      if (!raf) raf = requestAnimationFrame(follow);
    }, { passive: true });
    root.addEventListener('mouseleave', () => { inside = false; root.classList.remove('cursor-in'); });
    // Hover state on links and buttons only, not whole cards.
    document.addEventListener('mouseover', (e) => {
      const on = !!(e.target instanceof Element && e.target.closest('a, button'));
      dot.classList.toggle('active', on);
      ring.classList.toggle('active', on);
    });
  }

  /* ===== Particle background: DPR-aware, paused offscreen / hidden tab, debounced resize ===== */
  function initParticles() {
    const canvas = document.querySelector('.hero-particles');
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, parts = [], rafId = 0, onScreen = true;

    function seed() {
      const count = w < 600 ? 25 : 60;
      parts = Array.from({ length: count }, () => ({
        x: Math.random() * w, y: Math.random() * h,
        r: Math.random() * 2 + 0.6,
        vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.5) * 0.3,
      }));
    }
    function size() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const nw = canvas.clientWidth, nh = canvas.clientHeight;
      const reseed = nw !== w; // mobile URL bar only changes height: keep the particles
      w = nw; h = nh;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reseed || !parts.length) seed();
      draw();
    }
    function draw() {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(6,182,212,0.55)';
      for (const p of parts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const shouldRun = () => onScreen && !document.hidden && !reduce;
    function step() {
      rafId = 0;
      if (!shouldRun()) return;
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;
      }
      draw();
      rafId = requestAnimationFrame(step);
    }
    const update = () => { if (shouldRun() && !rafId) rafId = requestAnimationFrame(step); };

    new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; update(); }).observe(canvas);
    document.addEventListener('visibilitychange', update);
    let t = 0;
    window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(size, 150); });
    size();
    update();
    return { update };
  }

  /* ===== Scroll frame scheduler: one rAF per scroll burst, shared by every scroll reader ===== */
  const scrollReaders = [];
  let scrollQueued = false;
  function runScrollReaders() {
    scrollQueued = false;
    const y = window.scrollY;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    for (const fn of scrollReaders) fn(y, max);
  }
  const queueScroll = () => { if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(runScrollReaders); } };
  window.addEventListener('scroll', queueScroll, { passive: true });
  window.addEventListener('resize', queueScroll);

  /* ===== Navigation: rail on desktop, off-canvas drawer below 1024px ===== */
  function initNav() {
    const nav = document.getElementById('siteNav');
    const toggle = document.querySelector('.nav-toggle');
    const closeBtn = nav && nav.querySelector('.nav-close');
    const overlay = document.querySelector('.nav-overlay');
    if (!nav || !toggle || !closeBtn || !overlay) return;
    const mqDesktop = window.matchMedia('(min-width: 1024px)');
    let open = false;

    const focusables = () => [...nav.querySelectorAll('a[href], button:not([disabled])')]
      .filter((el) => el.getClientRects().length > 0);

    function setOpen(next, returnFocus = true) {
      if (next === open) return;
      open = next;
      nav.classList.toggle('is-open', open);
      overlay.classList.toggle('is-open', open);
      root.classList.toggle('nav-locked', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (open) {
        const first = nav.querySelector('.nav-list a[aria-current]') || focusables()[0];
        if (first) first.focus({ preventScroll: true });
      } else if (returnFocus) {
        toggle.focus({ preventScroll: true });
      }
    }

    toggle.addEventListener('click', () => setOpen(!open));
    closeBtn.addEventListener('click', () => setOpen(false));
    overlay.addEventListener('click', () => setOpen(false));
    // Link click closes the drawer before the browser follows the anchor (scroll lock is already released).
    nav.addEventListener('click', (e) => {
      if (open && e.target instanceof Element && e.target.closest('a[href]')) setOpen(false, false);
    });
    document.addEventListener('keydown', (e) => {
      if (!open) return;
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false); return; }
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (!nav.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    mqDesktop.addEventListener('change', (e) => { if (e.matches) setOpen(false, false); });

    // Active section: whichever section crosses the middle of the viewport.
    const links = [...nav.querySelectorAll('.nav-list a')];
    const byId = new Map(links.map((a) => [a.hash.slice(1), a]));
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        links.forEach((a) => a.removeAttribute('aria-current'));
        const a = byId.get(entry.target.id);
        if (a) a.setAttribute('aria-current', 'location');
      }
    }, { rootMargin: '-45% 0px -54% 0px' });
    byId.forEach((_, id) => { const s = document.getElementById(id); if (s) io.observe(s); });

    // Progress: rail line (desktop) and header bar (mobile). transform only.
    const railFill = nav.querySelector('.nav-line-fill');
    const bar = document.querySelector('.scroll-progress span');
    scrollReaders.push((y, max) => {
      const p = clamp(y / max);
      if (railFill) railFill.style.transform = `scaleY(${p})`;
      if (bar) bar.style.transform = `scaleX(${p})`;
    });
  }

  /* ===== Payment buttons (hardened in a later step) ===== */
  function initPayments() {
    document.querySelectorAll('.pay-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/payment/bkash/init', { method: 'POST' });
          toast(res.ok ? 'Redirecting you to bKash…' : 'Online payment will be available soon.');
        } catch {
          toast('Online payment will be available soon.');
        }
      });
    });
  }

  initCursor();
  const particles = initParticles();
  initNav();
  initPayments();
  runScrollReaders();

  mqReduce.addEventListener('change', () => {
    reduce = mqReduce.matches;
    if (particles) particles.update();
  });
})();
