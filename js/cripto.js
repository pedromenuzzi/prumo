// Cifra local (AES-256-GCM com chave derivada por PBKDF2). A frase-senha nunca sai do aparelho.
const ITERACOES = 600000;
const b64 = b => { let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const passar = (dados, fluxo) => new Response(new Blob([dados]).stream().pipeThrough(fluxo)).arrayBuffer();

async function derivar(senha, sal, iteracoes) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteracoes }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function cifrar(objeto, senha) {
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const claro = await passar(new TextEncoder().encode(JSON.stringify(objeto)), new CompressionStream('gzip'));
  const dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derivar(senha, sal, ITERACOES), claro);
  return JSON.stringify({ formato: 'prumo-cifrado', versao: 1, iteracoes: ITERACOES, sal: b64(sal), iv: b64(iv), dados: b64(dados) });
}
export async function decifrar(texto, senha) {
  let j; try { j = JSON.parse(texto); } catch { throw new Error('O arquivo sincronizado está corrompido.'); }
  if (j.formato !== 'prumo-cifrado') throw new Error('O arquivo sincronizado não foi criado pelo Prumo.');
  let claro;
  try { claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(j.iv) }, await derivar(senha, deB64(j.sal), j.iteracoes), deB64(j.dados)); }
  catch { throw new Error('Frase-senha incorreta. Use a mesma nos dois aparelhos.'); }
  return JSON.parse(new TextDecoder().decode(await passar(claro, new DecompressionStream('gzip'))));
}
export { b64, deB64 };
