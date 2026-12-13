// Hyper Launcher sayti: Minecraft uslubidagi tekstura, sahna va animatsiyalar.
// Hech qanday tashqi rasm yo'q: hamma narsa shu yerda kod bilan chiziladi.
(() => {
  'use strict';

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext && c.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    return { c, ctx };
  }

  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

  // ---------- 16x16 teksturalar ----------
  const PAL = {
    grass: ['#5e9c3b', '#68a944', '#518b32', '#75b84b', '#5a9638'],
    dirt: ['#86603f', '#7a5537', '#6d4a2f', '#926a49', '#7f5a3b'],
    stone: ['#8c8c8c', '#7f7f7f', '#9a9a9a', '#727272', '#868686'],
    bark: ['#6b5230', '#5c4527', '#75593a', '#523d22'],
    leaves: ['#3f7d2b', '#367022', '#4a8c33', '#2d6120'],
    planks: ['#a98350', '#9c7745', '#b38a56', '#92703f']
  };

  function paint(seed, fn) {
    const k = canvas(16, 16);
    if (!k) return null;
    const r = rng(seed);
    fn(k.ctx, r);
    return k.c;
  }
  const px = (ctx, x, y, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };

  const TEX = {};
  function fillNoise(ctx, r, palette, x0 = 0, y0 = 0, x1 = 16, y1 = 16) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px(ctx, x, y, pick(r, palette));
  }
  const makers = {
    grassTop: () => paint(11, (ctx, r) => fillNoise(ctx, r, PAL.grass)),
    dirt: () =>
      paint(23, (ctx, r) => {
        fillNoise(ctx, r, PAL.dirt);
        for (let i = 0; i < 14; i++) px(ctx, Math.floor(r() * 16), Math.floor(r() * 16), '#5a3d26');
      }),
    stone: () =>
      paint(37, (ctx, r) => {
        fillNoise(ctx, r, PAL.stone);
        for (let i = 0; i < 10; i++) px(ctx, Math.floor(r() * 16), Math.floor(r() * 16), '#626262');
      }),
    grassSide: () =>
      paint(51, (ctx, r) => {
        fillNoise(ctx, r, PAL.dirt);
        for (let x = 0; x < 16; x++) {
          const depth = 3 + (r() < 0.45 ? 1 : 0) + (r() < 0.2 ? 1 : 0);
          for (let y = 0; y < depth; y++) px(ctx, x, y, pick(r, PAL.grass));
        }
      }),
    oreDiamond: () => ore(61, ['#5decf2', '#2fc4d4', '#c8fbff']),
    oreEmerald: () => ore(73, ['#3fe07a', '#1fb359', '#c4ffd6']),
    oreGold: () => ore(87, ['#f7d54a', '#d9a21e', '#fff3a8']),
    log: () =>
      paint(97, (ctx, r) => {
        for (let x = 0; x < 16; x++) {
          const col = pick(r, PAL.bark);
          for (let y = 0; y < 16; y++) px(ctx, x, y, r() < 0.12 ? pick(r, PAL.bark) : col);
        }
      }),
    leaves: () =>
      paint(101, (ctx, r) => {
        fillNoise(ctx, r, PAL.leaves);
        for (let i = 0; i < 22; i++) px(ctx, Math.floor(r() * 16), Math.floor(r() * 16), '#1f4f17');
      }),
    planks: () =>
      paint(113, (ctx, r) => {
        for (let y = 0; y < 16; y++) {
          const base = PAL.planks[Math.floor(y / 4) % PAL.planks.length];
          for (let x = 0; x < 16; x++) px(ctx, x, y, y % 4 === 3 ? '#6e532c' : r() < 0.15 ? pick(r, PAL.planks) : base);
        }
      })
  };

  function ore(seed, [main, dark, shine]) {
    return paint(seed, (ctx, r) => {
      fillNoise(ctx, r, PAL.stone);
      for (let i = 0; i < 6; i++) {
        const cx = 1 + Math.floor(r() * 12);
        const cy = 1 + Math.floor(r() * 12);
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) px(ctx, cx + dx, cy + dy, r() < 0.5 ? main : dark);
        px(ctx, cx, cy, shine);
      }
    });
  }

  function tex(name) {
    if (!(name in TEX)) TEX[name] = makers[name] ? makers[name]() : null;
    return TEX[name];
  }
  const texUrl = (name) => {
    const c = tex(name);
    return c ? c.toDataURL('image/png') : '';
  };

  // ---------- Buyum sprite'lari (olmos, zumrad, oltin) ----------
  const GEM = [
    '.....LLLL.....',
    '...LLWWMMLL...',
    '..LWWMMMMMML..',
    '.LLMMMMMMMMDD.',
    'LLMMMMMMMMMMDD',
    '.MMMMMMMMMMDD.',
    '..MMMMMMMMDD..',
    '...MMMMMMDD...',
    '....MMMMDD....',
    '.....MMDD.....',
    '......DD......'
  ];
  const INGOT = [
    '..LLLLLLLLLL..',
    '.LWWWWWWWWWML.',
    'LWWMMMMMMMMMMD',
    'LMMMMMMMMMMMDD',
    '.DDDMMMMMMDDD.',
    '..DDDDDDDDDD..'
  ];
  const COIN = ['..LLLL..', '.LWWMMD.', 'LWMMMMMD', 'LMMMMMMD', 'LMMMMMMD', 'LMMMMMDD', '.DMMMDD.', '..DDDD..'];
  const SPRITES = {
    diamond: { g: GEM, p: { L: '#d4fff8', W: '#ffffff', M: '#4fe3d2', D: '#1c9aa3' } },
    emerald: { g: GEM, p: { L: '#c9ffd8', W: '#f2fff5', M: '#2fd36a', D: '#14853f' } },
    'gold-ingot': { g: INGOT, p: { L: '#fff1a8', W: '#fffbe0', M: '#f5c542', D: '#b7821d' } },
    coin: { g: COIN, p: { L: '#fff1a8', W: '#fffbe0', M: '#f2bd3a', D: '#a8741a' } }
  };
  const spriteCache = {};
  function sprite(name) {
    if (name in spriteCache) return spriteCache[name];
    const s = SPRITES[name];
    const rows = s ? s.g.length : 0;
    const k = s && canvas(s.g[0].length, rows);
    if (!k) return (spriteCache[name] = '');
    s.g.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && px(k.ctx, x, y, s.p[ch])));
    return (spriteCache[name] = k.c.toDataURL('image/png'));
  }

  // ---------- Izometrik blok ikonkasi ----------
  const blockCache = {};
  function isoBlock(topName, sideName) {
    const key = `${topName}|${sideName}`;
    if (key in blockCache) return blockCache[key];
    const top = tex(topName);
    const side = tex(sideName);
    const k = top && side && canvas(32, 32);
    if (!k) return (blockCache[key] = '');
    const { ctx } = k;
    ctx.setTransform(1, 0.5, -1, 0.5, 16, 0);
    ctx.drawImage(top, 0, 0);
    ctx.setTransform(1, 0.5, 0, 1, 0, 8);
    ctx.drawImage(side, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, 16, 16);
    ctx.setTransform(1, -0.5, 0, 1, 16, 16);
    ctx.drawImage(side, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(0, 0, 16, 16);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return (blockCache[key] = k.c.toDataURL('image/png'));
  }

  const BLOCKS = {
    grass: ['grassTop', 'grassSide'],
    diamond: ['stone', 'oreDiamond'],
    emerald: ['stone', 'oreEmerald'],
    gold: ['stone', 'oreGold'],
    planks: ['planks', 'planks'],
    stone: ['stone', 'stone']
  };
  const blockIcon = (name) => (BLOCKS[name] ? isoBlock(...BLOCKS[name]) : '');

  // Sahifadagi data-sprite / data-block elementlarini rasm bilan to'ldirish
  function hydrate(root) {
    root.querySelectorAll('img[data-sprite]').forEach((img) => {
      const url = sprite(img.dataset.sprite);
      if (url) img.src = url;
    });
    root.querySelectorAll('img[data-block]').forEach((img) => {
      const url = blockIcon(img.dataset.block);
      if (url) img.src = url;
    });
  }

  // ---------- Tepaliklar (blok terrain) ----------
  function terrain(cnv, { block, base, amp, seed, textured }) {
    const w = cnv.clientWidth || cnv.parentElement.clientWidth || 1200;
    const h = cnv.clientHeight || 260;
    cnv.width = Math.ceil(w / block) * block;
    cnv.height = h;
    const ctx = cnv.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cnv.width, cnv.height);
    const r = rng(seed);
    const p1 = r() * 10;
    const p2 = r() * 10;
    const cols = cnv.width / block;
    const rows = Math.ceil(h / block);
    const heights = [];
    for (let i = 0; i < cols; i++) {
      const v = base + Math.sin(i * 0.11 + p1) * amp + Math.sin(i * 0.31 + p2) * (amp * 0.45) + (r() - 0.5) * 0.9;
      heights.push(Math.max(2, Math.min(rows - 1, Math.round(v))));
    }
    if (!textured) {
      ctx.fillStyle = '#1b2c47';
      heights.forEach((hh, i) => ctx.fillRect(i * block, h - hh * block, block, hh * block));
      ctx.fillStyle = 'rgba(120,160,220,0.16)';
      heights.forEach((hh, i) => ctx.fillRect(i * block, h - hh * block, block, 3));
      return;
    }
    const grassSide = tex('grassSide');
    const dirt = tex('dirt');
    const stone = tex('stone');
    const ores = [tex('oreDiamond'), tex('oreGold'), tex('oreEmerald')];
    if (!grassSide || !dirt || !stone) return;
    heights.forEach((hh, i) => {
      for (let d = 0; d < hh; d++) {
        const y = h - (hh - d) * block;
        let t = d === 0 ? grassSide : d < 3 ? dirt : stone;
        if (d >= 4 && r() < 0.05) t = pick(r, ores) || stone;
        ctx.drawImage(t, i * block, y, block, block);
      }
    });
    // Daraxtlar
    const log = tex('log');
    const leaves = tex('leaves');
    for (let i = 3; i < cols - 3; i += 5 + Math.floor(r() * 5)) {
      const top = h - heights[i] * block;
      const trunk = 3 + Math.floor(r() * 2);
      for (let t = 1; t <= trunk; t++) ctx.drawImage(log, i * block, top - t * block, block, block);
      const crown = top - trunk * block;
      for (let dy = -2; dy <= 0; dy++) {
        const span = dy === -2 ? 1 : 2;
        for (let dx = -span; dx <= span; dx++) {
          if (dy === 0 && dx === 0) continue;
          if (r() < 0.12) continue;
          ctx.drawImage(leaves, (i + dx) * block, crown + dy * block, block, block);
        }
      }
      ctx.drawImage(leaves, i * block, crown - 3 * block, block, block);
    }
    // Pastga qarab sahifa fonida erib ketish
    const g = ctx.createLinearGradient(0, h * 0.35, 0, h);
    g.addColorStop(0, 'rgba(20,23,28,0)');
    g.addColorStop(1, 'rgba(20,23,28,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cnv.width, h);
  }

  // ---------- Bosh sahifa sahnasi ----------
  let heroState = null;

  function mountHero() {
    unmountHero();
    const stage = document.querySelector('.stage');
    if (!stage) return;
    const far = stage.querySelector('#hills-far');
    const near = stage.querySelector('#hills-near');
    const stars = stage.querySelector('.stars');
    const flies = stage.querySelector('.fireflies');
    const cube = stage.querySelector('.cube');
    const r = rng(5);

    const draw = () => {
      if (far) terrain(far, { block: 48, base: 3.6, amp: 1.6, seed: 4, textured: false });
      if (near) terrain(near, { block: 32, base: 3.4, amp: 1.5, seed: 9, textured: true });
    };
    draw();

    if (stars && !stars.childElementCount) {
      for (let i = 0; i < 70; i++) {
        const s = document.createElement('i');
        s.style.left = `${r() * 100}%`;
        s.style.top = `${r() * 62}%`;
        s.style.animationDelay = `${(r() * 4).toFixed(2)}s`;
        s.style.animationDuration = `${(2.5 + r() * 3).toFixed(2)}s`;
        if (r() < 0.2) s.className = 'big';
        stars.appendChild(s);
      }
    }
    if (flies && !flies.childElementCount && !reduceMotion) {
      for (let i = 0; i < 26; i++) {
        const f = document.createElement('i');
        f.style.left = `${r() * 100}%`;
        f.style.bottom = `${6 + r() * 26}%`;
        f.style.animationDelay = `${(-r() * 12).toFixed(2)}s`;
        f.style.animationDuration = `${(9 + r() * 9).toFixed(2)}s`;
        flies.appendChild(f);
      }
    }
    if (cube) {
      cube.style.setProperty('--tex-top', `url(${texUrl('grassTop')})`);
      cube.style.setProperty('--tex-side', `url(${texUrl('grassSide')})`);
      cube.style.setProperty('--tex-bottom', `url(${texUrl('dirt')})`);
    }
    hydrate(stage);

    // Sichqoncha bilan parallaks
    const layers = [...stage.querySelectorAll('[data-depth]')];
    let raf = 0;
    let tx = 0;
    let ty = 0;
    const onMove = (e) => {
      const rect = stage.getBoundingClientRect();
      tx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      ty = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    const apply = () => {
      raf = 0;
      layers.forEach((el) => {
        const d = Number(el.dataset.depth);
        el.style.transform = `translate3d(${(-tx * d).toFixed(1)}px, ${(-ty * d * 0.5).toFixed(1)}px, 0)`;
      });
    };
    if (!reduceMotion) stage.addEventListener('mousemove', onMove);

    let resizeTimer;
    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(draw, 150);
    };
    window.addEventListener('resize', onResize);

    heroState = { stage, onMove, onResize, raf: () => raf };
  }

  function unmountHero() {
    if (!heroState) return;
    heroState.stage.removeEventListener('mousemove', heroState.onMove);
    window.removeEventListener('resize', heroState.onResize);
    heroState = null;
  }

  // ---------- Umumiy effektlar ----------
  let observer;
  function reveal(root = document) {
    const items = [...root.querySelectorAll('.reveal:not(.in)')];
    if (!items.length) return;
    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('in'));
      return;
    }
    if (!observer) {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((en) => {
            if (en.isIntersecting) {
              en.target.classList.add('in');
              observer.unobserve(en.target);
            }
          });
        },
        { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
      );
    }
    items.forEach((el, i) => {
      el.style.transitionDelay = `${Math.min(i % 6, 5) * 70}ms`;
      observer.observe(el);
    });
  }

  // Kartalarning ozgina qiyshayishi (sichqoncha ustida)
  document.addEventListener('mousemove', (e) => {
    if (reduceMotion) return;
    const el = e.target.closest && e.target.closest('[data-tilt]');
    document.querySelectorAll('[data-tilt].tilting').forEach((n) => {
      if (n !== el) {
        n.classList.remove('tilting');
        n.style.transform = '';
      }
    });
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    el.classList.add('tilting');
    el.style.transform = `perspective(900px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg) translateY(-3px)`;
  });

  window.addEventListener('scroll', () => document.body.classList.toggle('scrolled', window.scrollY > 8), { passive: true });

  window.HyperScene = { mountHero, unmountHero, hydrate, reveal, sprite, blockIcon, texUrl };
})();
