// Lê o texto de PDFs gerados por sistema (extratos), célula por célula e com a posição na página. Não lê PDF escaneado.
const LATIN = new TextDecoder('windows-1252');
const TEXTO = String.raw`\((?:\\[\s\S]|[^\\()])*\)`, NUM = String.raw`(-?[\d.]+)\s+`;
const TOKENS = new RegExp(`${TEXTO}\\s*Tj|\\[(?:${TEXTO}|[^\\]()])*\\]\\s*TJ|\\bBT\\b|${NUM}${NUM}Td\\b|${NUM.repeat(6)}Tm\\b`, 'g');
const ESCAPES = { n: '\n', r: '', t: ' ', b: '', f: '' };
const decodificar = t => t.slice(1, -1).replace(/\\(\d{1,3}|\r?\n|[\s\S])/g, (_, x) => (/^\d/.test(x) ? LATIN.decode(Uint8Array.of(parseInt(x, 8))) : /\n$/.test(x) ? '' : ESCAPES[x] ?? x)).replace(/\u00ad/g, '-');

async function inflar(bytes) {
  try { return LATIN.decode(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); } catch { return ''; }
}

/** Devolve as páginas; cada uma é uma lista de linhas, de cima para baixo, com as células da esquerda para a direita. */
export async function lerPdf(buffer) {
  const bytes = new Uint8Array(buffer), t = LATIN.decode(bytes), paginas = [];
  if (!t.startsWith('%PDF')) throw new Error('O arquivo não é um PDF.');
  if (/\/Encrypt\b/.test(t)) throw new Error('O PDF está protegido por senha.');
  for (const m of t.matchAll(/(?<!end)stream\r?\n/g)) {
    const dic = t.slice(Math.max(0, t.lastIndexOf(' obj', m.index)), m.index), de = m.index + m[0].length;
    if (!/\/FlateDecode/.test(dic) || /\/Image\b|\/Length1\b|ASCII85|LZW/.test(dic)) continue;
    const tam = dic.match(/\/Length\s+(\d+)(?!\d|\s+\d+\s+R)/)?.[1], conteudo = await inflar(bytes.subarray(de, tam ? de + +tam : t.indexOf('endstream', de)));
    const celulas = lerCelulas(conteudo); if (celulas.length) paginas.push(emLinhas(celulas));
  }
  return paginas;
}

function lerCelulas(conteudo) {
  const l = []; let x = 0, y = 0, vale = true;
  for (const m of conteudo.matchAll(TOKENS)) {
    if (m[0] === 'BT') { x = y = 0; vale = true; }
    else if (m[1] != null) { x += +m[1]; y += +m[2]; }
    else if (m[3] != null) { // página deitada: o eixo da leitura é o vertical
      const [a, b, , , e, f] = m.slice(3, 9).map(Number); vale = a > 0 || b > 0;
      [x, y] = a > 0 ? [e, f] : [f, -e];
    } else if (vale) {
      const t = [...m[0].matchAll(new RegExp(TEXTO, 'g'))].map(s => decodificar(s[0])).join('').replace(/\s+/g, ' ').trim();
      if (t) l.push({ x, y, t });
    }
  }
  return l;
}
function emLinhas(celulas) {
  const linhas = [];
  for (const c of [...celulas].sort((a, b) => b.y - a.y)) { const u = linhas.at(-1); if (u && u.y - c.y < 1.5) u.celulas.push(c); else linhas.push({ y: c.y, celulas: [c] }); }
  return linhas.map(l => l.celulas.sort((a, b) => a.x - b.x).map(c => c.t));
}
