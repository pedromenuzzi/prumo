// Servidor local só para desenvolvimento e teste: node ferramentas/servir.mjs [porta]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
const raiz = join(import.meta.dirname, '..'), porta = +(process.argv[2] ?? process.env.PORT ?? 5190);
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
createServer(async (req, res) => {
  const caminho = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), arq = join(raiz, caminho.endsWith(sep) ? join(caminho, 'index.html') : caminho);
  try { if (!arq.startsWith(raiz + sep)) throw 0; const b = await readFile(arq); res.writeHead(200, { 'Content-Type': TIPOS[extname(arq)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(b); }
  catch { res.writeHead(404).end('Não encontrado'); }
}).listen(porta, '127.0.0.1', () => console.log(`Prumo em http://localhost:${porta}`));
