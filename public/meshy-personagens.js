/* ============================================================================
 * Personagens Meshy — vestem um GLB rigado do Meshy no esqueleto do jogo:
 *   • TERRORISTA (time vermelho)  → /assets/models/terrorista.glb  → modelo "mz"
 *   • POLICIAL   (time azul)      → /assets/models/policia.glb     → modelo "mp"
 *
 * O jogo já anima TODAS as ações (correr, sprint, dash, deslizar, agachar,
 * pular, wallrun, mantle, aterrissar, mirar, morrer) num esqueleto de 15 "ossos"
 * (nv.update). Em vez de reanimar tudo, este plugin:
 *   1. lê o GLB — sem depender do GLTFLoader;
 *   2. classifica os ossos do Meshy (Hips, Spine, UpLeg, Arm, ForeArm...) e
 *      mapeia cada um para uma das 15 juntas do jogo, mesclando os pesos de skinning;
 *   3. ajusta escala/proporção (comprimento de pernas, tronco, braços) para as
 *      juntas do jogo — os pés ficam no chão e as mãos chegam na arma;
 *   4. registra o modelo no elenco do v4.0 (CAST.mz = vermelho, CAST.mp = azul).
 *
 * Se um GLB não existir ou der erro, nada muda: os modelos de código continuam (cada um é independente).
 * Desligar: ?mz=0 (terrorista) / ?mp=0 (policial).   Outro arquivo: ?mzurl=/assets/models/x.glb / ?mpurl=...
 * ========================================================================== */
