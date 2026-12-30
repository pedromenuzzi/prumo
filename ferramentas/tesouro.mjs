// Resume a lista oficial de preços do Tesouro Direto em um arquivo por ano: dados/tesouro/AAAA.json.
// Roda todo dia útil no GitHub (.github/workflows/tesouro.yml), porque o site do Tesouro não deixa o navegador ler a lista direto.
// Traz todos os títulos, sem relação com nenhuma carteira. Uso: node ferramentas/tesouro.mjs [lista.csv]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { lerTitulo } from '../js/motor/tesouro.js';

const LISTA = 'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv';
const COLUNAS = ['Tipo Titulo', 'Data Vencimento', 'Data Base', 'PU Venda Manha'];
// Renda+ e Educa+ levam no nome o ano em que começam a pagar; a lista traz o da última parcela.
const ANTES = { renda: 19, educa: 4 };

/** Preço de resgate (o que o Tesouro paga a quem vende) por título e dia. Devolve { anos: Map(ano → { datas, titulos }), fora, linhas, ultima }. */
export function resumir(csv) {
  const [cab, ...linhas] = csv.trim().split(/\r?\n/), nomes = cab.replace(/^\uFEFF/, '').split(';'), [iT, iV, iD, iP] = COLUNAS.map(c => nomes.indexOf(c));
  if ([iT, iV, iD, iP].includes(-1)) throw new Error(`A lista do Tesouro mudou de formato. Colunas: ${nomes.join(', ')}`);
  const vencimentos = new Map(), pontos = [], iso = d => d.split('/').reverse().join('-');
  for (const l of linhas) {
    const c = l.split(';'), [tipo, venc] = [c[iT], c[iV]], familia = tipo.toLowerCase().match(/renda|educa/)?.[0];
    const t = lerTitulo(`${tipo} ${+venc.slice(-4) - (ANTES[familia] ?? 0)}`), preco = +c[iP].replace(/\./g, '').replace(',', '.'), data = iso(c[iD]);
    if (!t) throw new Error(`Título desconhecido na lista: ${tipo} ${venc}`);
    if (!/^\d{4}-\d\d-\d\d$/.test(data) || !Number.isFinite(preco)) throw new Error(`Linha ilegível: ${l}`);
    (vencimentos.get(t.ticker) ?? vencimentos.set(t.ticker, new Set()).get(t.ticker)).add(venc);
    if (preco > 0) pontos.push([t.ticker, data, preco]); // zero = título fora de negociação naquele dia
  }
  // Até 2013 havia títulos do mesmo tipo vencendo em meses diferentes do mesmo ano. O nome não distingue, então ficam de fora.
  const fora = [...vencimentos].filter(([, v]) => v.size > 1).map(([t]) => t).sort(), anos = new Map();
  for (const [t, data, preco] of pontos) {
    if (fora.includes(t)) continue;
    const ano = data.slice(0, 4), a = anos.get(ano) ?? anos.set(ano, { datas: new Set(), titulos: new Map() }).get(ano);
    a.datas.add(data); (a.titulos.get(t) ?? a.titulos.set(t, new Map()).get(t)).set(data, preco);
  }
  for (const a of anos.values()) a.datas = [...a.datas].sort();
  return { anos, fora, linhas: linhas.length, ultima: pontos.reduce((m, p) => (p[1] > m ? p[1] : m), '') };
}
/** Uma linha por título: a mudança de cada dia fica pequena no histórico do repositório. */
export const escrever = (ano, { datas, titulos }) => `{"fonte":"Tesouro Nacional, preço de resgate","ano":${ano},"datas":${JSON.stringify(datas)},"titulos":{\n${[...titulos].sort(([a], [b]) => (a < b ? -1 : 1)).map(([t, m]) => `${JSON.stringify(t)}:${JSON.stringify(datas.map(d => m.get(d) ?? null))}`).join(',\n')}\n}}\n`;

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const pasta = join(import.meta.dirname, '..', 'dados', 'tesouro'); mkdirSync(pasta, { recursive: true });
  let csv;
  if (process.argv[2]) csv = readFileSync(process.argv[2], 'utf8');
  else { const r = await fetch(LISTA, { signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error(`O site do Tesouro respondeu ${r.status}.`); csv = await r.text(); }
  const { anos, fora, linhas, ultima } = resumir(csv), quantos = x => x.datas.length;
  if (linhas < 150000 || Date.now() - new Date(ultima) > 12 * 864e5) throw new Error(`Lista incompleta ou parada: ${linhas} linhas, último dia ${ultima}. Nada foi gravado.`);
  let mudou = 0;
  for (const [ano, a] of anos) {
    const arq = join(pasta, `${ano}.json`), antes = existsSync(arq) ? readFileSync(arq, 'utf8') : null, novo = escrever(ano, a);
    if (antes === novo) continue;
    if (antes && quantos(JSON.parse(antes)) > quantos(a)) throw new Error(`A lista nova tem menos dias em ${ano} do que a guardada. Nada mais foi gravado.`);
    writeFileSync(arq, novo); mudou++;
  }
  console.log(`${linhas} linhas, último dia ${ultima}, ${mudou} de ${anos.size} arquivos mudaram. Fora por nome repetido: ${fora.join(', ')}`);
}
