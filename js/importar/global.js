// Extratos mensais da conta global do Inter: Apex (até julho de 2025) e DriveWealth (depois). Tudo em dólar.
import { somarDias } from '../datas.js';

export const CONTA = 'Inter Global';
const MESES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const PERIODO = /\b([A-Z][a-z]+) (\d{1,2}), (\d{4}) ?- ?([A-Z][a-z]+) (\d{1,2}), (\d{4})\b/;
const zeros = n => String(n).padStart(2, '0');
const numero = t => { const m = String(t ?? '').replace(/[$,\s]/g, ''); return /^\(?-?(\d+\.?\d*|\.\d+)\)?$/.test(m) ? parseFloat(m.replace(/[()]/g, '')) * (m.startsWith('(') ? -1 : 1) : null; };
const dataUS = t => { const m = String(t ?? '').match(/^(\d\d)\/(\d\d)\/(\d\d|\d{4})$/); return m && `${m[3].length === 2 ? '20' : ''}${m[3]}-${m[1]}-${m[2]}`; };
const fimDeSemana = d => [0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());
const diaUtilAte = d => { while (fimDeSemana(d)) d = somarDias(d, -1); return d; };
const arred = v => Math.round(v * 100) / 100;
/** Movimentos de dinheiro na conta: não mudam a carteira. */
const CAIXA = /^(CDEP|CSD|CSW|CSR|JNLC|JNL|INTBD|INT|FEE)$/;

/** Um extrato: { tipo, de, ate, posicoes, movimentos }, ou null se o PDF não for um deles. */
export function lerExtrato(paginas) {
  const linhas = paginas.flat(), tudo = linhas.map(l => l.join(' ')).join('\n'), tipo = /DriveWealth/.test(tudo) ? 'dw' : /Apex Clearing/i.test(tudo) ? 'apex' : null, p = tudo.match(PERIODO);
  if (!tipo || !p) return null;
  const dia = (m, d, a) => `${a}-${zeros(MESES.indexOf(m.toLowerCase()) + 1)}-${zeros(d)}`;
  return { tipo, de: dia(p[1], p[2], p[3]), ate: dia(p[4], p[5], p[6]), ...(tipo === 'dw' ? lerDw(linhas) : lerApex(linhas)) };
}

function lerDw(linhas) {
  const posicoes = [], movimentos = [];
  for (const c of linhas) {
    if (c.length >= 9 && /^[MC]$/.test(c.at(-1)) && /^[A-Z][A-Z.]{0,5}$/.test(c[1]) && c[1] !== 'DWBDS' && numero(c[2]) > 0) posicoes.push({ nome: c[0], ticker: c[1], q: numero(c[2]), custo: numero(c[3]), preco: numero(c[5]) });
    const data = dataUS(c[0]), liquidacao = dataUS(c[1]); if (!data || !liquidacao || !/^[A-Z]{3}$/.test(c[2])) continue;
    const [, ticker, nome] = c[4]?.match(/^([A-Z][A-Z.]{0,5}) - (.+)/) ?? []; if (ticker === 'DWBDS' || (!ticker && CAIXA.test(c[3]))) continue;
    movimentos.push({ tipo: { BUY: 'compra', SELL: 'venda', DIV: 'provento', DIVNRA: 'imposto', ACATS: 'transferencia' }[c[3]] ?? c[3], ticker, nome: nome?.replace(/ - .*/, ''), data, liquidacao, q: Math.abs(numero(c[5]) ?? 0), preco: numero(c[6]), valor: numero(c[7]) });
  }
  return { posicoes, movimentos };
}

