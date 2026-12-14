/* =====================================================================
   Eternal Strike 2027 — BIBLIOTECA DE TEXTURAS REAIS (geradas no Meshy)
   ---------------------------------------------------------------------
   Cada material do mapa (reboco, arenito, tijolo, madeira, asfalto...) é uma foto-textura
   gerada pelo Meshy (text-to-image) e costurada para repetir sem emenda (tools/make_tileable.py).
   Os pintores de textura do jogo (canvas) chamam  ES_TEX.paint(g, tamanho, 'nome', opções)
   e continuam desenhando por cima (janelas, faixas, rachaduras, marcações de rua...).

   • Carregamento sob demanda: só baixa o que o mapa atual usa.
   • Se a imagem ainda não chegou, o pintor desenha o visual antigo e, quando ela chega,
     a textura é repintada sozinha (sem travar, sem tela preta).
   • Mapas normais (relevo) vêm de <nome>_n.jpg e entram nos materiais com luz (Lambert/Standard).
   • Desligar tudo: ?tx=0 na URL.   Outra pasta: window.ES_TEX_BASE = '/outra/pasta/'.
   ===================================================================== */
(() => {
  'use strict';
  if (window.ES_TEX) return;
  const qs = new URLSearchParams(location.search);
  const OFF = qs.get('tx') === '0';
  const MOB = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const BASE = window.ES_TEX_BASE || '/assets/textures/';
  const DATA = window.ES_TEX_DATA || null;            // versão "arquivo único": imagens embutidas em base64
  const lib = Object.create(null);                    // nome -> { img, ok, nimg, nok }
  const recs = [];                                    // texturas que pediram imagem
  const nrmTex = Object.create(null);                 // nome -> THREE.Texture (mapa normal)
  let miss = false, nrm = null, flushQ = false, T = null;

  const get = (n) => {
    let e = lib[n]; if (e) return e;
    e = lib[n] = { img: new Image(), ok: false, nimg: null, nok: false };
    e.img.decoding = 'async';
    e.img.onload = () => {
      if (MOB && e.img.naturalWidth > 512) {              // celular: guarda só 512 px (4x menos memória)
        try { const c = document.createElement('canvas'); c.width = c.height = 512; c.getContext('2d').drawImage(e.img, 0, 0, 512, 512); e.img = c; } catch (_) {}
      }
      e.ok = true; queue();
    };
    e.img.onerror = () => { console.warn('[texturas] não carregou', n); };
    e.img.src = DATA && DATA[n] ? DATA[n] : BASE + n + '.jpg';
    return e;
  };
  const getN = (n) => {
    const e = get(n); if (e.nimg) return e;
    const ni = e.nimg = new Image(); ni.decoding = 'async';
    ni.onload = () => { e.nok = true; queue(); };
    ni.src = DATA && DATA[n + '_n'] ? DATA[n + '_n'] : BASE + n + '_n.jpg';
    return e;
  };

  /* desenha a foto-textura cobrindo (ou parte de) o canvas. Retorna true se desenhou. */
  const paint = (g, s, name, o = {}) => {
    if (OFF) { return false; }
    const e = get(name);
    if (o.nrm !== null && !nrm) nrm = o.nrm || name;
    if (o.nrm !== null) getN(o.nrm || name);
    if (!e.ok) { miss = true; return false; }
    const x = o.x || 0, y = o.y || 0, w = o.w || s, h = o.h || s;
    const clip = () => { if (o.rect) { g.beginPath(); g.rect(o.rect[0], o.rect[1], o.rect[2], o.rect[3]); g.clip(); } };
    g.save(); clip();
    g.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
    if (o.mode) g.globalCompositeOperation = o.mode;
    const rep = o.rep || 1;
    if (o.shift) { const ox = Math.random() * w, oy = Math.random() * h; for (const dx of [0, -w]) for (const dy of [0, -h]) g.drawImage(e.img, x + ox + dx, y + oy + dy, w, h); }   // deslocamento aleatório: casas diferentes não repetem o mesmo desenho
    else if (rep === 1) g.drawImage(e.img, x, y, w, h);
    else { const tw = w / rep, th = h / rep; for (let i = 0; i < rep; i++) for (let j = 0; j < rep; j++) g.drawImage(e.img, x + i * tw, y + j * th, tw, th); }
    g.restore();
    if (o.tint) {                                        // colore mantendo o relevo da foto
      g.save(); clip();
      g.globalCompositeOperation = o.tmode || 'multiply'; g.globalAlpha = o.talpha === undefined ? 1 : o.talpha;
      g.fillStyle = o.tint; g.fillRect(o.rect ? o.rect[0] : x, o.rect ? o.rect[1] : y, o.rect ? o.rect[2] : w, o.rect ? o.rect[3] : h); g.restore();
    }
    return true;
  };

  /* gancho do hr() do jogo: registra textura + pintor para repintar quando as imagens chegarem */
  const begin = () => { miss = false; nrm = null; };
  const track = (tex, fn, size, cv) => {
    if (nrm) { tex.userData = tex.userData || {}; tex.userData.nrm = nrm; }
    if (miss) recs.push({ tex, fn, size, cv });
    if (nrm || miss) queue();
  };
  const hooks = [];
  const queue = () => { if (flushQ) return; flushQ = true; setTimeout(flush, 30); };
  const flush = () => {
    flushQ = false;
    const bs = window.__BRSget ? window.__BRSget() : null;   // repintar não pode mexer na semente do mapa do Battle Royale
    for (let i = recs.length - 1; i >= 0; i--) {
      const r = recs[i]; begin();
      const g = r.cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, r.cv.width, r.cv.height);
      r.fn(g, r.size);
      if (nrm) { r.tex.userData = r.tex.userData || {}; r.tex.userData.nrm = nrm; }
      r.tex.needsUpdate = true;
      if (!miss) recs.splice(i, 1);
    }
    if (bs !== null && window.__BRSset) window.__BRSset(bs);
    scan();
    for (const h of hooks) { try { h(); } catch (_) {} }   // ex.: materiais das casas do BR repintam suas fotos
  };

  /* mapas normais: entram nos materiais com iluminação real */
  const normalFor = (name, ref) => {
    const e = lib[name]; if (!e || !e.nok) return null;
    if (nrmTex[name]) return nrmTex[name];
    const Tx = ref.constructor, t = new Tx(e.nimg);
    t.wrapS = ref.wrapS; t.wrapT = ref.wrapT; t.anisotropy = Math.min(ref.anisotropy || 4, MOB ? 2 : 8); t.needsUpdate = true;
    return nrmTex[name] = t;
  };
  const scan = () => {
    const E = window.__ES; if (!E || !E.scene || OFF) return;
    const seen = scan.seen || (scan.seen = new WeakSet());
    const fix = (m) => {
      if (!m || seen.has(m) || !m.map || !m.map.userData || !m.map.userData.nrm) return;
      if (!(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial)) { return; }
      if (m.normalMap) { seen.add(m); return; }
      const t = normalFor(m.map.userData.nrm, m.map); if (!t) return;
      m.normalMap = t; m.normalScale && m.normalScale.set(m.map.userData.nrmK || 1, m.map.userData.nrmK || 1);
      m.needsUpdate = true; seen.add(m);
    };
    E.scene.traverse((o) => { if (o.isMesh && o.material) { if (Array.isArray(o.material)) o.material.forEach(fix); else fix(o.material); } if (o.userData) { fix(o.userData.litMat); } });
  };
  /* depois que o motor ligar: varre o cenário algumas vezes e a cada troca de mapa */
  let tries = 0, bound = false; const iv = setInterval(() => { const E = window.__ES; if (E && E.events && !bound) { bound = true; E.events.on('mapChange', () => { setTimeout(scan, 400); setTimeout(scan, 2500); }); } scan(); if (++tries > 40) clearInterval(iv); }, 1500);

  window.ES_TEX = {
    hooks,
    off: OFF, mob: MOB, size: (n) => (MOB ? Math.max(256, n >> 1) : n),
    paint, begin, track, scan, lib, get,
    has: (n) => !OFF && !!(lib[n] && lib[n].ok),
    preload: (names) => { if (!OFF) names.forEach((n) => get(n)); },
  };
  /* baixa em segundo plano só o que o modo escolhido no lobby vai usar (o jogo não espera por nada) */
  const SETS = {
    fav: ['concrete_slab', 'brick_red', 'plaster_neutral', 'concrete_raw', 'corrugated_metal', 'painted_steel', 'wood_planks', 'roof_tiles'],
    bomb: ['sandstone_paving', 'sand_ground', 'plaster_ochre', 'plaster_cream', 'limestone_blocks', 'fabric_canvas', 'rug_persian', 'wood_planks'],
    br: ['asphalt_worn', 'concrete_slab', 'concrete_raw', 'grass_lawn', 'dirt_packed', 'plaster_neutral', 'brick_red', 'roof_tiles', 'corrugated_metal', 'painted_steel', 'wood_planks', 'ceramic_tile', 'rock_cliff', 'beach_sand',
         'brick_dark', 'white_brick', 'facade_panel', 'clinic_floor', 'marble_floor', 'parquet', 'terracotta_floor', 'log_wall', 'rust_roof', 'epoxy_floor', 'gravel_yard'],
  };
  const pre = (set) => { if (OFF) return; (SETS[set] || []).forEach((n) => { if (n === 'rug_persian') get(n); else getN(n); }); };
  const setOf = (m) => (m === 'bomb' ? 'bomb' : m === 'br' || m === 'brr' ? 'br' : 'fav');
  window.ES_TEX.preloadSet = pre;
  document.addEventListener('click', (e) => { const c = e.target && e.target.closest && e.target.closest('[data-mode]'); if (c) pre(setOf(c.getAttribute('data-mode'))); }, true);
  (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => pre('fav'));
})();
