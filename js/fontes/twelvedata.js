// Twelve Data: ativos do exterior. Exige chave gratuita (8 consultas por minuto, 800 por dia). A busca por nome é aberta.
import { buscarJson, ErroFonte } from './rede.js';
import { diasEntre } from '../datas.js';

const API = 'https://api.twelvedata.com', nome = 'Twelve Data';
export const POR_MINUTO = 8;
const JANELA = 61000, feitas = [];
/** Consultas com chave que ainda cabem neste minuto. */
export function vagas(agora = Date.now()) { while (feitas.length && agora - feitas[0] >= JANELA) feitas.shift(); return Math.max(0, POR_MINUTO - feitas.length); }
/** Espera abrir uma vaga. `avisar` recebe os segundos que faltam. */
export async function esperarVaga(avisar = () => {}) { while (!vagas()) { const ms = JANELA - (Date.now() - feitas[0]); avisar(Math.ceil(ms / 1000)); await new Promise(r => setTimeout(r, ms + 50)); } }
/** A partir de que dia falta histórico entre `primeira` e `fim`, ou null se está completo. Até 5 dias seguidos são feriado e fim de semana. */
export function faltaDesde(pontos, primeira, fim) {
  const datas = Object.keys(pontos ?? {}).filter(d => pontos[d][1] === 'td' && d <= fim).sort(); let antes = null;
  for (const d of datas) { if (d <= primeira) { antes = d; continue; } if (diasEntre(antes ?? primeira, d) > 5) return antes ?? primeira; antes = d; }
  return !antes ? primeira : diasEntre(antes, fim) > 5 ? antes : null;
}
async function pedir(caminho, chave) {
  if (chave) feitas.push(Date.now());
  const j = await buscarJson(`${API}/${caminho}`, { nome, headers: chave ? { Authorization: `apikey ${chave}` } : undefined });
  // Outra aba ou aparelho pode ter usado a mesma chave: o minuto está cheio.
  if (j.code === 429 && chave) while (vagas()) feitas.push(Date.now());
  if (j.status === 'error') throw new ErroFonte({ 401: 'Twelve Data recusou a chave. Confira em Ajustes.', 429: 'Limite de consultas da Twelve Data atingido (8 por minuto, 800 por dia).', 404: 'Twelve Data não encontrou este ativo ou seu plano não o inclui.' }[j.code] ?? `Twelve Data: erro ${j.code}.`, j.code);
  return j;
}
const alvo = a => `symbol=${encodeURIComponent(a.ticker)}${a.mic ? `&mic_code=${encodeURIComponent(a.mic)}` : a.mercado === 'EUA' ? '&country=United%20States' : ''}`; // o mesmo código pode existir em outro país
export async function buscarAtivos(texto) {
  const j = await pedir(`symbol_search?symbol=${encodeURIComponent(texto)}&outputsize=20`);
  return (j.data ?? []).filter(x => x.country !== 'Brazil').map(x => ({
    ticker: x.symbol, nome: x.instrument_name, bolsa: x.exchange, mic: x.mic_code, moeda: x.currency, tipo: x.instrument_type,
    mercado: x.country === 'United States' ? 'EUA' : 'OUTRO', pais: x.country === 'United States' ? 'Estados Unidos' : x.country,
    classe: /ETF/i.test(x.instrument_type) ? 'etf_ext' : /REIT/i.test(x.instrument_type) ? 'reit' : /stock|depositary/i.test(x.instrument_type) ? 'acao_ext' : 'outro'
  }));
}
export async function cotar(ativo, chave) {
  const j = await pedir(`quote?${alvo(ativo)}`, chave), preco = Number(j.close);
  if (!(preco > 0)) return null;
  if (j.currency && j.currency !== ativo.moeda) throw new ErroFonte(`A cotação veio em ${j.currency}, mas ${ativo.ticker} está cadastrado em ${ativo.moeda}. Corrija o cadastro.`, 'moeda');
  return { preco, anterior: Number(j.previous_close) || null, data: j.datetime?.slice(0, 10) ?? null, dataHora: j.last_quote_at ? new Date(j.last_quote_at * 1000).toISOString() : null, aberta: Boolean(j.is_market_open), consultadoEm: new Date().toISOString(), fonte: 'td', moeda: ativo.moeda };
}
/** Endereço do logo do ativo, sempre na própria Twelve Data, ou null. */
export async function logo(ativo, chave) { const j = await pedir(`logo?${alvo(ativo)}`, chave); return String(j.url ?? '').startsWith(`${API}/logo/`) ? j.url : null; }
export async function historico(ativo, chave, de, hoje) {
  const j = await pedir(`time_series?${alvo(ativo)}&interval=1day&start_date=${de}&outputsize=5000`, chave), pontos = {};
  if (j.meta?.currency && ativo.moeda && j.meta.currency !== ativo.moeda) throw new ErroFonte(`O histórico veio em ${j.meta.currency}, mas ${ativo.ticker} está cadastrado em ${ativo.moeda}. Corrija o cadastro.`, 'moeda');
  for (const v of j.values ?? []) { const d = v.datetime.slice(0, 10), p = Number(v.close); if (p > 0 && d < hoje) pontos[d] = [p, 'td', 1, hoje]; }
  return pontos;
}