function lerApex(linhas) {
  const posicoes = [], movimentos = [];
  for (const c of linhas) {
    if (/^[A-Z][A-Z.]{0,5}$/.test(c[1] ?? '') && /^[MC]$/.test(c[2] ?? '') && numero(c[3]) > 0) posicoes.push({ nome: c[0], ticker: c[1], q: numero(c[3]), preco: numero(c[4]), valorAntes: numero(c[6]) });
    const imposto = c.indexOf('WH'), u = movimentos.at(-1);
    if (imposto >= 0 && u?.tipo === 'provento') { movimentos.push({ ...u, tipo: 'imposto', valor: numero(c[imposto + 1]) }); continue; }
    const data = dataUS(c[1]), tipo = { BOUGHT: 'compra', SOLD: 'venda', DIVIDEND: 'provento', CNV: 'transferencia' }[c[0]]; if (!data || (!tipo && !/^[A-Z ]+$/.test(c[0]))) continue;
    if (/^(JOURNAL|INTEREST|ACH|WIRE|FEE|ADJUST)/.test(c[0])) continue;
    // Com duas datas, a venda ainda não liquidou e a primeira é a do negócio. Com uma só, é a da liquidação.
    const pendente = dataUS(c[2]), r = c.slice(pendente ? 4 : 3), n = r.slice(1).map(numero);
    movimentos.push({ tipo: tipo ?? c[0], nome: r[0], data: pendente ? data : null, liquidacao: pendente ?? data, ...(tipo === 'provento' ? { valor: n.at(-1) } : { q: Math.abs(n[0] ?? 0), preco: n[1], valor: n[2] }) });
  }
  return { posicoes, movimentos };
}

const SIGLAS = /^(ETF|ETN|REIT|US|USA|NEOS|SPDR|S&P|QQQ|HI|AI)$/;
const EXTENSO = { TR: 'Trust', FDS: 'Funds', HLDGS: 'Holdings', EQ: 'Equity', CORP: 'Corp.', INC: 'Inc.' };
/** "VANGUARD INDEX FDS S&P 500 ETF SHS" → "Vanguard Index Funds S&P 500 ETF". */
const bonito = t => t.replace(/( COM| SHS| UNIT SER \d+| CL [A-Z])+$/g, '').split(' ').map(p => EXTENSO[p] ?? (SIGLAS.test(p) || /\d/.test(p) ? p : p[0] + p.slice(1).toLowerCase())).join(' ');
const ehFundo = t => /\bET[FN]\b|^(VANGUARD|ISHARES|INVESCO|SCHWAB STRATEGIC|SPDR|NEOS|GLOBAL X|WISDOMTREE|VANECK)\b/.test(t);

/**
 * Propostas para a conferência, a partir de um ou mais extratos.
 * @param saldoEm (ticker, data) => quantidade que a carteira já tem no fim daquele dia
 * @returns { propostas, precos: { 'EUA:VOO': { data: [preço, 'extrato', 0] } }, periodo: [de, ate] }
 */
