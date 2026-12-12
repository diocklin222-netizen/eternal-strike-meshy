#!/usr/bin/env node
/* Gera dist/EternalStrike2027.html: o jogo inteiro num arquivo só (abre com duplo clique, sem servidor).
   Embute: meshy-texturas.js + as fotos-textura (JPEG em base64), meshy-terrorista.js + terrorista.glb.
   Uso:  node tools/build_single.mjs */
import fs from 'fs';
import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const rd = (f) => fs.readFileSync(path.join(root, f));
let html = rd('public/index.html').toString('utf8');
const inl = (js) => js.replace(/<\/script/gi, '<\\/script');

// 1) texturas
const dir = path.join(root, 'assets/textures'); const data = {};
for (const f of fs.readdirSync(dir)) if (f.endsWith('.jpg')) data[f.slice(0, -4)] = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64');
const texTag = '<script src="/meshy-texturas.js"></script>';
if (html.split(texTag).length !== 2) throw new Error('tag das texturas não encontrada');
html = html.split(texTag).join('<script>window.ES_TEX_DATA=' + JSON.stringify(data) + ';</script>\n<script>' + inl(rd('public/meshy-texturas.js').toString('utf8')) + '</script>');

// 2) terrorista
const mzTag = '<script src="/meshy-terrorista.js"></script>';
if (html.split(mzTag).length !== 2) throw new Error('tag do terrorista não encontrada');
const glb = rd('assets/models/terrorista.glb').toString('base64');
html = html.split(mzTag).join('<script>window.ES_TERRORISTA={url:"data:model/gltf-binary;base64,' + glb + '"};</script>\n<script>' + inl(rd('public/meshy-terrorista.js').toString('utf8')) + '</script>');

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/EternalStrike2027.html'), html);
console.log('dist/EternalStrike2027.html', (html.length / 1e6).toFixed(1), 'MB');
