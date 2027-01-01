import { dataValida, emSaoPaulo } from './datas.js';

const cache = new Map();
const nf = (chave, opcoes) => cache.get(chave) ?? cache.set(chave, new Intl.NumberFormat('pt-BR', opcoes)).get(chave);
const falta = v => v == null || !Number.isFinite(v);
const semZeroNegativo = (v, casas) => (Math.abs(v) < 0.5 / 10 ** casas ? 0 : v);

/** Um código de moeda que o navegador não conhece sai escrito ao lado do número, em vez de derrubar a tela. */
function emMoeda(v, chave, codigo, opcoes) {
  try { return nf(`${chave}${codigo}`, { style: 'currency', currency: codigo, ...opcoes }).format(v); } catch { return `${codigo} ${nf(`${chave}?`, opcoes).format(v)}`; }
}
export function moeda(v, codigo = 'BRL', { sinal = false, casas = 2 } = {}) {
  if (falta(v)) return '—';
  return emMoeda(semZeroNegativo(v, casas), `m${sinal}${casas}`, codigo ?? 'BRL', { signDisplay: sinal ? 'exceptZero' : 'auto', minimumFractionDigits: casas, maximumFractionDigits: casas });
}
/** Preço unitário: mostra até 4 casas quando elas existem (preço médio, proventos por cota). */
export function preco(v, codigo = 'BRL') {
  if (falta(v)) return '—';
  const casas = Math.abs(v) >= 1000 ? 2 : 4;
  return emMoeda(v, `p${casas}`, codigo ?? 'BRL', { minimumFractionDigits: 2, maximumFractionDigits: casas });
}
export function numero(v, max = 2, min = 0) {
  return falta(v) ? '—' : nf(`n${min}-${max}`, { minimumFractionDigits: min, maximumFractionDigits: max }).format(semZeroNegativo(v, max));
}
export const quantidade = v => numero(v, 8);
export function pct(v, { sinal = false, casas = 2 } = {}) {
  if (falta(v)) return '—';
  return nf(`%${sinal}${casas}`, { style: 'percent', signDisplay: sinal ? 'exceptZero' : 'auto', minimumFractionDigits: casas, maximumFractionDigits: casas })
    .format(semZeroNegativo(v, casas + 2));
}
export function compacto(v) {
  if (falta(v)) return '—';
  return Math.abs(v) < 10000 ? numero(v, 0) : nf('c', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
}
export const data = d => (dataValida(d) ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '—');
export const NOMES_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const mesPorExtenso = m => `${MESES[+m.slice(5, 7) - 1]} de ${m.slice(0, 4)}`;
export const mesAno = m => `${NOMES_MES[+m.slice(5, 7) - 1]}/${m.slice(0, 4)}`;
export function dataHora(instante) {
  if (!instante) return '—';
  const { data: d, hora } = emSaoPaulo(instante);
  return `${data(d)} às ${hora}`;
}

const MOEDAS = /(R\$|US\$|U\$|\$|€|£|BRL|USD|EUR|GBP)/gi;
const limpar = t => String(t ?? '').replace(MOEDAS, '').replace(/[\s\u00a0%]/g, '');

/** "1.234" pode ser mil duzentos e trinta e quatro ou 1,234: quem importa precisa saber disso. */
export const numeroAmbiguo = bruto => typeof bruto === 'string' && /^-?[1-9]\d{0,2}\.\d{3}$/.test(limpar(bruto));

/**
 * Lê número em formato brasileiro ou americano. Devolve null quando o texto não é um número.
 * decimal: 'auto', ',' ou '.'.
 */
export function lerNumero(bruto, decimal = 'auto') {
  if (typeof bruto === 'number') return Number.isFinite(bruto) ? bruto : null;
  let t = limpar(bruto);
  if (!t) return null;
  const negativo = /^\(.*\)$/.test(t) || /^[-−]/.test(t) || /[-−]$/.test(t);
  t = t.replace(/^[(+\-−]+|[)\-−]+$/g, '');
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(t)) return null;
  const virgulas = t.split(',').length - 1, pontos = t.split('.').length - 1;
  let sep = decimal;
  if (sep === 'auto') {
    if (virgulas && pontos) sep = t.lastIndexOf(',') > t.lastIndexOf('.') ? ',' : '.';
    else if (virgulas) sep = virgulas > 1 ? '.' : ',';
    else if (pontos) sep = pontos > 1 || /^[1-9]\d{0,2}\.\d{3}$/.test(t) ? ',' : '.';
    else sep = ',';
  }
  t = t.split(sep === ',' ? '.' : ',').join('');
  if (t.split(sep).length > 2) return null;
  const v = Number(t.replace(sep, '.'));
  return Number.isFinite(v) ? (negativo ? -v : v) : null;
}

/** Lê dd/mm/aaaa, ISO, Date ou número serial do Excel. Devolve AAAA-MM-DD ou null. */
export function lerData(bruto) {
  if (bruto instanceof Date) return Number.isNaN(+bruto) ? null : bruto.toISOString().slice(0, 10);
  if (typeof bruto === 'number' || /^\d{5}(\.\d+)?$/.test(String(bruto ?? '').trim())) {
    const n = Number(bruto);
    return n > 20000 && n < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10) : null;
  }
  const t = String(bruto ?? '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let d = m ? `${m[1]}-${m[2]}-${m[3]}` : null;
  if (!d && (m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:\s|$)/))) {
    const ano = m[3].length === 2 ? `20${m[3]}` : m[3];
    d = `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return d && dataValida(d) ? d : null;
}
export const semAcento = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
