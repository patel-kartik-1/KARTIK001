/* =========================================================
   Kartik Patel — portfolio
   - AsciiSky: clouds drawn with monospace characters on canvas
     (fBm value noise, drifting; the pointer clears a hole)
   - Architecture diagrams with moving "packets"
   - Accessible mobile menu on a native <dialog>
   - GSAP + Lenis for the entrance and reveals (optional: the
     page stays fully readable without them)
   ========================================================= */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hasGSAP = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  if (reduceMotion || !hasGSAP) root.classList.add('no-motion');

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* -------------------------------------------------------
     Value noise + fBm
     ------------------------------------------------------- */
  const perm = new Uint8Array(512);
  (() => {
    const p = Array.from({ length: 256 }, (_, i) => i);
    let s = 1337;
    for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  })();
  const rnd = (x, y) => perm[(perm[x & 255] + y) & 511] / 255;
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = rnd(xi, yi), b = rnd(xi + 1, yi), c = rnd(xi, yi + 1), d = rnd(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x, y) => 0.55 * vnoise(x, y) + 0.3 * vnoise(x * 2.03 + 17.1, y * 2.03 + 3.7) + 0.15 * vnoise(x * 4.1 + 5.3, y * 4.1 + 11.9);

  /* -------------------------------------------------------
     AsciiSky
     ------------------------------------------------------- */
  const RAMP = ' .·:-+*#%@';
  const GLITCH = '01<>/\\{}[]=+*#';
  const PALETTES = {
    day:   { color: '255,255,255', lo: 0.52, hi: 0.71, alphaMin: 0.30, alphaMax: 1.00, stars: 0, speed: 0.028, calm: 0.45 },
    menu:  { color: '255,255,255', lo: 0.50, hi: 0.82, alphaMin: 0.16, alphaMax: 0.55, stars: 0, speed: 0.024, calm: 0.25 },
    night: { color: '178,200,255', lo: 0.58, hi: 0.86, alphaMin: 0.10, alphaMax: 0.42, stars: 0.022, speed: 0.018, calm: 0.4 },
  };

  class AsciiSky {
    constructor(canvas) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.p = PALETTES[canvas.dataset.palette] || PALETTES.day;
      this.calmSel = canvas.dataset.calm || null;
      this.pointer = { x: -9999, y: -9999, tx: -9999, ty: -9999 };
      this.running = false;
      this.last = 0;
      this.t0 = 0;
      this.introStart = null;
      this.resize();
      this.bindPointer();
    }
    resize() {
      const r = this.c.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const small = window.innerWidth < 720;
      this.cw = small ? 8 : 10;
      this.ch = small ? 13 : 16;
      this.fs = small ? 11 : 14;
      this.calmK = small ? this.p.calm * 0.6 : this.p.calm;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = r.width; this.h = r.height;
      this.c.width = Math.round(this.w * this.dpr);
      this.c.height = Math.round(this.h * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.cols = Math.ceil(this.w / this.cw);
      this.rows = Math.ceil(this.h / this.ch);
      // stars: fixed cells
      this.stars = [];
      if (this.p.stars) {
        const n = Math.round(this.cols * this.rows * this.p.stars);
        for (let i = 0; i < n; i++) {
          const k = perm[(i * 7) & 511] * 997 + i * 131;
          this.stars.push({ col: k % this.cols, row: (k * 31 + i) % this.rows, ph: (i * 1.7) % 6.28, ch: '.·+*'[i % 4] });
        }
      }
      // calm area (behind the headline)
      this.calm = null;
      if (this.calmSel) {
        const el = $(this.calmSel);
        if (el) {
          const e = el.getBoundingClientRect();
          this.calm = { x0: e.left - r.left, y0: e.top - r.top, x1: e.right - r.left, y1: e.bottom - r.top };
        }
      }
      this.rect = r;
      if (!this.running) this.draw(performance.now());
    }
    bindPointer() {
      if (reduceMotion) return;
      const host = this.c.parentElement;
      const move = (x, y) => {
        const r = this.c.getBoundingClientRect();
        this.pointer.tx = x - r.left; this.pointer.ty = y - r.top;
        if (this.pointer.x < -9000) { this.pointer.x = this.pointer.tx; this.pointer.y = this.pointer.ty; }
      };
      host.addEventListener('pointermove', (e) => move(e.clientX, e.clientY), { passive: true });
      host.addEventListener('pointerleave', () => { this.pointer.tx = -9999; this.pointer.ty = -9999; });
    }
    intro() { this.introStart = performance.now(); }
    start() {
      if (this.running) return;
      this.running = true;
      const loop = (t) => {
        if (!this.running) return;
        if (t - this.last > 33) { this.draw(t); this.last = t; }
        this.raf = requestAnimationFrame(loop);
      };
      this.raf = requestAnimationFrame(loop);
    }
    stop() { this.running = false; cancelAnimationFrame(this.raf); }
    draw(t) {
      const { ctx, p, cw, ch, cols, rows } = this;
      if (!cols) return;
      const secs = reduceMotion ? 0 : t / 1000;
      const drift = secs * p.speed;
      // ease the pointer
      const pt = this.pointer;
      if (pt.tx < -9000) { pt.x += (-9999 - pt.x) * 0.02; pt.y += (-9999 - pt.y) * 0.02; }
      else { pt.x += (pt.tx - pt.x) * 0.14; pt.y += (pt.ty - pt.y) * 0.14; }
      const R = Math.min(190, this.w * 0.22), R2 = R * R;

      let introK = 1;
      if (this.introStart !== null && !reduceMotion) {
        introK = clamp((t - this.introStart) / 1500, 0, 1);
        if (introK >= 1) this.introStart = null;
      }

      ctx.clearRect(0, 0, this.w, this.h);
      ctx.font = `500 ${this.fs}px "IBM Plex Mono", ui-monospace, monospace`;
      ctx.textBaseline = 'top';

      const levels = RAMP.length - 1;
      const buckets = Array.from({ length: levels + 1 }, () => []);
      const calm = this.calm;
      for (let row = 0; row < rows; row++) {
        const y = row * ch;
        const yN = y / this.h;
        const bias = (1 - 0.3 * smoothstep(0.35, 0.95, yN)) * smoothstep(30, 120, y);
        for (let col = 0; col < cols; col++) {
          const x = col * cw;
          let n = fbm(x * 0.0038 + drift, y * 0.0062 + 4.2 + drift * 0.18);
          let c = smoothstep(p.lo, p.hi, n) * bias;
          if (calm) {
            const dx = Math.max(calm.x0 - x, 0, x - calm.x1);
            const dy = Math.max(calm.y0 - y, 0, y - calm.y1);
            const d = Math.sqrt(dx * dx + dy * dy);
            c *= this.calmK + (1 - this.calmK) * smoothstep(0, 90, d);
          }
          const ddx = x - pt.x, ddy = y - pt.y, dd = ddx * ddx + ddy * ddy;
          if (dd < R2) c *= smoothstep(0.15, 1, Math.sqrt(dd) / R);
          if (c < 0.06) continue;
          let lvl = Math.min(levels, 1 + Math.floor(c * levels));
          if (introK < 1) {
            // "boot" the sky: random glyphs settle into clouds
            const r = rnd(col * 3 + ((t / 60) | 0), row * 5);
            if (r > introK) { buckets[0].push(col, row, 1); continue; }
          }
          buckets[lvl].push(col, row, 0);
        }
      }
      // stars (night)
      if (this.stars.length) {
        ctx.fillStyle = `rgba(${p.color},1)`;
        for (const s of this.stars) {
          const tw = reduceMotion ? 0.7 : 0.45 + 0.55 * Math.sin(secs * 1.4 + s.ph);
          ctx.globalAlpha = tw * introK;
          ctx.fillText(s.ch, s.col * cw, s.row * ch);
        }
        ctx.globalAlpha = 1;
      }
      // glitch glyphs during intro
      if (buckets[0].length) {
        ctx.fillStyle = `rgba(${p.color},${0.35 * (1 - introK)})`;
        const b = buckets[0];
        for (let i = 0; i < b.length; i += 3) {
          const g = GLITCH[(b[i] * 7 + b[i + 1] * 13 + ((t / 90) | 0)) % GLITCH.length];
          ctx.fillText(g, b[i] * cw, b[i + 1] * ch);
        }
      }
      for (let l = 1; l <= levels; l++) {
        const b = buckets[l];
        if (!b.length) continue;
        const a = (p.alphaMin + (p.alphaMax - p.alphaMin) * (l / levels)) * (0.35 + 0.65 * introK);
        ctx.fillStyle = `rgba(${p.color},${a.toFixed(3)})`;
        const chr = RAMP[l];
        for (let i = 0; i < b.length; i += 3) ctx.fillText(chr, b[i] * cw, b[i + 1] * ch);
      }
    }
  }

  const skies = $$('canvas.ascii').map((c) => new AsciiSky(c));
  const skyOf = (canvas) => skies.find((s) => s.c === canvas);

  // run each sky only while it's on screen
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const s = skyOf(e.target);
        if (!s || e.target.closest('dialog')) return;
        if (e.isIntersecting && !reduceMotion) s.start(); else s.stop();
      });
    });
    skies.forEach((s) => io.observe(s.c));
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) skies.forEach((s) => s.stop());
  });
  let rT;
  window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => skies.forEach((s) => s.resize()), 120); });
  const reflow = () => skies.forEach((s) => s.resize());
  window.addEventListener('load', reflow);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(reflow);

  const heroSky = skyOf($('.hero__ascii'));
  if (heroSky) heroSky.intro();

  /* -------------------------------------------------------
     Architecture diagrams
     ------------------------------------------------------- */
  const NS = 'http://www.w3.org/2000/svg';
  const DIAGRAMS = {
    telecom: {
      vb: [480, 330],
      nodes: [
        { id: 'apps', x: 240, y: 40, w: 210, label: 'iOS apps · 80+', sub: 'bundle-aware clients' },
        { id: 'data', x: 72, y: 160, w: 124, label: 'Redis · MySQL', sub: 'cached hot paths' },
        { id: 'api', x: 240, y: 160, w: 176, label: 'Laravel API', sub: 'auth · routing · limits', kind: 'core' },
        { id: 'spam', x: 408, y: 160, w: 124, label: 'Spam scoring', sub: 'caller reputation', kind: 'accent' },
        { id: 'twilio', x: 82, y: 285, w: 138, label: 'Twilio', sub: 'VoIP · SMS · MMS' },
        { id: 'ws', x: 240, y: 285, w: 138, label: 'Reverb', sub: 'WebSockets' },
        { id: 'push', x: 398, y: 285, w: 138, label: 'Push hub', sub: 'FCM · APNs' },
      ],
      edges: [['apps', 'api', 'hot'], ['api', 'data'], ['api', 'spam', 'alt'], ['api', 'twilio'], ['api', 'ws', 'hot'], ['api', 'push']],
    },
    revenue: {
      vb: [480, 390],
      nodes: [
        { id: 'store', x: 240, y: 36, w: 220, label: 'App Store', sub: 'server notifications', kind: 'accent' },
        { id: 'verify', x: 128, y: 136, w: 196, label: 'Signature check', sub: 'reject on mismatch' },
        { id: 'refund', x: 360, y: 136, w: 196, label: 'Refund request', sub: 'consumption request' },
        { id: 'queue', x: 128, y: 240, w: 196, label: 'Queue', sub: 'idempotent · replay-safe' },
        { id: 'ai', x: 360, y: 240, w: 196, label: 'AI validator', sub: 'usage × transactions', kind: 'core' },
        { id: 'state', x: 128, y: 344, w: 196, label: 'Subscription state', sub: 'active · grace · expired', kind: 'core' },
        { id: 'decide', x: 360, y: 344, w: 196, label: 'Approve / dispute', sub: 'decided automatically' },
      ],
      edges: [['store', 'verify', 'hot'], ['store', 'refund', 'alt'], ['verify', 'queue', 'hot'], ['queue', 'state', 'hot'], ['refund', 'ai', 'alt'], ['state', 'ai'], ['ai', 'decide', 'alt']],
    },
    search: {
      vb: [480, 390],
      nodes: [
        { id: 'q', x: 120, y: 36, w: 200, label: 'Text query', sub: '"red leather jacket"' },
        { id: 'img', x: 360, y: 36, w: 200, label: 'Photo upload', sub: 'image → product' },
        { id: 'api', x: 240, y: 140, w: 200, label: 'Search API', sub: 'Laravel · Docker', kind: 'core' },
        { id: 'solr', x: 120, y: 246, w: 200, label: 'Apache Solr', sub: 'cluster · facets' },
        { id: 'llm', x: 360, y: 246, w: 200, label: 'Local LLM', sub: 'embeddings, in-house', kind: 'accent' },
        { id: 'out', x: 240, y: 350, w: 220, label: 'Ranked products', sub: '4× faster than SQL' },
      ],
      edges: [['q', 'api', 'hot'], ['img', 'api', 'alt'], ['api', 'solr', 'hot'], ['api', 'llm', 'alt'], ['solr', 'out', 'hot'], ['llm', 'out', 'alt']],
    },
    omni: {
      vb: [480, 380],
      nodes: [
        { id: 'ig', x: 76, y: 36, w: 140, h: 44, label: 'Instagram', sub: 'Graph API' },
        { id: 'fb', x: 76, y: 112, w: 140, h: 44, label: 'Messenger', sub: 'Pages API' },
        { id: 'wa', x: 76, y: 188, w: 140, h: 44, label: 'WhatsApp', sub: 'Business Cloud' },
        { id: 'tt', x: 76, y: 264, w: 140, h: 44, label: 'TikTok', sub: 'Graph API' },
        { id: 'tg', x: 76, y: 340, w: 140, h: 44, label: 'Telegram', sub: 'Bot API' },
        { id: 'router', x: 268, y: 188, w: 150, label: 'Tenant router', sub: 'webhooks · queues', kind: 'core' },
        { id: 'inbox', x: 418, y: 188, w: 112, h: 72, label: 'One inbox', sub: 'live via WS', kind: 'accent' },
      ],
      edges: [['ig', 'router', 'hot'], ['fb', 'router'], ['wa', 'router', 'alt'], ['tt', 'router'], ['tg', 'router', 'hot'], ['router', 'inbox', 'hot']],
    },
  };
  function el(name, attrs = {}, parent) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function edgePath(a, b) {
    const ah = a.h || 50, bh = b.h || 50;
    const dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(dy) > Math.abs(dx) * 0.55) {
      const s = Math.sign(dy) || 1;
      const y1 = a.y + s * ah / 2, y2 = b.y - s * bh / 2, my = (y1 + y2) / 2;
      return `M${a.x},${y1} C${a.x},${my} ${b.x},${my} ${b.x},${y2}`;
    }
    const s = Math.sign(dx) || 1;
    const x1 = a.x + s * a.w / 2, x2 = b.x - s * b.w / 2, mx = (x1 + x2) / 2;
    return `M${x1},${a.y} C${mx},${a.y} ${mx},${b.y} ${x2},${b.y}`;
  }
  $$('[data-diagram]').forEach((fig) => {
    const spec = DIAGRAMS[fig.dataset.diagram];
    if (!spec) return;
    const [vw, vh] = spec.vb;
    const svg = el('svg', { viewBox: `-8 -8 ${vw + 16} ${vh + 16}`, class: 'dg', 'aria-hidden': 'true', focusable: 'false' });
    const byId = Object.fromEntries(spec.nodes.map((n) => [n.id, n]));
    const gE = el('g', {}, svg);
    spec.edges.forEach(([from, to, kind], i) => {
      const d = edgePath(byId[from], byId[to]);
      el('path', { d, class: 'dg__edge' + (kind ? ' dg__edge--hot' : '') }, gE);
      if (reduceMotion) return;
      const count = kind ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const dur = 2.2 + (i % 3) * 0.5;
        const c = el('circle', { r: kind ? 3.4 : 2.8, class: 'dg__packet' + (kind === 'alt' ? ' dg__packet--alt' : '') }, gE);
        el('animateMotion', { dur: dur + 's', repeatCount: 'indefinite', path: d, begin: `-${(k * dur) / count + i * 0.37}s` }, c);
      }
    });
    const gN = el('g', { class: 'dg__shadow' }, svg);
    spec.nodes.forEach((n) => {
      const h = n.h || 50;
      const g = el('g', { class: 'dg__node' + (n.kind ? ' dg__node--' + n.kind : '') }, gN);
      el('rect', { x: n.x - n.w / 2, y: n.y - h / 2, width: n.w, height: h, rx: 11 }, g);
      el('text', { x: n.x, y: n.y - (n.sub ? 3 : -4), 'text-anchor': 'middle', class: 'dg__label' }, g).textContent = n.label;
      if (n.sub) el('text', { x: n.x, y: n.y + 13, 'text-anchor': 'middle', class: 'dg__sub' }, g).textContent = n.sub;
    });
    fig.appendChild(svg);
  });

  /* -------------------------------------------------------
     Smooth scroll (Lenis) — set up early so the menu can use it
     ------------------------------------------------------- */
  let lenis = null;
  if (hasGSAP && !reduceMotion && typeof window.Lenis !== 'undefined') {
    const { gsap, ScrollTrigger } = window;
    gsap.registerPlugin(ScrollTrigger);
    lenis = new window.Lenis({ lerp: 0.1, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  function goTo(hash) {
    const target = hash === '#top' ? document.body : $(hash);
    if (!target) return;
    if (lenis) lenis.scrollTo(hash === '#top' ? 0 : target, { offset: -10, duration: 1.3 });
    else target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    history.replaceState(null, '', hash);
  }
  $$('a[href^="#"]').forEach((a) => {
    if (a.hasAttribute('data-close')) return;
    a.addEventListener('click', (e) => {
      const h = a.getAttribute('href');
      if (h.length < 2) return;
      e.preventDefault();
      goTo(h);
    });
  });

  /* -------------------------------------------------------
     Mobile menu (native modal <dialog>)
     ------------------------------------------------------- */
  const dlg = $('#menu');
  const trigger = $('.bar .bar__menu');
  const menuSky = skyOf($('.menu__sky'));
  let closing = false;
  function openMenu() {
    if (!dlg || dlg.open) return;
    dlg.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    if (lenis) lenis.stop();
    root.style.overflow = 'hidden';
    if (menuSky) { menuSky.resize(); menuSky.intro(); if (!reduceMotion) menuSky.start(); }
  }
  function closeMenu(then) {
    if (!dlg || !dlg.open || closing) return;
    closing = true;
    const finish = () => {
      dlg.classList.remove('is-closing');
      dlg.close();
      closing = false;
      trigger.setAttribute('aria-expanded', 'false');
      root.style.overflow = '';
      if (lenis) lenis.start();
      if (menuSky) menuSky.stop();
      if (typeof then === 'function') then(); else trigger.focus();
    };
    dlg.classList.add('is-closing');
    const done = () => { dlg.removeEventListener('animationend', onEnd); finish(); };
    const onEnd = (e) => { if (e.target === dlg) done(); };
    dlg.addEventListener('animationend', onEnd);
    setTimeout(() => { if (closing) done(); }, 600); // safety net
  }
  if (dlg && trigger) {
    trigger.addEventListener('click', openMenu);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); closeMenu(); });
    $$('[data-close]', dlg).forEach((a) => a.addEventListener('click', (e) => {
      const h = a.getAttribute('href');
      e.preventDefault();
      closeMenu(h ? () => goTo(h) : undefined);
    }));
    window.matchMedia('(min-width: 1041px)').addEventListener('change', (m) => { if (m.matches) closeMenu(); });
  }

  /* -------------------------------------------------------
     Header: always visible; transparent over the hero, solid
     after it. The link for the section in view is highlighted
     (desktop pill and mobile menu).
     ------------------------------------------------------- */
  const bar = $('#bar');
  const hero = $('.hero');
  const spyLinks = $$('[data-spy]');
  const spyIds = [...new Set(spyLinks.map((a) => a.getAttribute('href')))];
  const spySecs = spyIds.map((h) => $(h)).filter(Boolean);
  let current = '';
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    const y = window.scrollY;
    const heroEnd = hero ? hero.offsetHeight - 80 : 400;
    bar.classList.toggle('is-solid', y > heroEnd);
    const line = window.innerHeight * 0.35;
    let id = '', best = -Infinity;
    spySecs.forEach((sec) => {
      const t = sec.getBoundingClientRect().top;
      if (t <= line && t > best) { best = t; id = '#' + sec.id; }
    });
    if (id !== current) {
      current = id;
      spyLinks.forEach((a) => {
        if (a.getAttribute('href') === id) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* -------------------------------------------------------
     Clock + copy email
     ------------------------------------------------------- */
  const clocks = $$('.clock');
  const tick = () => {
    let s = '';
    try { s = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(new Date()); } catch (e) { s = ''; }
    clocks.forEach((c) => { c.textContent = s; });
  };
  tick(); setInterval(tick, 20000);

  $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    const label = $('span', b) || b;
    const prev = label.textContent;
    try { await navigator.clipboard.writeText(b.dataset.copy); label.textContent = 'Copied ✓'; }
    catch (e) { window.location.href = 'mailto:' + b.dataset.copy; }
    setTimeout(() => { label.textContent = prev; }, 1800);
  }));

  /* -------------------------------------------------------
     Entrance + reveals
     ------------------------------------------------------- */
  if (!hasGSAP || reduceMotion) return;
  const { gsap, ScrollTrigger } = window;
  const ease = 'expo.out';

  gsap.timeline({ defaults: { ease } })
    .to('.hero__title .ln > span', { y: 0, duration: 1.4, stagger: 0.12 }, 0.25)
    .to($$('.rv', hero), { opacity: 1, y: 0, duration: 1.1, stagger: 0.08 }, 0.55);

  ScrollTrigger.batch($$('.rv').filter((r) => !hero.contains(r)), {
    start: 'top 90%', once: true,
    onEnter: (els) => gsap.to(els, { opacity: 1, y: 0, duration: 1.1, ease, stagger: 0.07, overwrite: true }),
  });

  window.addEventListener('load', () => ScrollTrigger.refresh());
})();
