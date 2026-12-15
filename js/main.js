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
    // First measure in the next frame, after the browser's own first layout: no forced reflow during start-up.
    requestAnimationFrame(() => { size(); update(); });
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

  /* ===== Hero scene: the logo cube =====
     Idle: the cube spins and bobs. Desktop (>=1024px): scrolling through the pinned hero slows it, turns its
     front face to the viewer and docks it into the rail tile; scrolling back up flies it home.
     Mobile: the cube stays in the hero and drifts back in depth (no dock: it would get too small to see).
     All writes are transform/opacity. One rAF loop, which sleeps when the hero is offscreen and still. */
  function initScene() {
    const hero = document.getElementById('home');
    const anchor = hero && hero.querySelector('.cube-anchor');
    const mover = hero && hero.querySelector('.cube-mover');
    const cube = hero && hero.querySelector('.cube');
    const text = hero && hero.querySelector('.hero-text');
    const canvas = hero && hero.querySelector('.hero-particles');
    const tile = document.querySelector('.nav-tile');
    const tileImg = tile && tile.querySelector('img');
    if (!hero || !anchor || !mover || !cube || !text) return { refresh() {} };

    const mqDesktop = window.matchMedia('(min-width: 1024px)');
    const PERSPECTIVE = 1200;     // must match .cube-mover perspective
    const SPIN = 26;              // deg per second when idle (about one turn in 14s, like the original)
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // in-out: the dock uses the whole hold

    let spin = -30, last = performance.now(), lastY = window.scrollY;
    let rafId = 0, heroOnScreen = true, lifted = false;

    function clearStyles() {
      for (const el of [mover, cube, text, canvas, tileImg]) if (el) { el.style.transform = ''; el.style.opacity = ''; }
      lifted = false;
      hero.classList.remove('is-lifted');
    }

    function frame(now) {
      rafId = 0;
      if (reduce) { clearStyles(); return; }
      const dt = Math.min(0.064, (now - last) / 1000);
      last = now;
      const y = window.scrollY, vh = window.innerHeight;
      const dy = y - lastY;
      lastY = y;
      const desktop = mqDesktop.matches && !!tile;
      // Reads first (layout), writes after: no forced style recalculation mid-frame.
      const a = anchor.getBoundingClientRect();   // untransformed parent: true layout position
      const t = desktop ? tile.getBoundingClientRect() : null;
      // k: progress through the hero. Desktop = through the pinned travel; mobile = hero height.
      const travel = desktop ? Math.max(1, hero.offsetHeight - vh) : Math.max(1, hero.offsetHeight);
      const k = clamp(y / travel);
      const e = desktop ? ease(clamp(k / 0.9)) : 0;

      // Spin: idle speed fades out as the dock progresses; scrolling adds a little turn of its own.
      spin += (dt * SPIN + dy * 0.12) * (1 - e);
      if (e > 0) {
        const front = Math.round(spin / 360) * 360;           // nearest logo-forward angle
        spin += (front - spin) * Math.min(1, dt * 9 * e);     // pulled home harder as it docks
      }
      const bob = Math.sin(now / 2000) * 12 * (1 - e);
      // Always looking a little down onto the cube, so the top face and its cyan edges stay in view while it spins.
      const tilt = (-20 + Math.sin(now / 2600) * 6) * (1 - e);
      cube.style.transform = `translate3d(0,${bob.toFixed(2)}px,0) rotateX(${tilt.toFixed(2)}deg) rotateY(${spin.toFixed(2)}deg)`;

      if (desktop) {
        const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
        const tx = t.left + t.width / 2, ty = t.top + t.height / 2;
        // The front face is magnified by perspective; scale so it lands exactly on the tile.
        const mag = PERSPECTIVE / (PERSPECTIVE - a.width / 2);
        const s = 1 + (t.width / (a.width * mag) - 1) * e;
        mover.style.transform = `translate3d(${((tx - ax) * e).toFixed(2)}px,${((ty - ay) * e).toFixed(2)}px,0) scale(${s.toFixed(4)})`;
        const hand = clamp((e - 0.9) / 0.1);           // last 10%: cube hands over to the tile
        mover.style.opacity = String(1 - hand);
        const lift = e > 0.001 && hand < 1;            // above header/rail only while in flight
        if (lift !== lifted) { lifted = lift; hero.classList.toggle('is-lifted', lift); }
        if (tileImg) tileImg.style.opacity = String(0.28 + 0.72 * hand); // ghost logo until the cube lands
        // The text stays readable through the hold and simply scrolls away after it: no empty screen.
        text.style.transform = `translate3d(0,${(-36 * k).toFixed(2)}px,0)`;
        text.style.opacity = String(1 - 0.2 * k);
        if (canvas) canvas.style.transform = `translate3d(0,${(-40 * k).toFixed(2)}px,0)`;
      } else {
        if (lifted) { lifted = false; hero.classList.remove('is-lifted'); }
        // Three planes at three rates: particles (far) lag most, the cube lags less, the text leads.
        // Small lag + shrink so the cube recedes without ever sliding into the headline.
        mover.style.transform = `translate3d(0,${(k * vh * 0.12).toFixed(2)}px,0) scale(${(1 - 0.18 * k).toFixed(4)})`;
        mover.style.opacity = String(1 - 0.85 * clamp((k - 0.45) / 0.55));
        if (tileImg) tileImg.style.opacity = '';
        text.style.transform = `translate3d(0,${(-k * vh * 0.05).toFixed(2)}px,0)`;
        text.style.opacity = String(1 - clamp((k - 0.25) / 0.5));
        if (canvas) canvas.style.transform = `translate3d(0,${(k * vh * 0.45).toFixed(2)}px,0)`;
      }

      // Keep running while the idle spin is visible or the dock is still settling.
      const settling = desktop && e > 0 && Math.abs(spin - Math.round(spin / 360) * 360) > 0.05;
      if ((heroOnScreen && !document.hidden) || settling) rafId = requestAnimationFrame(frame);
    }

    const kick = () => { if (!rafId) { last = performance.now(); rafId = requestAnimationFrame(frame); } };
    new IntersectionObserver(([entry]) => { heroOnScreen = entry.isIntersecting; kick(); }).observe(hero);
    document.addEventListener('visibilitychange', kick);
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick);
    mqDesktop.addEventListener('change', kick);
    if (!reduce) kick();
    return { refresh: () => { if (reduce) clearStyles(); else kick(); } };
  }

  /* ===== Reveals: once per element, staggered, never re-hidden on scroll-up ===== */
  function initReveals() {
    // Pricing fans out from the middle of each row of four: each card knows its distance from that centre.
    document.querySelectorAll('[data-fan]').forEach((grid) => {
      grid.querySelectorAll(':scope > .reveal--fan').forEach((el, i) => {
        const off = (i % 4) - 1.5;
        el.style.setProperty('--off', String(off));
        el.style.setProperty('--d', `${Math.abs(off) * 90}ms`);
      });
    });
    document.querySelectorAll('[data-stagger]').forEach((group) => {
      const step = parseInt(group.dataset.stagger, 10) || 80;
      const start = parseInt(group.dataset.staggerStart, 10) || 0;
      [...group.querySelectorAll(':scope > .reveal')].forEach((el, i) => el.style.setProperty('--d', `${start + i * step}ms`));
    });
    const els = [...document.querySelectorAll('.reveal')];
    const done = (el) => {
      el.classList.add('is-in');
      // Once finished, drop the reveal classes so hover transitions are snappy again.
      const delay = parseInt(el.style.getPropertyValue('--d'), 10) || 0;
      setTimeout(() => {
        el.classList.remove('is-in');
        [...el.classList].filter((c) => c.startsWith('reveal')).forEach((c) => el.classList.remove(c));
      }, delay + 1200);
    };
    if (reduce || !('IntersectionObserver' in window)) { els.forEach(done); return; }
    // Ripple grids (Team): the cards that arrive together spread out from the first of them,
    // one step per row + column, so the wave starts on screen instead of waiting on rows above.
    function ripple(batch) {
      const groups = new Map();
      for (const el of batch) {
        const grid = el.parentElement;
        if (grid && grid.hasAttribute('data-ripple')) groups.set(grid, [...(groups.get(grid) || []), el]);
      }
      groups.forEach((cards, grid) => {
        const step = parseInt(grid.dataset.ripple, 10) || 80;
        // Row and column from layout (offsetTop ignores the reveal transform), so centred rows work too.
        const kids = [...grid.children];
        const tops = [...new Set(kids.map((k) => k.offsetTop))];
        const dist = cards.map((el) => tops.indexOf(el.offsetTop) + kids.filter((k) => k.offsetTop === el.offsetTop).indexOf(el));
        const first = Math.min(...dist);
        cards.forEach((el, k) => el.style.setProperty('--d', `${(dist[k] - first) * step}ms`));
      });
    }
    const io = new IntersectionObserver((entries) => {
      const batch = entries.filter((entry) => entry.isIntersecting).map((entry) => entry.target);
      ripple(batch);
      for (const el of batch) {
        io.unobserve(el);
        done(el);
      }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.15 });
    els.forEach((el) => io.observe(el));
  }

  /* ===== Speed Test gauge (decorative): start the sweep when it is reached, pause it off screen ===== */
  function initGauge() {
    const gauge = document.querySelector('.gauge');
    if (!gauge || reduce || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) gauge.classList.add('is-live');
      gauge.classList.toggle('is-paused', !entry.isIntersecting);
    }, { threshold: 0.35 }).observe(gauge);
  }

  /* ===== Back to top: appears after the hero, ring fills with progress, cinematic eased return ===== */
  function initToTop() {
    const btn = document.querySelector('.to-top');
    const hero = document.getElementById('home');
    if (!btn || !hero) return;
    const ringR = btn.querySelector('.ring-r i');
    const ringL = btn.querySelector('.ring-l i');
    let shown = false;

    scrollReaders.push((y, max) => {
      const show = y > hero.offsetHeight * 0.6;
      if (show !== shown) { shown = show; btn.classList.toggle('is-visible', show); }
      const p = clamp(y / max);
      // Right half fills 0..50%, left half 50..100%. Base rotation 45deg hides each arc in its own half.
      if (ringR) ringR.style.transform = `rotate(${45 + Math.min(p, 0.5) * 360}deg)`;
      if (ringL) ringL.style.transform = `rotate(${45 + Math.max(0, p - 0.5) * 360}deg)`;
    });

    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    let anim = 0;

    function landHome() {
      const main = document.getElementById('main');
      if (main) main.focus({ preventScroll: true }); // keyboard users continue from the top
    }

    btn.addEventListener('click', () => {
      if (reduce) {
        root.style.scrollBehavior = 'auto';
        window.scrollTo(0, 0);
        root.style.scrollBehavior = '';
        landHome();
        return;
      }
      cancelAnimationFrame(anim);
      const from = window.scrollY;
      if (from <= 0) return;
      const dur = clamp(900 + from / window.innerHeight * 120, 1000, 1500);
      const t0 = performance.now();
      const stop = () => { cancelAnimationFrame(anim); anim = 0; cleanup(); };
      const events = ['wheel', 'touchstart', 'keydown'];
      const cleanup = () => { events.forEach((ev) => window.removeEventListener(ev, stop)); root.style.scrollBehavior = ''; };
      // The visitor can take over at any time: wheel, touch or a key stops the return.
      events.forEach((ev) => window.addEventListener(ev, stop, { passive: true }));
      root.style.scrollBehavior = 'auto'; // CSS smooth scrolling would fight the per-frame scrollTo
      const step = (now) => {
        const t = clamp((now - t0) / dur);
        window.scrollTo(0, Math.round(from * (1 - easeInOut(t))));
        if (t < 1) anim = requestAnimationFrame(step);
        else { anim = 0; cleanup(); landHome(); }
      };
      anim = requestAnimationFrame(step);
    });
  }

  /* ===== Payments: bKash and Nagad =====
     The frontend only ASKS the server to create a payment. Amount, invoice and all keys live on the server.
     Success is never shown here: it is only real after the server verifies the payment with bKash/Nagad. */
  const PAYMENT = {
    bkash: { name: 'bKash', endpoint: '/api/payment/bkash/init', hosts: ['bka.sh', 'bkash.com'] },
    nagad: { name: 'Nagad', endpoint: '/api/payment/nagad/init', hosts: ['mynagad.com'] },
  };
  const MSG_SOON = 'Online payment will be available soon.';
  const MSG_FAILED = 'We could not start the payment. Please try again later.';
  const MSG_TIMEOUT = 'The payment service is not responding. Please try again.';
  const TIMEOUT_MS = 15000;

  // Only follow https links to the provider's own domain (or a subdomain of it). Stops open redirects.
  function safeProviderUrl(value, hosts) {
    if (typeof value !== 'string' || value.length > 2048) return null;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    return hosts.some((d) => host === d || host.endsWith('.' + d)) ? url : null;
  }

  function initPayments() {
    const buttons = [...document.querySelectorAll('.pay-btn[data-provider]')];
    let busy = false; // one payment request at a time, across both buttons

    function setBusy(active, on) {
      busy = on;
      for (const b of buttons) {
        b.setAttribute('aria-disabled', String(on));
        const label = b.querySelector('.pay-label');
        if (!label.dataset.text) label.dataset.text = label.textContent;
        if (on && b === active) { b.setAttribute('aria-busy', 'true'); label.textContent = 'Connecting…'; }
        else { b.removeAttribute('aria-busy'); label.textContent = label.dataset.text; }
      }
      if (!on) buttons.forEach((b) => b.removeAttribute('aria-disabled'));
    }

    async function start(btn) {
      const cfg = PAYMENT[btn.dataset.provider];
      if (!cfg || busy) return;
      setBusy(btn, true);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      let leaving = false;
      try {
        const res = await fetch(cfg.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          body: '{}', // nothing chosen by the browser: the server decides amount and invoice
          signal: ctrl.signal,
        });
        // No backend (e.g. GitHub Pages answers 404/405) or not configured yet.
        if ([404, 405, 501].includes(res.status)) { toast(MSG_SOON); return; }
        if (!res.ok) { toast(MSG_FAILED); return; }
        if (!(res.headers.get('content-type') || '').includes('application/json')) { toast(MSG_SOON); return; }
        let data = null;
        try { data = await res.json(); } catch { /* invalid JSON handled below */ }
        const url = data && typeof data === 'object' ? safeProviderUrl(data.redirectUrl, cfg.hosts) : null;
        if (!url) { toast(MSG_FAILED); return; }
        leaving = true;
        toast(`Taking you to ${cfg.name} to complete the payment…`);
        window.location.assign(url.href);
      } catch (err) {
        toast(err && err.name === 'AbortError' ? MSG_TIMEOUT : MSG_SOON);
      } finally {
        clearTimeout(timer);
        if (!leaving) setBusy(btn, false);
      }
    }

    buttons.forEach((btn) => btn.addEventListener('click', () => start(btn)));
  }

  /* ===== Coverage map: a tilted 3D ground plane with real OSM positions (js/coverage-data.js) =====
     No network, no library: the plane is a canvas drawn once and tilted with CSS perspective.
     Pins and labels sit in a flat overlay, placed with the same projection maths as the CSS transform,
     so the labels stay upright and sharp. Text only ever goes in through textContent. */
  function initCoverageMap() {
    const wrap = document.getElementById('coverageMap');
    if (!wrap) return null;
    const data = window.FOCUS_COVERAGE;
    const stage = wrap.querySelector('.cmap-stage');
    const plane = wrap.querySelector('.cmap-plane');
    const marks = wrap.querySelector('.cmap-marks');
    const pinList = wrap.querySelector('.cmap-pins');
    const pop = wrap.querySelector('.cmap-pop');
    if (!data || !Array.isArray(data.areas) || !data.areas.length || !stage || !plane || !marks || !pinList || !pop) {
      wrap.hidden = true;
      return null;
    }
    const popTitle = pop.querySelector('.cmap-pop-title');
    const popSub = pop.querySelector('.cmap-pop-sub');
    const popBody = pop.querySelector('.cmap-pop-body');
    const popClose = pop.querySelector('.cmap-pop-close');

    const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
    const plural = (n) => `${n} zone${n === 1 ? '' : 's'}`;
    const RAD = Math.PI / 180;
    const avg = (arr) => arr.reduce((s, v) => s + v, 0) / arr.length;

    // Flat local projection in km around the centre of the pins (metre-accurate at this ~4 km scale).
    const lats = data.areas.map((a) => a.lat), lons = data.areas.map((a) => a.lon);
    const latC = (Math.min(...lats) + Math.max(...lats)) / 2, lonC = (Math.min(...lons) + Math.max(...lons)) / 2;
    const KX = 111.32 * Math.cos(latC * RAD), KY = 110.57;
    const toKm = (lat, lon) => [(lon - lonC) * KX, (latC - lat) * KY];
    const areas = data.areas.map((a) => {
      const [kx, ky] = toKm(a.lat, a.lon);
      return { name: a.name, zones: a.zones, keys: a.zones.map(norm), kx, ky, x: 0, y: 0, dot: null };
    });
    const PAD = 0.32; // km of room around the outermost pins
    const halfW = Math.max(...areas.map((a) => Math.abs(a.kx))) + PAD;
    const halfH = Math.max(...areas.map((a) => Math.abs(a.ky))) + PAD;

    const REST_T = reduce ? 0 : 52, REST_S = reduce ? 0 : -8; // reduced motion: a flat map
    const view = { w: 0, h: 0, S: 1, P: 1000, dx: 0, dy: 0 };
    const cur = { t: REST_T, s: REST_S, lift: 0 };
    let groups = [];
    let lastFilter = '';

    // Same order as the CSS transform list: rotateZ, then rotateX, then perspective (translate is added after).
    function project(px, py, t, s) {
      const cs = Math.cos(s * RAD), ss = Math.sin(s * RAD), ct = Math.cos(t * RAD), st = Math.sin(t * RAD);
      const x1 = px * cs - py * ss, y1 = px * ss + py * cs;
      const f = view.P / (view.P - y1 * st);
      return [x1 * f, y1 * ct * f];
    }
    const screenAt = (a, t, s, lift) => {
      const [X, Y] = project(a.x, a.y, t, s);
      return [view.w / 2 + X + view.dx, view.h / 2 + Y + view.dy + lift];
    };

    // Scale (px per km) so the pin frame fills the stage, leaving room for labels.
    function fit() {
      const w = stage.clientWidth, h = stage.clientHeight;
      view.w = w; view.h = h; view.P = Math.max(w, h) * 1.8;
      const mx = Math.min(60, w * 0.09), mt = Math.min(56, h * 0.12), mb = Math.min(40, h * 0.09);
      const corners = [[-halfW, -halfH], [halfW, -halfH], [halfW, halfH], [-halfW, halfH]];
      const box = (S) => {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const [cx, cy] of corners) {
          const [X, Y] = project(cx * S, cy * S, REST_T, REST_S);
          x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
        }
        return { x0, x1, y0, y1 };
      };
      let lo = 1, hi = 4000;
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2, b = box(mid);
        if (b.x1 - b.x0 <= w - 2 * mx && b.y1 - b.y0 <= h - mt - mb) lo = mid; else hi = mid;
      }
      const b = box(lo);
      view.S = lo;
      view.dx = -(b.x0 + b.x1) / 2;
      view.dy = (mt - mb) / 2 - (b.y0 + b.y1) / 2;
      for (const a of areas) { a.x = a.kx * lo; a.y = a.ky * lo; }
    }

    // The ground: 250 m grid, the OSM thana outline and a ring under every pin, painted ONCE into a canvas.
    // A canvas is a single texture, so tilting it is pure compositing: nothing is repainted during the motion.
    function buildPlane() {
      const S = view.S, Lx = Math.round(view.w * 2), top = Math.round(view.h * 1.45), Ly = top + Math.round(view.h * 0.8);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cv = document.createElement('canvas');
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      cv.className = 'cmap-canvas';
      cv.width = Math.round(Lx * dpr);
      cv.height = Math.round(Ly * dpr);
      cv.style.width = `${Lx}px`;
      cv.style.height = `${Ly}px`;
      cv.style.left = `${-Lx / 2}px`; // the pins' centre sits on the plane's origin
      cv.style.top = `${-top}px`;
      ctx.setTransform(dpr, 0, 0, dpr, (Lx / 2) * dpr, top * dpr);
      const grid = (step, color, width) => {
        ctx.beginPath();
        for (let x = Math.ceil(-Lx / 2 / step) * step; x <= Lx / 2; x += step) { ctx.moveTo(x, -top); ctx.lineTo(x, Ly - top); }
        for (let y = Math.ceil(-top / step) * step; y <= Ly - top; y += step) { ctx.moveTo(-Lx / 2, y); ctx.lineTo(Lx / 2, y); }
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      };
      grid(0.25 * S, 'rgba(0,242,255,.13)', 1);
      grid(S, 'rgba(0,242,255,.28)', 1.2);
      const raw = data.outline && Array.isArray(data.outline.points) ? data.outline.points : [];
      if (raw.length > 2) {
        ctx.beginPath();
        raw.forEach(([lon, lat], i) => {
          const [kx, ky] = toKm(lat, lon);
          if (i) ctx.lineTo(kx * S, ky * S); else ctx.moveTo(kx * S, ky * S);
        });
        ctx.closePath();
        ctx.fillStyle = 'rgba(0,242,255,.05)';
        ctx.fill();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0,242,255,.16)';
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.setLineDash([7, 5]);
        ctx.strokeStyle = 'rgba(0,242,255,.75)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      for (const ar of areas) {
        ctx.beginPath();
        ctx.arc(ar.x, ar.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,242,255,.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,242,255,.6)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // plane-local position, so a test can check the dot against the browser's own plane matrix
        ar.dot.dataset.px = ar.x.toFixed(2);
        ar.dot.dataset.py = ar.y.toFixed(2);
      }
      plane.replaceChildren(cv);
    }

    for (const a of areas) {
      a.dot = document.createElement('span');
      a.dot.className = 'cmap-dot';
      a.dot.append(document.createElement('i'));
      marks.append(a.dot);
    }

    function buildPins() {
      pinList.replaceChildren();
      marks.querySelectorAll('.cmap-line').forEach((l) => l.remove());
      groups.forEach((g, gi) => {
        const names = g.members.map((i) => areas[i].name);
        g.count = g.members.reduce((n, i) => n + areas[i].zones.length, 0);
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cmap-pin' + (g.members.length > 1 ? ' is-stack' : '') + (g.compact ? ' is-compact' : '');
        btn.dataset.group = String(gi);
        btn.setAttribute('aria-expanded', 'false');
        btn.setAttribute('aria-controls', pop.id);
        const inner = document.createElement('span');
        inner.className = 'cmap-pin-in';
        // The button's name is its own visible text plus hidden words ("Oxyzen 6 zones"), so what a
        // voice-control user sees is what they can say (WCAG 2.5.3). Spaces between flex items do not render.
        const srText = (text) => { const s = document.createElement('span'); s.className = 'sr-only'; s.textContent = text; return s; };
        const rows = g.compact ? [{ name: names.join(' and '), n: g.count, hidden: true }] : g.members.map((i) => ({ name: areas[i].name, n: areas[i].zones.length }));
        for (const r of rows) {
          const row = document.createElement('span');
          row.className = 'cmap-row';
          if (r.hidden) row.append(srText(`${r.name} `));
          else {
            const nm = document.createElement('span');
            nm.className = 'cmap-name';
            nm.textContent = r.name;
            row.append(nm, ' ');
          }
          const ct = document.createElement('span');
          ct.className = 'cmap-count';
          ct.textContent = String(r.n);
          row.append(ct, srText(r.n === 1 ? ' zone' : ' zones'));
          inner.append(row, ' ');
        }
        btn.append(inner);
        li.append(btn);
        pinList.append(li);
        g.btn = btn; g.li = li; g.ox = 10; g.oy = -40;
        g.lines = g.members.map(() => {
          const line = document.createElement('span');
          line.className = 'cmap-line';
          marks.prepend(line);
          return line;
        });
      });
      groups.forEach((g) => { g.w = g.btn.offsetWidth; g.h = g.btn.offsetHeight; });
    }

    const overlaps = (a, b, m) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
    // Does the segment (x0,y0)-(x1,y1) pass through box b? (Liang-Barsky clip)
    function segHits(x0, y0, x1, y1, b) {
      let t0 = 0, t1 = 1;
      const dx = x1 - x0, dy = y1 - y0;
      for (const [p, q] of [[-dx, x0 - b.x], [dx, b.x + b.w - x0], [-dy, y0 - b.y], [dy, b.y + b.h - y0]]) {
        if (p === 0) { if (q < 0) return false; continue; }
        const r = q / p;
        if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
      }
      return t1 - t0 > 0.02;
    }
    const anchorOf = (g, pts) => [avg(g.members.map((i) => pts[i][0])), avg(g.members.map((i) => pts[i][1]))];

    // Do segments a and b cross? (strict, so touching end points do not count)
    function segCross([ax, ay, bx, by], [cx, cy, dx, dy]) {
      const o = (px, py, qx, qy, rx, ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
      return o(ax, ay, bx, by, cx, cy) * o(ax, ay, bx, by, dx, dy) < 0 && o(cx, cy, dx, dy, ax, ay) * o(cx, cy, dx, dy, bx, by) < 0;
    }

    // Label placement: every candidate spot around the pin is scored. Covering another label or any dot is
    // never allowed; a leader line crossing a label or another leader costs extra; short leaders win.
    // Two improvement rounds then re-place each label against all the others. Returns the unplaced groups.
    function place() {
      const pts = areas.map((a) => screenAt(a, REST_T, REST_S, 0));
      const blocked = pts.map(([x, y]) => ({ x: x - 8, y: y - 8, w: 16, h: 16 }));
      const ANG = [-90, -35, -145, 0, 180, 35, 145, 90, -60, -120, 60, 120];
      const RADII = [6, 16, 30, 48, 70, 96, 126];
      const spots = groups.map(() => null);
      const leaders = (g, box) => g.members.map((i) => {
        const [px, py] = pts[i];
        return [clamp(px, box.x, box.x + box.w), clamp(py, box.y, box.y + box.h), px, py];
      });
      function best(gi) {
        const g = groups[gi];
        const [ax, ay] = anchorOf(g, pts);
        let pick = null, pickCost = Infinity, fallback = null;
        for (const r of RADII) {
          for (const deg of ANG) {
            const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
            const box = { x: ax + c * (r + g.w / 2) - g.w / 2, y: ay + s * (r + g.h / 2) - g.h / 2, w: g.w, h: g.h };
            if (box.x < 6 || box.y < 6 || box.x + box.w > view.w - 6 || box.y + box.h > view.h - 6) continue;
            if (!fallback) fallback = box;
            if (spots.some((p, j) => j !== gi && p && overlaps(box, p, 6)) || blocked.some((o) => overlaps(box, o, 2))) continue;
            const mine = leaders(g, box);
            let cost = r;
            spots.forEach((p, j) => {
              if (j === gi || !p) return;
              const theirs = leaders(groups[j], p);
              for (const m of mine) {
                if (segHits(m[0], m[1], m[2], m[3], p)) cost += 90;
                for (const t of theirs) if (segCross(m, t)) cost += 45;
              }
              for (const t of theirs) if (segHits(t[0], t[1], t[2], t[3], box)) cost += 90;
            });
            if (cost < pickCost) { pickCost = cost; pick = box; }
          }
        }
        return pick || (g.force ? fallback : null);
      }
      const order = groups.map((_, i) => i).sort((p, q) => groups[q].count - groups[p].count || p - q);
      for (const gi of order) spots[gi] = best(gi);
      for (let round = 0; round < 2; round++) {
        for (const gi of order) {
          if (!spots[gi]) continue;
          const prev = spots[gi];
          spots[gi] = null;
          spots[gi] = best(gi) || prev;
        }
      }
      const failed = order.filter((gi) => !spots[gi]);
      groups.forEach((g, gi) => {
        if (!spots[gi]) return;
        const [ax, ay] = anchorOf(g, pts);
        g.ox = spots[gi].x - ax; g.oy = spots[gi].y - ay; // kept relative to the pin while the plane tilts
      });
      return { failed, pts };
    }

    // Crowded (small screens): first merge an unplaced label with a very close neighbour (stacked rows,
    // so it never grows wider), then shrink it to its count badge, and only then accept the best free spot.
    const MERGE_PX = 56;
    function layout() {
      groups = areas.map((_, i) => ({ members: [i] }));
      for (let pass = 0; pass < areas.length * 3; pass++) {
        buildPins();
        const { failed, pts } = place();
        if (!failed.length) break;
        const gi = failed[0], g = groups[gi];
        const [ax, ay] = anchorOf(g, pts);
        let best = -1, bestD = Infinity;
        groups.forEach((o, j) => {
          if (j === gi || o.compact) return;
          const [bx, by] = anchorOf(o, pts);
          const d = Math.hypot(bx - ax, by - ay);
          if (d < bestD) { bestD = d; best = j; }
        });
        if (!g.compact && best > -1 && bestD <= MERGE_PX) {
          groups[best].members = groups[best].members.concat(g.members).sort((p, q) => p - q);
          groups.splice(gi, 1);
        } else if (!g.compact) g.compact = true;
        else g.force = true;
      }
    }

    function render() {
      const { t, s, lift } = cur;
      plane.style.transform = `translate3d(${view.dx.toFixed(2)}px,${(view.dy + lift).toFixed(2)}px,0) perspective(${view.P.toFixed(1)}px) rotateX(${t.toFixed(3)}deg) rotateZ(${s.toFixed(3)}deg)`;
      // Pins stay invisible until the plane has landed, so park them at the rest pose: never stacked on each other.
      const pts = revealed ? areas.map((a) => screenAt(a, t, s, lift)) : areas.map((a) => screenAt(a, REST_T, REST_S, 0));
      areas.forEach((a, i) => { a.dot.style.transform = `translate3d(${pts[i][0].toFixed(2)}px,${pts[i][1].toFixed(2)}px,0)`; });
      for (const g of groups) {
        const [ax, ay] = anchorOf(g, pts);
        g.lx = ax + g.ox; g.ly = ay + g.oy;
        g.li.style.transform = `translate3d(${g.lx.toFixed(2)}px,${g.ly.toFixed(2)}px,0)`;
        g.members.forEach((i, k) => {
          const [px, py] = pts[i];
          const ex = clamp(px, g.lx + 6, g.lx + g.w - 6), ey = clamp(py, g.ly + 4, g.ly + g.h - 4);
          let len = Math.hypot(px - ex, py - ey);
          if (len < 5) len = 0;
          g.lines[k].style.transform = `translate3d(${ex.toFixed(2)}px,${ey.toFixed(2)}px,0) rotate(${Math.atan2(py - ey, px - ex).toFixed(4)}rad) scaleX(${len.toFixed(2)})`;
        });
      }
    }

    // ---- Search link + zone-card link ----
    function filter(q) {
      lastFilter = q;
      const key = norm(q);
      const hits = areas.map((a) => !!key && a.keys.some((z) => z.includes(key)));
      const any = hits.some(Boolean);
      areas.forEach((a, i) => {
        a.dot.classList.toggle('is-match', hits[i]);
        a.dot.classList.toggle('is-dim', any && !hits[i]);
      });
      for (const g of groups) {
        const m = g.members.some((i) => hits[i]);
        g.btn.classList.toggle('is-match', m);
        g.btn.classList.toggle('is-dim', any && !m);
      }
    }
    const areaOf = (text) => { const k = norm(text); return areas.findIndex((a) => a.keys.includes(k)); };
    let flashTimer = 0;
    function flash(text) {
      const i = areaOf(text);
      if (i < 0) return false;
      const g = groups.find((gr) => gr.members.includes(i));
      const els = [areas[i].dot, g && g.btn].filter(Boolean);
      wrap.querySelectorAll('.is-flash').forEach((el) => el.classList.remove('is-flash'));
      els.forEach((el) => { void el.offsetWidth; el.classList.add('is-flash'); });
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => els.forEach((el) => el.classList.remove('is-flash')), 2000);
      const r = stage.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) stage.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
      return true;
    }

    // ---- Popup: a small non-modal dialog listing every zone of the area ----
    let openGroup = -1;
    function closePop(returnFocus) {
      if (openGroup < 0) return;
      const g = groups[openGroup];
      openGroup = -1;
      pop.hidden = true;
      if (!g) return;
      g.btn.setAttribute('aria-expanded', 'false');
      g.btn.classList.remove('is-open');
      if (returnFocus) g.btn.focus();
    }
    function openPop(gi) {
      const g = groups[gi];
      if (!g) return;
      closePop(false);
      openGroup = gi;
      popTitle.textContent = g.members.map((i) => areas[i].name).join(' · ');
      popSub.textContent = plural(g.count);
      popBody.replaceChildren();
      for (const i of g.members) {
        if (g.members.length > 1) {
          const h = document.createElement('p');
          h.className = 'cmap-pop-area';
          h.textContent = areas[i].name;
          popBody.append(h);
        }
        const ul = document.createElement('ul');
        ul.className = 'cmap-pop-list';
        for (const z of areas[i].zones) {
          const li = document.createElement('li');
          li.textContent = z;
          ul.append(li);
        }
        popBody.append(ul);
      }
      pop.hidden = false;
      g.btn.setAttribute('aria-expanded', 'true');
      g.btn.classList.add('is-open');
      const pw = pop.offsetWidth, ph = pop.offsetHeight;
      const x = clamp(g.lx + g.w / 2 - pw / 2, 8, Math.max(8, view.w - pw - 8));
      let y = g.ly + g.h + 10;
      if (y + ph > view.h - 8) y = g.ly - ph - 10;
      if (y < 8) y = Math.max(8, view.h - ph - 8);
      pop.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      pop.focus({ preventScroll: true });
    }
    pinList.addEventListener('click', (e) => {
      const btn = e.target instanceof Element ? e.target.closest('.cmap-pin') : null;
      if (!btn) return;
      const gi = Number(btn.dataset.group);
      if (gi === openGroup) closePop(false); else openPop(gi);
    });
    if (popClose) popClose.addEventListener('click', () => closePop(true));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && openGroup >= 0) { e.preventDefault(); closePop(true); }
    });
    document.addEventListener('pointerdown', (e) => {
      if (openGroup < 0) return;
      const g = groups[openGroup];
      if (e.target instanceof Node && (pop.contains(e.target) || (g && g.btn.contains(e.target)))) return;
      closePop(false);
    });
    wrap.addEventListener('focusout', (e) => {
      if (openGroup < 0) return;
      const g = groups[openGroup];
      const next = e.relatedTarget;
      if (next instanceof Node && (pop.contains(next) || (g && next === g.btn))) return;
      closePop(false);
    });

    // ---- Motion: rise + tilt into place, pins pop in; then a gentle tilt with scroll and pointer ----
    const REVEAL_MS = 1100, START_TILT = 26, START_LIFT = 80;
    let raf = 0, revealStart = -1, revealExtra = 0, revealed = true;
    let scrollT = 0, ptrT = 0, ptrS = 0, goalT = 0, goalS = 0;
    // Pins pop in top to bottom. Each one starts on its own timer (not one class with delays),
    // so the work of showing them is spread over many frames instead of landing in one.
    function popPins() {
      const order = groups.slice().sort((p, q) => p.ly - q.ly);
      order.forEach((g, k) => setTimeout(() => {
        [g.li, ...g.lines, ...g.members.map((i) => areas[i].dot)].forEach((el) => el.classList.add('is-pop'));
      }, k * 90));
      setTimeout(() => {
        wrap.classList.remove('is-waiting');
        wrap.querySelectorAll('.is-pop').forEach((el) => el.classList.remove('is-pop'));
      }, order.length * 90 + 800);
    }
    function tick(now) {
      raf = 0;
      let again = false;
      if (revealStart >= 0) {
        const k = clamp((now - revealStart) / REVEAL_MS);
        const e = 1 - Math.pow(1 - k, 3);
        revealExtra = (1 - e) * START_TILT;
        cur.lift = (1 - e) * START_LIFT;
        if (k >= 1) {
          revealStart = -1; revealed = true;
          popPins();
        } else again = true;
      }
      ptrT += (goalT - ptrT) * 0.12;
      ptrS += (goalS - ptrS) * 0.12;
      if (Math.abs(goalT - ptrT) + Math.abs(goalS - ptrS) > 0.01) again = true;
      cur.t = REST_T + revealExtra + scrollT + ptrT;
      cur.s = REST_S + ptrS;
      render();
      if (again) raf = requestAnimationFrame(tick);
    }
    const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

    let lastW = 0, lastH = 0;
    function relayout() {
      const w = stage.clientWidth, h = stage.clientHeight;
      if (!w || !h || (w === lastW && h === lastH)) return;
      lastW = w; lastH = h;
      closePop(false);
      fit();
      buildPlane();
      layout();
      filter(lastFilter);
      render();
    }
    let resizeTimer = 0;
    window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(relayout, 150); });

    wrap.classList.add('is-ready');
    relayout();

    if (!reduce && 'IntersectionObserver' in window) {
      revealed = false;
      revealExtra = START_TILT;
      cur.lift = START_LIFT;
      cur.t = REST_T + START_TILT;
      wrap.classList.add('is-waiting');
      render();
      const start = () => { if (!revealed && revealStart < 0) { revealStart = performance.now(); kick(); } };
      const io = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        start();
      }, { threshold: 0.25 });
      io.observe(stage);
      wrap.addEventListener('focusin', () => { if (!revealed) { io.disconnect(); start(); revealStart -= REVEAL_MS; } });
      scrollReaders.push(() => {
        if (!revealed) return;
        const r = stage.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) return;
        const goal = clamp(((r.top + r.height / 2) / window.innerHeight - 0.5) * 10, -5, 5);
        if (Math.abs(goal - scrollT) < 0.02) return;
        scrollT = goal;
        kick();
      });
      if (mqFine.matches) {
        stage.addEventListener('pointermove', (e) => {
          if (e.pointerType !== 'mouse' || openGroup >= 0 || !revealed) return;
          const r = stage.getBoundingClientRect();
          goalS = ((e.clientX - r.left) / r.width - 0.5) * 7;
          goalT = ((e.clientY - r.top) / r.height - 0.5) * -6;
          kick();
        });
        stage.addEventListener('pointerleave', () => { goalS = 0; goalT = 0; kick(); });
      }
    }

    return { filter, flash, has: (text) => areaOf(text) > -1 };
  }

  /* ===== Coverage zones: search + "load more" over the static list (readable without JS) =====
     Only toggles the hidden attribute on existing items: no HTML is built from data. */
  function initZones(map) {
    const input = document.getElementById('zoneSearch');
    const list = document.getElementById('zoneList');
    const more = document.getElementById('zoneMore');
    const status = document.getElementById('zoneStatus');
    const empty = document.getElementById('zoneEmpty');
    if (!input || !list || !more || !status || !empty) return;
    const zones = [...list.querySelectorAll('.zone')];
    const STEP = 15;
    let shown = STEP;
    const norm = (s) => s.toLowerCase().replace(/\s+/g, ' ').trim();
    const names = zones.map((z) => norm(z.textContent));

    function render(animateFrom = -1) {
      const q = norm(input.value);
      let visible = 0;
      zones.forEach((z, i) => {
        const show = q ? names[i].includes(q) : i < shown;
        z.hidden = !show;
        if (show) {
          visible++;
          if (!reduce && animateFrom > -1 && i >= animateFrom) {
            z.style.setProperty('--d', `${(i - animateFrom) * 30}ms`);
            z.classList.remove('is-new'); void z.offsetWidth; z.classList.add('is-new');
          }
        }
      });
      more.parentElement.hidden = !!q || shown >= zones.length;
      empty.hidden = !q || visible > 0;
      status.textContent = q
        ? (visible ? `${visible} zone${visible === 1 ? '' : 's'} found` : 'No zone found')
        : `Showing ${visible} of ${zones.length} zones`;
      if (map) map.filter(q); // light up the matching pins on the map
    }
    // Zone cards with a pin on the map highlight it on click (keyboard users get the same through search).
    if (map) {
      zones.forEach((z) => { if (map.has(z.textContent)) z.classList.add('has-pin'); });
      list.addEventListener('click', (e) => {
        const z = e.target instanceof Element ? e.target.closest('.zone.has-pin') : null;
        if (z) map.flash(z.textContent);
      });
    }
    more.addEventListener('click', () => {
      const from = shown;
      shown = Math.min(zones.length, shown + STEP);
      render(from);
      if (shown >= zones.length) input.focus(); // the button is gone: keep focus inside the section
    });
    input.addEventListener('input', () => render());
    list.addEventListener('animationend', (e) => { if (e.target instanceof Element) e.target.classList.remove('is-new'); });
    if (!reduce && 'IntersectionObserver' in window) {
      list.classList.add('rows-pending');
      const io = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        const cols = getComputedStyle(list).gridTemplateColumns.split(' ').length || 1;
        zones.filter((z) => !z.hidden).forEach((z, i) => {
          z.style.setProperty('--d', `${Math.floor(i / cols) * 90}ms`);
          z.classList.add('is-new');
        });
        list.classList.remove('rows-pending');
      }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 });
      io.observe(list);
    }
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && input.value) { input.value = ''; render(); } });
    render();
  }

  /* ===== Copy buttons (payment details) ===== */
  function initCopy() {
    document.addEventListener('click', async (e) => {
      const btn = e.target instanceof Element && e.target.closest('.copy-btn[data-copy]');
      if (!btn) return;
      const value = btn.dataset.copy;
      try {
        if (!navigator.clipboard || !window.isSecureContext) throw new Error('no clipboard');
        await navigator.clipboard.writeText(value);
      } catch {
        toast(`Could not copy. Please copy it by hand: ${value}`);
        return;
      }
      btn.textContent = 'Copied!';
      btn.classList.add('is-done');
      toast(`Copied: ${value}`);
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('is-done'); }, 1800);
    });
  }

  /* ===== Complaint + contact forms → WhatsApp =====
     No backend: on a valid submit the browser opens WhatsApp with the form text filled in.
     Nothing is "sent" by this page, so it never says so: the visitor presses Send in WhatsApp. */
  const WA_NUMBER = '8801614306988';
  const RULES = {
    name: (v) => (v.length >= 2 ? '' : 'Please enter your full name.'),
    phone: (v) => {
      const digits = v.replace(/\D/g, '');
      return /^[+\d\s()-]+$/.test(v) && digits.length >= 10 && digits.length <= 15 ? '' : 'Please enter a valid phone number, for example 01XXXXXXXXX.';
    },
    issue: (v) => (v.length >= 5 ? '' : 'Please describe your issue.'),
    first: (v) => (v ? '' : 'Please enter your first name.'),
    last: (v) => (v ? '' : 'Please enter your last name.'),
    email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Please enter a valid email address.'),
    message: (v) => (v.length >= 2 ? '' : 'Please write your message.'),
  };

  function initForms() {
    document.querySelectorAll('form.wa-form').forEach((form) => {
      const status = form.querySelector('.form-status');
      const fields = [...form.querySelectorAll('input[name], textarea[name]')].filter((el) => RULES[el.name]);
      const val = (name) => {
        const el = form.elements.namedItem(name);
        return el ? String(el.value).trim() : '';
      };

      function check(el) {
        const msg = RULES[el.name](el.value.trim());
        const errEl = document.getElementById(`${el.id}-err`);
        if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
        if (errEl) { errEl.textContent = msg; errEl.hidden = !msg; }
        return !msg;
      }

      form.addEventListener('input', (e) => {
        if (e.target instanceof Element && e.target.getAttribute('aria-invalid') === 'true') check(e.target);
      });

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const bad = fields.filter((el) => !check(el));
        status.classList.toggle('is-error', bad.length > 0);
        status.replaceChildren();
        if (bad.length) {
          status.textContent = bad.length === 1 ? 'Please fix the highlighted field.' : `Please fix the ${bad.length} highlighted fields.`;
          bad[0].focus();
          return;
        }
        const complaint = form.dataset.kind === 'complaint';
        const lines = complaint
          ? ['*Complaint (Focus Online website)*',
             `Name: ${val('name')}`,
             `Phone: ${val('phone')}`,
             `Account / Connection ID: ${val('account') || 'Not given'}`,
             `Complaint Type: ${val('type') || 'Other'}`,
             `Issue: ${val('issue')}`]
          : ['*Message (Focus Online website)*',
             `Name: ${val('first')} ${val('last')}`,
             `Email: ${val('email')}`,
             `Message: ${val('message')}`];
        const url = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
        window.open(url, '_blank', 'noopener,noreferrer');
        // Honest status + a manual link in case a popup blocker stopped the new tab.
        const again = document.createElement('a');
        again.href = url;
        again.target = '_blank';
        again.rel = 'noopener noreferrer';
        again.textContent = 'Open WhatsApp again';
        status.append(
          `WhatsApp should now be open with your ${complaint ? 'complaint' : 'message'} filled in. Press Send there to deliver it. `,
          again,
        );
      });
    });
  }

  /* ===== Stats count-up (static under reduced motion; the real number is in the HTML) ===== */
  function initCounters() {
    const els = [...document.querySelectorAll('.stat-num[data-count]')];
    if (reduce || !els.length || !('IntersectionObserver' in window)) return;
    const fmt = (el, v) => {
      const d = parseInt(el.dataset.decimals, 10) || 0;
      return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) + (el.dataset.suffix || '');
    };
    els.forEach((el) => {
      // Screen readers get the final number once; the animated digits are hidden from them.
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = el.textContent;
      el.after(sr);
      el.setAttribute('aria-hidden', 'true');
      el.dataset.final = el.textContent;
      el.textContent = fmt(el, 0);
    });
    const run = (el) => {
      const target = parseFloat(el.dataset.count), t0 = performance.now(), dur = 1600;
      const step = (now) => {
        const t = clamp((now - t0) / dur);
        el.textContent = t < 1 ? fmt(el, target * (1 - Math.pow(1 - t, 3))) : el.dataset.final;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        run(entry.target);
      }
    }, { threshold: 0.6 });
    els.forEach((el) => io.observe(el));
  }

  root.classList.toggle('motion', !reduce);
  initCursor();
  const particles = initParticles();
  initNav();
  const scene = initScene();
  initReveals();
  initCounters();
  initGauge();
  initToTop();
  initPayments();
  initZones(initCoverageMap());
  initCopy();
  initForms();
  runScrollReaders();

  mqReduce.addEventListener('change', () => {
    reduce = mqReduce.matches;
    root.classList.toggle('motion', !reduce);
    if (particles) particles.update();
    scene.refresh();
  });
})();
