// Servidor local: serve o jogo e faz a ponte segura com a API do Meshy.
// A chave (MESHY_API_KEY) fica só aqui, no servidor — nunca no navegador.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const ASSETS = path.join(ROOT, 'assets');
const MODELS = path.join(ASSETS, 'models');

// --- carrega .env (sem dependências) ---
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
    if (m && !line.trim().startsWith('#') && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* sem .env: usa variáveis do ambiente */ }

const PORT = +process.env.PORT || 3000;
const KEY = process.env.MESHY_API_KEY || '';
const MESHY = 'https://api.meshy.ai';

// endpoints do Meshy que expomos (lista fechada)
const ROUTES = {
  'text-to-3d': '/openapi/v2/text-to-3d',
  'image-to-3d': '/openapi/v1/image-to-3d',
};
// só baixamos arquivos de hosts do Meshy
const DOWNLOAD_HOSTS = /^(assets\.meshy\.ai|[a-z0-9-]+\.meshy\.ai)$/i;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ico': 'image/x-icon',
};

const json = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
};

const readBody = (req, limit = 12 * 1024 * 1024) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('corpo grande demais')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});

// limite simples: 30 requisições / minuto por IP (protege seus créditos)
const hits = new Map();
const limited = ip => {
  const now = Date.now(), arr = (hits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now); hits.set(ip, arr); return arr.length > 30;
};

async function meshy(method, route, body) {
  const r = await fetch(MESHY + route, {
    method,
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = { message: text }; }
  return { status: r.status, data };
}

async function handleApi(req, res, url) {
  if (limited(req.socket.remoteAddress || '?')) return json(res, 429, { message: 'Muitas requisições, aguarde um minuto.' });
  if (!KEY) return json(res, 500, { message: 'MESHY_API_KEY não configurada. Crie o arquivo .env (veja .env.example).' });

  const parts = url.pathname.replace(/^\/api\/meshy\/?/, '').split('/').filter(Boolean);

  // GET /api/meshy/download?url=...&name=arquivo.glb  → baixa e salva em assets/models
  if (parts[0] === 'download' && req.method === 'GET') {
    const target = new URL(url.searchParams.get('url') || '');
    if (target.protocol !== 'https:' || !DOWNLOAD_HOSTS.test(target.hostname)) return json(res, 400, { message: 'URL não permitida.' });
    const r = await fetch(target);
    if (!r.ok) return json(res, 502, { message: 'Falha ao baixar o arquivo.' });
    const buf = Buffer.from(await r.arrayBuffer());
    const name = (url.searchParams.get('name') || '').replace(/[^\w.-]/g, '_');
    if (name && url.searchParams.get('save') === '1') {
      fs.mkdirSync(MODELS, { recursive: true });
      fs.writeFileSync(path.join(MODELS, name), buf);
    }
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name || 'modelo.glb'}"` });
    return res.end(buf);
  }

  const route = ROUTES[parts[0]];
  if (!route) return json(res, 404, { message: 'Rota desconhecida.' });

  if (req.method === 'POST' && parts.length === 1) {            // criar tarefa
    const body = JSON.parse((await readBody(req)) || '{}');
    const out = await meshy('POST', route, body);
    return json(res, out.status, out.data);
  }
  if (req.method === 'GET' && parts.length === 2) {             // consultar tarefa
    const id = parts[1].replace(/[^\w-]/g, '');
    const out = await meshy('GET', `${route}/${id}`);
    return json(res, out.status, out.data);
  }
  json(res, 405, { message: 'Método não permitido.' });
}

function serveStatic(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  if (rel.includes('\0')) { res.writeHead(400); return res.end(); }
  if (rel === '/') rel = '/index.html';
  // /assets/... vem da pasta assets/ (e SÓ dela); o resto de public/.
  // Importante: o limite é a pasta, não a raiz do projeto — senão "/assets/..%2f.env" vazaria a chave do Meshy.
  const base = rel.startsWith('/assets/') ? ASSETS : PUBLIC;
  const file = path.resolve(base, '.' + (rel.startsWith('/assets/') ? rel.slice('/assets'.length) : rel));
  if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Não encontrado'); }
    // revalida sempre (arquivos grandes como o GLB e o index.html respondem 304 se não mudaram)
    const since = Date.parse(req.headers['if-modified-since'] || '');
    const headers = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Last-Modified': st.mtime.toUTCString() };
    if (since && Math.floor(st.mtimeMs / 1000) <= Math.floor(since / 1000)) { res.writeHead(304, headers); return res.end(); }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    fs.createReadStream(file).pipe(res);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/meshy')) return await handleApi(req, res, url);
    serveStatic(req, res, url);
  } catch (e) {
    json(res, 500, { message: e.message });
  }
}).listen(PORT, () => {
  console.log(`Eternal Strike:   http://localhost:${PORT}/`);
  console.log(`Meshy Studio:     http://localhost:${PORT}/meshy-studio.html`);
  if (!KEY) console.log('⚠  MESHY_API_KEY ausente — crie o .env (veja .env.example)');
});
