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
      const tilt = (-8 + Math.sin(now / 2600) * 14) * (1 - e);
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
    // Pricing fans out from the middle card: each card knows its distance from the centre.
    document.querySelectorAll('.reveal--fan').forEach((el, i, all) => {
      const off = i - (all.length - 1) / 2;
      el.style.setProperty('--off', String(off));
      el.style.setProperty('--d', `${Math.abs(off) * 90}ms`);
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
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io.unobserve(entry.target);
        done(entry.target);
      }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.15 });
    els.forEach((el) => io.observe(el));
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

  /* ===== Coverage zones: search + "load more" over the static list (readable without JS) =====
     Only toggles the hidden attribute on existing items: no HTML is built from data. */
  function initZones() {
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
  initToTop();
  initPayments();
  initZones();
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
