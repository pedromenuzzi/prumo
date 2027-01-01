// Transforma CSV ou XLSX em uma matriz de linhas. Células de XLSX saem como número, texto ou data ISO.
import { lerZip } from './zip.js';
import { lerPdf } from './pdf.js';

const LIMITE = 20 * 1024 * 1024;

export async function lerArquivo(arquivo) {
  if (arquivo.size > LIMITE) throw new Error('O arquivo passa de 20 MB. Exporte um período menor e importe em partes.');
  if (!arquivo.size) throw new Error('O arquivo está vazio.');
  const inicio = new Uint8Array(await arquivo.slice(0, 8).arrayBuffer());
  if (inicio[0] === 0x50 && inicio[1] === 0x4b) {
    const zip = await lerZip(arquivo), nomes = zip.nomes.filter(n => /\.pdf$/i.test(n) && !n.startsWith('__MACOSX/'));
    if (!nomes.length) return { formato: 'XLSX', abas: await lerXlsx(arquivo) };
    if (nomes.length > 200) throw new Error('São mais de 200 PDFs. Divida em partes.');
    const pdfs = []; for (const nome of nomes) pdfs.push({ nome, paginas: await lerPdf(await new Response(await zip.fluxo(nome)).arrayBuffer()) });
    return { formato: 'PDF', pdfs };
  }
  if (inicio[0] === 0xd0 && inicio[1] === 0xcf) throw new Error('Este é um .xls antigo. Abra no Excel ou no Numbers e salve como .xlsx ou .csv.');
  if (inicio[0] === 0x25 && inicio[1] === 0x50) return { formato: 'PDF', pdfs: [{ nome: arquivo.name, paginas: await lerPdf(await arquivo.arrayBuffer()) }] };
  if (/\.xls[xm]?$/i.test(arquivo.name ?? '')) throw new Error('O arquivo tem nome de Excel, mas o conteúdo não é uma planilha. Baixe de novo ou salve como .xlsx.');
  const texto = decodificar(await arquivo.arrayBuffer());
  if (/^\s*[{[]/.test(texto)) { try { return { formato: 'JSON', json: JSON.parse(texto) }; } catch { throw new Error('O arquivo JSON está corrompido.'); } }
  return { formato: 'CSV', abas: [{ nome: 'CSV', linhas: lerCsv(texto) }] };
}

export function decodificar(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\ufeff/, ''); }
  catch { return new TextDecoder('windows-1252').decode(buffer); }
}

export function lerCsv(texto) {
  const amostra = texto.split(/\r?\n/).slice(0, 10).join('\n').replace(/"[^"]*"/g, '');
  const sep = [';', '\t', ','].map(s => [s, amostra.split(s).length]).sort((a, b) => b[1] - a[1])[0][0];
  const linhas = []; let linha = [], campo = '', aspas = false, abriu = 0;
  const abertas = () => new Error(`As aspas abertas na linha ${texto.slice(0, abriu).split('\n').length} não fecham, e as linhas seguintes se perderiam. Abra o arquivo, feche ou apague essas aspas e importe de novo.`);
  const fecharLinha = () => { linha.push(campo); campo = ''; if (linha.some(c => c.trim())) linhas.push(linha.map(c => c.trim())); else linhas.push([]); linha = []; };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else { aspas = false; if (campo.includes('\n') && ![sep, '\r', '\n', ' ', undefined].includes(texto[i + 1])) throw abertas(); } } else campo += c; }
    else if (c === '"' && !campo.trim()) { aspas = true; campo = ''; abriu = i; }
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n') fecharLinha();
    else if (c !== '\r') campo += c;
  }
  if (aspas) throw abertas();
  if (campo || linha.length) fecharLinha();
  return linhas;
}

const desescapar = t => t.replace(/&(lt|gt|quot|apos|amp|#x[\da-f]+|#\d+);/gi, (_, e) =>
  ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()] ?? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)));
const atributo = (tag, nome) => tag.match(new RegExp(`(?:^|\\s)${nome}="([^"]*)"`))?.[1];
const textoDe = xml => desescapar([...xml.replace(/<(?:\w+:)?rPh[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(m => m[1]).join(''));

async function lerXlsx(blob) {
  const zip = await lerZip(blob);
  const livro = await zip.texto('xl/workbook.xml');
  if (!livro) throw new Error('O arquivo não é uma planilha .xlsx.');
  const rels = Object.fromEntries([...((await zip.texto('xl/_rels/workbook.xml.rels')) ?? '').matchAll(/<Relationship\s[^>]*>/g)].map(m => [atributo(m[0], 'Id'), atributo(m[0], 'Target')]));
  const textos = [...((await zip.texto('xl/sharedStrings.xml')) ?? '').matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\s*\/>/g)].map(m => textoDe(m[1] ?? ''));
  const ehData = estilosDeData((await zip.texto('xl/styles.xml')) ?? '');
  const base1904 = /date1904="(1|true)"/.test(livro);
  const abas = [];
  for (const [tag] of livro.matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)) {
    const alvo = rels[atributo(tag, 'r:id') ?? ''] ?? '';
    const xml = await zip.texto(alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo}`);
    if (xml) abas.push({ nome: desescapar(atributo(tag, 'name') ?? ''), linhas: lerAba(xml, textos, ehData, base1904) });
  }
  if (!abas.length) throw new Error('A planilha não tem abas legíveis.');
  return abas;
}

function estilosDeData(xml) {
  const formatos = new Map([...xml.matchAll(/<(?:\w+:)?numFmt\s[^>]*>/g)].map(m => [atributo(m[0], 'numFmtId'), atributo(m[0], 'formatCode') ?? '']));
  const xfs = xml.match(/<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/)?.[0] ?? '';
  return [...xfs.matchAll(/<(?:\w+:)?xf\s[^>]*>/g)].map(m => {
    const id = atributo(m[0], 'numFmtId'), n = +id;
    return (n >= 14 && n <= 22) || (n >= 45 && n <= 47) || /[dy]/i.test((formatos.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));
  });
}

function lerAba(xml, textos, ehData, base1904) {
  const linhas = [];
  let anterior = 0;
  for (const m of xml.matchAll(/<(?:\w+:)?row(\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const n = +(atributo(m[1] ?? '', 'r') ?? anterior + 1); anterior = n;
    const linha = []; let col = -1;
    for (const c of m[2].matchAll(/<(?:\w+:)?c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = atributo(c[1], 'r')?.match(/^[A-Z]+/)?.[0];
      col = ref ? [...ref].reduce((s, l) => s * 26 + l.charCodeAt(0) - 64, 0) - 1 : col + 1;
      const tipo = atributo(c[1], 't'), bruto = c[2]?.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      let v = '';
      if (tipo === 'inlineStr') v = textoDe(c[2] ?? '');
      else if (bruto == null) v = '';
      else if (tipo === 's') v = textos[+bruto] ?? '';
      else if (tipo === 'str' || tipo === 'd') v = desescapar(bruto);
      else if (tipo === 'b') v = bruto === '1' ? 'sim' : 'não';
      else if (tipo === 'e') v = '';
      else { v = Number(bruto); if (ehData[+(atributo(c[1], 's') ?? -1)]) v = new Date(Date.UTC(1899, 11, 30) + Math.floor(v + (base1904 ? 1462 : 0)) * 86400000).toISOString().slice(0, 10); }
      linha[col] = typeof v === 'string' ? v.trim() : v;
    }
    while (linhas.length < Math.min(n - 1, 100000)) linhas.push([]);
    linhas.push(Array.from(linha, x => x ?? ''));
  }
  return linhas;
}
