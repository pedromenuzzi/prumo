// Twelve Data: ativos do exterior. Exige chave gratuita (8 consultas por minuto, 800 por dia). A busca por nome é aberta.
import { buscarJson, ErroFonte } from './rede.js';

const API = 'https://api.twelvedata.com', nome = 'Twelve Data';
export const POR_MINUTO = 8;
async function pedir(caminho, chave) {
  const j = await buscarJson(`${API}/${caminho}`, { nome, headers: chave ? { Authorization: `apikey ${chave}` } : undefined });
  if (j.status === 'error') throw new ErroFonte({ 401: 'Twelve Data recusou a chave. Confira em Ajustes.', 429: 'Limite de consultas da Twelve Data atingido (8 por minuto, 800 por dia).', 404: 'Twelve Data não encontrou este ativo ou seu plano não o inclui.' }[j.code] ?? `Twelve Data: erro ${j.code}.`, j.code);
  return j;
}
const alvo = a => `symbol=${encodeURIComponent(a.ticker)}${a.mic ? `&mic_code=${encodeURIComponent(a.mic)}` : ''}`;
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
export async function historico(ativo, chave, de, hoje) {
  const j = await pedir(`time_series?${alvo(ativo)}&interval=1day&start_date=${de}&outputsize=5000`, chave), pontos = {};
  for (const v of j.values ?? []) { const d = v.datetime.slice(0, 10), p = Number(v.close); if (p > 0 && d < hoje) pontos[d] = [p, 'td', 1, hoje]; }
  return pontos;
}
