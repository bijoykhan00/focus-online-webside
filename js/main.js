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
  initPayments();

  mqReduce.addEventListener('change', () => {
    reduce = mqReduce.matches;
    if (particles) particles.update();
  });
})();