export function proporGlobal(extratos, saldoEm = () => 0) {
  const vistos = new Set(), docs = [...extratos].sort((a, b) => (a.ate < b.ate ? -1 : 1)).filter(d => { const k = `${d.tipo}|${d.ate}`; return !vistos.has(k) && vistos.add(k); });
  const codigo = new Map(docs.flatMap(d => d.posicoes.map(p => [p.nome, p.ticker]))), nomes = new Map(), propostas = [], precos = {}, saldo = new Map(), inicio = somarDias(docs[0].de, -1);
  for (const d of docs) for (const x of [...d.posicoes, ...d.movimentos]) { x.ticker ??= codigo.get(x.nome); if (x.ticker && x.nome && (!nomes.has(x.ticker) || d.tipo === 'dw')) nomes.set(x.ticker, x.nome); }
  const criar = (destino, x, dados, extra = {}) => {
    const nome = nomes.get(x.ticker) ?? x.nome ?? '', p = { destino, avisos: [], erros: x.ticker ? [] : [`Não encontrei o código de “${x.nome}”. Informe em Corrigir.`], original: `${nome} · ${dados.data ?? dados.dataPagamento}`, cadastro: nome ? { nome: bonito(nome), classe: ehFundo(nome) ? 'etf_ext' : 'acao_ext' } : undefined, ...extra, dados: { ticker: x.ticker ?? '', mercado: 'EUA', moeda: 'USD', conta: CONTA, ...dados } };
    propostas.push(p); return p;
  };
  const jaVendidas = docs.flatMap(d => d.movimentos.filter(m => m.data && d.tipo === 'apex'));
  for (const [i, d] of docs.entries()) {
    const abertas = new Map(); // o que o extrato ainda mostra (ou ainda não mostra) porque o negócio só liquida depois
    for (const m of d.movimentos) {
      if (m.tipo === 'compra' || m.tipo === 'venda') {
        if (!m.data && jaVendidas.some(v => v.tipo === m.tipo && v.ticker === m.ticker && v.liquidacao === m.liquidacao && Math.abs(v.q - m.q) < 1e-9)) continue;
        // Nos EUA, a liquidação é no dia útil seguinte ao negócio; até maio de 2024, dois dias úteis depois.
        const data = m.data ?? diaUtilAte(somarDias(m.liquidacao < '2024-05-29' ? diaUtilAte(somarDias(m.liquidacao, -1)) : m.liquidacao, -1)), bruto = m.q * m.preco, sobra = m.tipo === 'compra' ? Math.abs(m.valor) - bruto : bruto - Math.abs(m.valor), sinal = m.tipo === 'compra' ? 1 : -1;
        const p = criar('operacao', m, { tipo: m.tipo, data, quantidade: m.q, preco: m.preco, taxas: sobra > 0.02 ? arred(sobra) : 0 });
        if (!(m.q > 0) || !(m.preco > 0)) p.erros.push('Não consegui ler a quantidade ou o preço.');
        else if (sobra < -0.02) p.avisos.push(`O extrato mostra US$ ${Math.abs(m.valor)}, diferente de quantidade × preço.`);
        saldo.set(m.ticker, (saldo.get(m.ticker) ?? saldoEm(m.ticker, inicio)) + sinal * m.q);
        if (m.liquidacao > d.ate) abertas.set(m.ticker, (abertas.get(m.ticker) ?? 0) + sinal * m.q);
      } else if (m.tipo === 'provento') {
        const imposto = d.movimentos.filter(x => x.tipo === 'imposto' && x.ticker === m.ticker && x.liquidacao === m.liquidacao).reduce((s, x) => s + Math.abs(x.valor || 0), 0);
        const p = criar('provento', m, { tipo: 'dividendo', dataPagamento: m.liquidacao, quantidade: null, valorUnitario: null, valorBruto: m.valor, imposto: arred(imposto), status: 'recebido' });
        if (!(m.valor > 0)) p.erros.push('Não consegui ler o valor.');
      } else if (!['imposto', 'transferencia'].includes(m.tipo)) criar('operacao', m, { data: m.data ?? m.liquidacao }).erros.push(`Movimento “${m.tipo}” não reconhecido. Se ele muda a sua posição, registre à mão.`);
    }
    for (const x of d.posicoes) {
      const real = x.q + (abertas.get(x.ticker) ?? 0), falta = real - (saldo.get(x.ticker) ?? saldoEm(x.ticker, inicio)), antes = somarDias(d.de, -1);
      if (falta > 1e-6 && !(real > 1e-6 && Math.abs(saldoEm(x.ticker, d.ate) - real) < 1e-6)) {
        const inteira = Math.abs(falta - x.q) < 1e-6, preco = inteira && x.valorAntes > 0 ? x.valorAntes / x.q : inteira && x.custo > 0 ? x.custo : null, dia = diaUtilAte(antes);
        const p = criar('operacao', x, { tipo: 'compra', data: dia, quantidade: +falta.toFixed(8), preco: preco && +preco.toFixed(2), taxas: 0 });
        if (preco) p.avisos.push(`Já estava na conta antes ${i ? 'deste extrato' : 'do primeiro extrato'}, que não mostra quanto você pagou. ${x.valorAntes > 0 ? 'Usei o valor de mercado daquele dia, informado no extrato.' : 'Usei o custo médio do extrato.'} Se souber o preço, corrija.`);
        else p.erros.push('Já estava na conta antes deste extrato, que não mostra o preço. Informe em Corrigir.');
        saldo.set(x.ticker, (saldo.get(x.ticker) ?? saldoEm(x.ticker, inicio)) + falta);
      }
      criar('ignorar', x, { data: d.ate }, { saldoB3: +real.toFixed(8), deQuem: 'O extrato', parentes: [], motivo: 'Posição informada no extrato.' });
      if (x.preco > 0) (precos[`EUA:${x.ticker}`] ??= {})[diaUtilAte(d.ate)] = [x.preco, 'extrato', 0];
    }
  }
  propostas.sort((a, b) => ((a.dados.data ?? a.dados.dataPagamento) < (b.dados.data ?? b.dados.dataPagamento) ? -1 : 1)).forEach((p, i) => { p.n = i + 1; });
  return { propostas, precos, periodo: [docs[0].de, docs.at(-1).ate] };
}
