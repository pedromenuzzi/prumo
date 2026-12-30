// Resume os proventos que as empresas anunciaram na B3 em dados/proventos/anunciados.json.
// Roda uma vez por dia no GitHub (.github/workflows/proventos.yml), porque a página da B3 não deixa o navegador ler direto.
// Consulta todas as empresas com ações, sem relação com nenhuma carteira, uma por vez para não pesar no site.
// A página é pública, mas não é uma API oficial: se a B3 mudar o formato, a rotina para sem gravar nada.
// Uso: node ferramentas/proventos.mjs [máximo de empresas, só para teste]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const B3 = 'https://sistemaswebb3-listados.b3.com.br/listedCompaniesProxy/CompanyCall/', PAUSA = 250;
const pausa = ms => new Promise(r => setTimeout(r, ms));
const iso = d => (/^\d\d\/\d\d\/\d{4}$/.test(d ?? '') && !d.endsWith('9999') ? d.split('/').reverse().join('-') : null);
const TIPOS = [[/^JRS|JUROS/, 'j'], [/^DIVIDENDO/, 'd'], [/^REND/, 'r'], [/REST.*CAP|AMORT/, 'a']];
// O fim do ISIN diz a classe do papel: ordinária, preferencial (e suas classes) ou unit.
const CLASSES = { ACNOR: 3, ACNPR: 4, ACNPA: 5, ACNPB: 6, ACNPC: 7, ACNPD: 8, CDAM: 11, UNT: 11 };
export const tickerDoIsin = isin => { const m = String(isin).match(/^BR([A-Z0-9]{4})(ACN(?:OR|PR|P[A-D])|CDAM|UNT)[A-Z0-9]{1,3}$/); return m && m[1] + CLASSES[m[2]]; };

/** Provento da B3 → [tipo, data-com, pagamento ou null, valor bruto por ação], ou null se não interessar. */
export function linha(x, desde) {
  const com = iso(x.lastDatePrior), paga = iso(x.paymentDate), valor = Number(String(x.rate).replace(/\./g, '').replace(',', '.')), rotulo = String(x.label).trim().toUpperCase();
  if (!com || !(valor > 0)) return null;
  if (paga ? paga < desde : com < desde) return null;
  return [TIPOS.find(([r]) => r.test(rotulo))?.[1] ?? 'o', com, paga, +valor.toFixed(11)];
}
/** Uma linha por papel: a mudança de cada dia fica pequena no histórico. */
export const escrever = ({ em, desde, empresas, proventos }) => `{"fonte":"B3, página pública das empresas listadas","em":"${em}","desde":"${desde}","empresas":${JSON.stringify([...empresas].sort().join(' '))},"proventos":{\n${Object.entries(proventos).filter(([, l]) => l.length).sort(([a], [b]) => (a < b ? -1 : 1)).map(([t, l]) => `${JSON.stringify(t)}:${JSON.stringify(l)}`).join(',\n')}\n}}\n`;

async function pedir(metodo, parametros) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`${B3}${metodo}/${Buffer.from(JSON.stringify(parametros)).toString('base64')}`, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      let j = JSON.parse(await r.text()); if (typeof j === 'string') j = JSON.parse(j); return j;
    } catch (e) { if (i === 2) throw e; await pausa(2000 * (i + 1)); }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const arq = join(import.meta.dirname, '..', 'dados', 'proventos', 'anunciados.json'), antes = existsSync(arq) ? JSON.parse(readFileSync(arq, 'utf8')) : { empresas: '', proventos: {} };
  const hoje = new Date().toISOString().slice(0, 10), desde = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10), lista = [];
  for (let n = 1, total = 1; n <= total; n++) { const j = await pedir('GetInitialCompanies', { language: 'pt-br', pageNumber: n, pageSize: 120 }); total = j.page.totalPages; lista.push(...j.results); await pausa(PAUSA); }
  // Tipo 1 são as companhias com registro para negociar ações; fundos, BDRs e emissores só de dívida têm outros tipos.
  const codigos = [...new Set(lista.filter(x => x.type === '1').map(x => x.issuingCompany))].slice(0, +process.argv[2] || undefined);
  if (lista.length < 1000 || codigos.length < 200 && !process.argv[2]) throw new Error(`A lista de empresas veio incompleta: ${lista.length} e ${codigos.length}. Nada foi gravado.`);
  const empresas = new Set(), proventos = {}, falhas = [], estranhos = new Set();
  for (const c of codigos) {
    try {
      const j = await pedir('GetListedSupplementCompany', { issuingCompany: c, language: 'pt-br' }), x = Array.isArray(j) ? j[0] : j; empresas.add(c);
      for (const d of x?.cashDividends ?? []) { const t = tickerDoIsin(d.isinCode), l = linha(d, desde); if (!l) continue; if (!t) { estranhos.add(d.isinCode); continue; } (proventos[t] ??= []).push(l); }
    } catch (e) {
      falhas.push(`${c}: ${e.message}`);
      // Sem resposta hoje, vale o que já se sabia desta empresa.
      if (antes.empresas.split(' ').includes(c)) { empresas.add(c); for (const [t, l] of Object.entries(antes.proventos)) if (t.startsWith(c)) proventos[t] = l; }
      if (falhas.length > 20 && falhas.length > codigos.length * 0.1) throw new Error(`A B3 deixou de responder: ${falhas.slice(-3).join('; ')}. Nada foi gravado.`);
    }
    await pausa(PAUSA);
  }
  for (const t of Object.keys(proventos)) proventos[t] = [...new Map(proventos[t].map(l => [JSON.stringify(l), l])).values()].sort((a, b) => ((a[2] ?? '9999') + a[1] < (b[2] ?? '9999') + b[1] ? -1 : 1));
  const n = Object.values(proventos).flat().length; if (!n) throw new Error('Nenhum provento encontrado: o formato da B3 deve ter mudado. Nada foi gravado.');
  if (process.argv[2]) { console.log(escrever({ em: hoje, desde, empresas, proventos }).slice(0, 1500)); } else { mkdirSync(join(arq, '..'), { recursive: true }); writeFileSync(arq, escrever({ em: hoje, desde, empresas, proventos })); }
  console.log(`${codigos.length} empresas, ${falhas.length} sem resposta, ${Object.keys(proventos).length} papéis, ${n} proventos. ${falhas.slice(0, 5).join('; ')}${estranhos.size ? ` Papéis que não reconheci: ${[...estranhos].slice(0, 12).join(', ')}` : ''}`);
}