(() => {
  'use strict';
  const E = window.__ES, C = window.ES_CHARS, CAST = window.ES_CAST;
  if (!E || !C || !C.kit || !CAST) return;
  const qs = new URLSearchParams(location.search);
  /* um registro por personagem: id no CAST, id da arma, GLB, altura-alvo e dados embutidos (versão de arquivo único) */
  const SPECS = [
    { id: 'mz', gun: 'mzg', tag: 'terrorista', param: 'mz', purl: 'mzurl', global: 'ES_MZ', cfg: Object.assign({ url: '/assets/models/terrorista.glb', height: 1.86 }, window.ES_TERRORISTA || {}) },
    { id: 'mp', gun: 'mpg', tag: 'policia', param: 'mp', purl: 'mpurl', global: 'ES_MP', cfg: Object.assign({ url: '/assets/models/policia.glb', height: 1.86 }, window.ES_POLICIA || {}) },
  ].filter(S => qs.get(S.param) !== '0');
  for (const S of SPECS) { const q = qs.get(S.purl); if (q && /^\/[\w\-./]+\.glb$/.test(q)) S.cfg.url = q; }
  const MOB = !!E.perf.isMobile;
  const { ak, Geo, Attr, Tex } = C.kit;
  const log = (...a) => console.info('[personagens]', ...a);

  /* ---------------------------------------------------------------- matemática (4x4 coluna-maior) */
  const mid = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const mmul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  const mT = (x, y, z) => { const m = mid(); m[12] = x; m[13] = y; m[14] = z; return m; };
  const mS = (x, y, z) => { const m = mid(); m[0] = x; m[5] = y; m[10] = z; return m; };
  const mtrs = (t, q, s) => {
    const [x, y, z, w] = q, x2 = x + x, y2 = y + y, z2 = z + z, xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    return [(1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0, (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0, (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0, t[0], t[1], t[2], 1];
  };
  const mpt = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
  const mvec = (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mean = list => { const s = [0, 0, 0]; for (const p of list) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; } return s.map(v => v / (list.length || 1)); };
  const minv = m => {
    const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
      b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06; if (!d) return mid(); d = 1 / d;
    return [(a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
      (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
      (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
      (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d];
  };
  /* rotação mais curta que leva o versor a no versor b */
  const arc = (a, b) => {
    const d = dot(a, b); if (d > 0.999999) return mid();
    let v, k;
    if (d < -0.999999) { const ax = Math.abs(a[0]) < .9 ? [1, 0, 0] : [0, 1, 0]; v = nrm(cross(a, ax)); /* 180° em torno de v */
      const [x, y, z] = v; return [2 * x * x - 1, 2 * x * y, 2 * x * z, 0, 2 * x * y, 2 * y * y - 1, 2 * y * z, 0, 2 * x * z, 2 * y * z, 2 * z * z - 1, 0, 0, 0, 0, 1]; }
    v = cross(a, b); k = (1 - d) / dot(v, v);
    const K = [[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]], R = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let t = 0; t < 3; t++) s += K[i][t] * K[t][j]; R[i][j] += K[i][j] + k * s; }
    return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, 0, 0, 0, 1];
  };

  /* ---------------------------------------------------------------- leitura do GLB */
  const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  const CT = { 5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255], 5122: [2, 'getInt16', 32767], 5123: [2, 'getUint16', 65535], 5125: [4, 'getUint32', 0], 5126: [4, 'getFloat32', 0] };
  async function readGLB(url) {
    const r = await fetch(url); if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
    const buf = await r.arrayBuffer(), dv = new DataView(buf);
    if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546C67) throw new Error('o arquivo não é um GLB');
    let off = 12, json = null, bin = null;
    while (off + 8 <= buf.byteLength) {
      const n = dv.getUint32(off, true), ty = dv.getUint32(off + 4, true);
      if (ty === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, n)));
      else if (ty === 0x004E4942 && !bin) bin = new Uint8Array(buf, off + 8, n);
      off += 8 + n;
    }
    if (!json || !bin) throw new Error('GLB sem JSON/BIN');
    return { json, bin, url };
  }
  function acc(G, i) {
    const a = G.json.accessors[i], n = NC[a.type], [sz, fn, mx] = CT[a.componentType], out = new Float32Array(a.count * n);
    if (a.sparse) throw new Error('accessor "sparse" não suportado');
    if (a.bufferView != null) {
      const bv = G.json.bufferViews[a.bufferView], base = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * sz, dv = new DataView(G.bin.buffer, G.bin.byteOffset, G.bin.byteLength);
      for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) { let v = dv[fn](base + k * stride + c * sz, true); if (a.normalized && mx) v = Math.max(v / mx, -1); out[k * n + c] = v; }
    }
    return out;
  }
  async function readImage(G, texIndex) {
    const t = G.json.textures[texIndex], im = G.json.images[t.source]; let blob;
    if (im.bufferView != null) { const bv = G.json.bufferViews[im.bufferView]; blob = new Blob([G.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)], { type: im.mimeType || 'image/png' }); }
    else if (im.uri) blob = await (await fetch(/^data:/.test(im.uri) ? im.uri : new URL(im.uri, new URL(G.url, location.href)).href)).blob();
    else throw new Error('imagem do GLB sem dados');
    const url = URL.createObjectURL(blob), img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url); return img;
  }

  /* ---------------------------------------------------------------- classificação dos ossos */
  const kindOf = nm => {
    const n = String(nm || '').toLowerCase().replace(/^.*(mixamorig|bip\d*|armature)[:_.\-| ]*/, '').replace(/[^a-z0-9]/g, '');
    if (/toe|ball/.test(n)) return 'toe';
    if (/foot|ankle|heel/.test(n)) return 'foot';
    if (/thigh|upleg|upperleg/.test(n)) return 'thigh';
    if (/calf|shin|lowerleg|knee/.test(n) || /^(left|right|l|r)?leg\d*$/.test(n) || /^leg(l|r|left|right)?\d*$/.test(n)) return 'calf';
    if (/forearm|lowerarm|elbow/.test(n)) return 'forearm';
    if (/hand|wrist|finger|thumb|index|middle|ring|pinky|palm/.test(n)) return 'hand';
    if (/upperarm|uparm/.test(n) || /^(left|right|l|r)?arm\d*$/.test(n) || /^arm(l|r|left|right)?\d*$/.test(n)) return 'upperarm';
    if (/clavicle|shoulder|collar|scapula/.test(n)) return 'clav';
    if (/neck/.test(n)) return 'neck';
    if (/head|skull|jaw|eye|hair|ear|nose/.test(n)) return 'head';
    if (/hips|pelvis/.test(n)) return 'hips';
    if (/spine|chest|torso|abdomen|waist|stomach|breast/.test(n)) return 'spine';
    return null;
  };
  /* juntas do jogo: 0 quadril | 1,4 coxa E/D | 2,5 joelho | 3,6 pé | 7 tronco | 8 pescoço | 9 cabeça | 10,12 ombro | 11,13 cotovelo | 14 arma */
  const SLOT = { hips: [0, 0], spine: [7, 7], clav: [7, 7], neck: [8, 8], head: [9, 9], thigh: [1, 4], calf: [2, 5], foot: [3, 6], toe: [3, 6], upperarm: [10, 12], forearm: [11, 13], hand: [11, 13] };

  /* ---------------------------------------------------------------- monta tudo a partir do GLB */
  async function build(G, HEIGHT) {
    const J = G.json, nodes = J.nodes, N = nodes.length;
    const parent = new Array(N).fill(-1); nodes.forEach((n, i) => (n.children || []).forEach(c => { parent[c] = i; }));
    const local = nodes.map(n => n.matrix ? n.matrix.slice() : mtrs(n.translation || [0, 0, 0], n.rotation || [0, 0, 0, 1], n.scale || [1, 1, 1]));
    const world = new Array(N), W = i => world[i] || (world[i] = parent[i] < 0 ? local[i] : mmul(W(parent[i]), local[i]));
    const depth = i => { let d = 0; for (let p = parent[i]; p >= 0; p = parent[p]) d++; return d; };

    /* --- tipo de cada nó (com herança do ancestral) --- */
    const kind = new Array(N);
    const kindOfNode = i => { if (kind[i] !== undefined) return kind[i]; let k = kindOf(nodes[i].name); if (!k && parent[i] >= 0) k = kindOfNode(parent[i]); return (kind[i] = k || null); };
    for (let i = 0; i < N; i++) kindOfNode(i);

    /* --- vértices em pose de bind (hierarquia + matrizes inversas de bind) --- */
    const prims = [];
    nodes.forEach((n, ni) => {
      if (n.mesh == null) return;
      if (n.skin == null) { log('malha sem skin ignorada:', n.name); return; }
      const skin = J.skins[n.skin], ibm = acc(G, skin.inverseBindMatrices);
      const M = skin.joints.map((jn, k) => mmul(W(jn), Array.from(ibm.subarray(k * 16, k * 16 + 16))));
      for (const p of J.meshes[n.mesh].primitives) {
        if ((p.mode ?? 4) !== 4 || p.attributes.JOINTS_0 == null) continue;
        prims.push({ p, skin, M, pos: acc(G, p.attributes.POSITION), nor: p.attributes.NORMAL != null ? acc(G, p.attributes.NORMAL) : null, uv: p.attributes.TEXCOORD_0 != null ? acc(G, p.attributes.TEXCOORD_0) : null, jt: acc(G, p.attributes.JOINTS_0), wt: acc(G, p.attributes.WEIGHTS_0), idx: p.indices != null ? acc(G, p.indices) : null });
      }
    });
    if (!prims.length) throw new Error('o GLB não tem malha com skin (precisa estar RIGADO)');
    let nv = 0; for (const q of prims) nv += q.pos.length / 3;
    const P = new Float64Array(nv * 3), Nn = new Float64Array(nv * 3), UV = new Float32Array(nv * 2), SJ = new Int32Array(nv * 4), SW = new Float32Array(nv * 4), IDX = [];
    let vo = 0;
    for (const q of prims) {
      const n = q.pos.length / 3;
      for (let v = 0; v < n; v++) {
        const p = [q.pos[v * 3], q.pos[v * 3 + 1], q.pos[v * 3 + 2]], nn = q.nor ? [q.nor[v * 3], q.nor[v * 3 + 1], q.nor[v * 3 + 2]] : [0, 1, 0];
        let sw = 0; const acc3 = [0, 0, 0], accn = [0, 0, 0];
        for (let k = 0; k < 4; k++) {
          const w = q.wt[v * 4 + k]; if (w <= 0) continue; const jn = q.skin.joints[q.jt[v * 4 + k]], m = q.M[q.jt[v * 4 + k]];
          const a = mpt(m, p), b = mvec(m, nn); for (let c = 0; c < 3; c++) { acc3[c] += w * a[c]; accn[c] += w * b[c]; } sw += w;
          SJ[(vo + v) * 4 + k] = jn; SW[(vo + v) * 4 + k] = w;
        }
        if (sw < 1e-6) { const m = q.M[0]; const a = mpt(m, p); acc3[0] = a[0]; acc3[1] = a[1]; acc3[2] = a[2]; sw = 1; SJ[(vo + v) * 4] = q.skin.joints[0]; SW[(vo + v) * 4] = 1; }
        for (let c = 0; c < 3; c++) { P[(vo + v) * 3 + c] = acc3[c] / sw; Nn[(vo + v) * 3 + c] = accn[c]; }
        if (q.uv) { UV[(vo + v) * 2] = q.uv[v * 2]; UV[(vo + v) * 2 + 1] = q.uv[v * 2 + 1]; }
      }
      if (q.idx) for (let i = 0; i < q.idx.length; i++) IDX.push(q.idx[i] + vo); else for (let i = 0; i < n; i++) IDX.push(i + vo);
      vo += n;
    }

    /* --- juntas do skin e orientação (cima = +Y, frente = -Z, como o jogo) --- */
    const jointNodes = new Set(); for (const q of prims) q.skin.joints.forEach(j => jointNodes.add(j));
    const jp = {}; for (const j of jointNodes) { const m = W(j); jp[j] = [m[12], m[13], m[14]]; }
    const byKind = (k, filt) => [...jointNodes].filter(j => kind[j] === k && (!filt || filt(j)));
    const hipsN = byKind('hips').sort((a, b) => depth(a) - depth(b))[0];
    const headN = byKind('head').sort((a, b) => depth(a) - depth(b))[0];
    if (hipsN == null || headN == null) throw new Error('não achei os ossos Hips/Head no rig');
    let R = arc(nrm(sub(jp[headN], jp[hipsN])), [0, 1, 0]);
    const feet = [...byKind('foot'), ...byKind('toe')].filter(j => kind[j] === 'foot'), toes = byKind('toe');
    let fwd = [0, 0, 1];
    if (feet.length && toes.length) { const f = mvec(R, sub(mean(toes.map(j => jp[j])), mean(feet.map(j => jp[j])))); f[1] = 0; if (len(f) > 0.01 * Math.abs(jp[headN][1] - jp[hipsN][1]) / 1.5) fwd = nrm(f); }
    else { /* sem dedos: a frente da malha é o lado do nariz/mãos; assume +Z (padrão glTF) */ }
    R = mmul(arc(fwd, [0, 0, -1]), R);
    const rj = {}; for (const j of jointNodes) rj[j] = mpt(R, jp[j]);
    for (let v = 0; v < nv; v++) { const a = mpt(R, [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]), b = nrm(mvec(R, [Nn[v * 3], Nn[v * 3 + 1], Nn[v * 3 + 2]])); for (let c = 0; c < 3; c++) { P[v * 3 + c] = a[c]; Nn[v * 3 + c] = b[c]; } }
    let minY = Infinity, maxY = -Infinity; for (let v = 0; v < nv; v++) { minY = Math.min(minY, P[v * 3 + 1]); maxY = Math.max(maxY, P[v * 3 + 1]); }
    const Hm = maxY - minY, hx = rj[hipsN][0];
    const side = j => rj[j][0] < hx ? 0 : 1; /* personagem olha para -Z: esquerda = -X */

    /* --- juntas principais do Meshy --- */
    const pick = (k, s) => byKind(k, j => s == null || side(j) === s).sort((a, b) => depth(a) - depth(b) || rj[b][1] - rj[a][1])[0];
    const M = {}, miss = [];
    const need = (slot, node, what) => { if (node == null) miss.push(what); else M[slot] = rj[node]; };
    need(0, hipsN, 'Hips'); need(9, headN, 'Head');
    const spineN = byKind('spine').sort((a, b) => rj[a][1] - rj[b][1])[0];
    need(7, spineN, 'Spine'); let neckN = pick('neck'); if (neckN == null) { const up = byKind('spine').sort((a, b) => rj[b][1] - rj[a][1])[0]; neckN = up; } need(8, neckN, 'Neck');
    const sl = (k, s) => SLOT[k][s];
    const wrist = [null, null], palm = [0, 0];
    for (let s = 0; s < 2; s++) {
      need(sl('thigh', s), pick('thigh', s), 'UpLeg'); need(sl('calf', s), pick('calf', s), 'Leg'); need(sl('foot', s), pick('foot', s), 'Foot');
      need(sl('upperarm', s), pick('upperarm', s), 'Arm'); need(sl('forearm', s), pick('forearm', s), 'ForeArm');
      wrist[s] = pick('hand', s); if (wrist[s] == null) miss.push('Hand');
    }
    if (miss.length) throw new Error('ossos não encontrados no rig: ' + [...new Set(miss)].join(', '));
    const wp = wrist.map(w => rj[w]);
    for (let s = 0; s < 2; s++) { const fingers = byKind('hand', j => side(j) === s && j !== wrist[s]).map(j => rj[j]); palm[s] = fingers.length ? 0.6 * len(sub(mean(fingers), wp[s])) : 0.04; }
    const ankleH = (M[3][1] + M[6][1]) / 2 - minY;

    /* --- juntas do jogo (pose de repouso do modelo procedural) --- */
    const gm = (C.dolls[0] || {}).model; if (!gm) throw new Error('modelo base do jogo indisponível');
    const gj = [gm.hips, gm.legL.thigh, gm.legL.knee, gm.legL.foot, gm.legR.thigh, gm.legR.knee, gm.legR.foot, gm.torso, gm.neck, gm.head, gm.armL.sh, gm.armL.el, gm.armR.sh, gm.armR.el];
    const Gp = gj.map(n => { let x = 0, y = 0, z = 0; for (let o = n; o && o !== gm.root; o = o.parent) { x += o.position.x; y += (o === gm.hips ? .98 : o.position.y); z += o.position.z; } return [x, y, z]; });
    const GL = (a, b) => len(sub(Gp[b], Gp[a]));
    const ML = (a, b) => len(sub(M[b], M[a]));
    const HAND_END = .27; /* distância cotovelo → centro da mão no jogo */

    /* --- escala global k: minimiza a deformação (em log) entre o rig do Meshy e o do jogo --- */
    const scaleSet = k => {
      const dlt = k * ankleH - Gp[3][1], s = [];
      const sc = (a, b, g, extra = 0) => g / (k * (ML(a, b) + extra));
      s[0] = sc(0, 7, GL(0, 7)); s[7] = sc(7, 8, GL(7, 8)); s[8] = sc(8, 9, GL(8, 9)); s[9] = 1;
      for (let q = 0; q < 2; q++) {
        s[1 + q * 3] = sc(1 + q * 3, 2 + q * 3, GL(1 + q * 3, 2 + q * 3)); s[2 + q * 3] = (GL(2 + q * 3, 3 + q * 3) - dlt) / (k * ML(2 + q * 3, 3 + q * 3)); s[3 + q * 3] = 1;
        s[10 + q * 2] = sc(10 + q * 2, 11 + q * 2, GL(10 + q * 2, 11 + q * 2)); s[11 + q * 2] = HAND_END / (k * (len(sub(wp[q], M[11 + q * 2])) + palm[q]));
      }
      return { s, dlt };
    };
    const wts = [GL(0, 7), GL(7, 8), GL(8, 9), .42, .43, .42, .43, .27, .27, .27, .27];
    const cost = k => { const { s } = scaleSet(k), v = [s[0], s[7], s[8], s[1], s[2], s[4], s[5], s[10], s[11], s[12], s[13]]; return v.reduce((a, x, i) => a + wts[i] * Math.log(Math.max(.05, x)) ** 2, 0); };
    const k0 = HEIGHT / Hm; let kb = k0, cb = Infinity;
    for (let i = 0; i <= 160; i++) { const k = k0 * (.9 + i * .22 / 160); if (k * Hm < 1.72 || k * Hm > 1.95) continue; const c = cost(k); if (c < cb) { cb = c; kb = k; } }
    const { s: S, dlt } = scaleSet(kb);
    const clamp = x => Math.max(.72, Math.min(1.45, x));

    /* --- matrizes inversas de bind por junta do jogo --- */
    const down = [0, -1, 0], IB = [];
    const limb = [1, 2, 4, 5, 10, 11, 12, 13];
    const childPos = i => ({ 1: M[2], 2: M[3], 4: M[5], 5: M[6], 10: M[11], 11: wp[0], 12: M[13], 13: wp[1] }[i]);
    for (let i = 0; i < 14; i++) {
      const Jk = [M[i][0] * kb, M[i][1] * kb, M[i][2] * kb];
      let Rinv = mid(); if (limb.includes(i)) Rinv = arc(nrm(sub(childPos(i), M[i])), down);
      let m = mmul(Rinv, mmul(mS(1, clamp(S[i]), 1), mmul(mS(kb, kb, kb), mT(-M[i][0], -M[i][1], -M[i][2]))));
      if (i === 3 || i === 6) m = mmul(mT(0, dlt, 0), m);
      IB.push(Float32Array.from(m)); void Jk;
    }
    IB.push(Float32Array.from(mid())); /* arma: matriz da junta */

    /* --- geometria final (posições em metros, relativas ao Meshy, pés em y=0) --- */
    const fix = new Float32Array(nv * 3), fn = new Float32Array(nv * 3);
    for (let v = 0; v < nv; v++) for (let c = 0; c < 3; c++) { fix[v * 3 + c] = P[v * 3 + c]; fn[v * 3 + c] = Nn[v * 3 + c]; }
    /* os vértices ficam no espaço do Meshy (sem escala); a escala k já está dentro de IB */
    const joint2slot = new Map();
    for (const j of jointNodes) { const k = kind[j]; if (!k) { joint2slot.set(j, 0); continue; } const sd = ['hips', 'spine', 'clav', 'neck', 'head'].includes(k) ? 0 : side(j); joint2slot.set(j, SLOT[k][sd]); }
    const SI = new Float32Array(nv * 4), SWf = new Float32Array(nv * 4);
    for (let v = 0; v < nv; v++) {
      const m = new Map(); let tot = 0;
      for (let k = 0; k < 4; k++) { const w = SW[v * 4 + k]; if (w <= 0) continue; const sl2 = joint2slot.get(SJ[v * 4 + k]); m.set(sl2, (m.get(sl2) || 0) + w); tot += w; }
      const arr = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4); let t2 = arr.reduce((a, e) => a + e[1], 0) || 1;
      arr.forEach(([s2, w], k) => { SI[v * 4 + k] = s2; SWf[v * 4 + k] = w / t2; }); void tot;
    }
    const info = { k: +kb.toFixed(3), altura: +(kb * Hm).toFixed(3), tornozelo: +(ankleH * kb).toFixed(3), deltaPe: +dlt.toFixed(3), escalas: S.map(x => +x.toFixed(2)), vertices: nv, triangulos: IDX.length / 3, ossosMeshy: jointNodes.size };
    return { P: fix, Nn: fn, UV, SI, SWf, IDX, IB, info, prims };
  }

  async function makeTexture(G, prims) {
    const pr = prims[0].p, mat = pr.material != null ? G.json.materials[pr.material] : null;
    const bc = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorTexture; if (!bc) return null;
    const img = await readImage(G, bc.index), max = MOB ? 1024 : 2048, sc = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement('canvas'); cv.width = Math.max(4, Math.round(img.width * sc)); cv.height = Math.max(4, Math.round(img.height * sc));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const t = new Tex(cv); t.flipY = false; t.colorSpace = 'srgb'; t.anisotropy = MOB ? 2 : 8; t.needsUpdate = true; return t;
  }

  /* ---------------------------------------------------------------- registro no elenco do jogo */
  let hooked = false;
  async function load(S) {
    const G = await readGLB(S.cfg.url), B = await build(G, S.cfg.height), tex = await makeTexture(G, B.prims);
    let geo = null;
    const geometry = () => {
      if (geo) return geo;
      const g = new Geo, f = (n, a, s) => g.setAttribute(n, new Attr(a, s));
      f('position', B.P, 3); f('normal', B.Nn, 3); f('uv', B.UV, 2); f('skinIndex', B.SI, 4); f('skinWeight', B.SWf, 4); g.setIndex(B.IDX);
      return (geo = g);
    };
    const mod = function () { };
    mod.custom = () => geometry();
    mod.invBind = B.IB;
    mod.gun = S.gun;
    mod.material = d => {
      if (!d[S.id]) {
        const s = d.std, m = new s.constructor({ map: tex, vertexColors: false, roughness: .8, metalness: .05 });
        m.onBeforeCompile = s.onBeforeCompile; m.userData.rim = s.userData.rim; d[S.id] = { m };
      }
      return E.perf.liteActive ? E.perf._lite(d[S.id].m) : d[S.id].m;
    };
    CAST[S.gun] = b => { ak(b); };
    /* hit-flash e cor de time do material próprio seguem o material original do boneco */
    if (!hooked) {
      hooked = true;
      const up = E.scene.updateMatrixWorld;
      E.scene.updateMatrixWorld = function (f) {
        for (const d of C.dolls) {
          const own = d.custom && d[d.key]; if (!own || !own.m || !ids.has(d.key)) continue;
          const m = own.m, s = d.std; m.emissive.copy(s.emissive); m.emissiveIntensity = s.emissiveIntensity;
          const l = m.userData.lite; if (l && l.userData.rim && s.userData.rim) l.userData.rim.color.copy(s.userData.rim.color);
        }
        return up.call(this, f);
      };
    }
    CAST[S.id] = mod; mod.ready = true;
    window[S.global] = { info: B.info, url: S.cfg.url };
    log(S.tag, 'pronto', B.info);
    C.assign(); C.dolls.forEach(d => { d.lod = -1; });
  }
  const ids = new Set(SPECS.map(S => S.id));
  for (const S of SPECS) load(S).catch(e => { console.warn(`[personagens] ${S.tag} não carregou — mantendo o modelo padrão.`, e); });
})();
