import { calcular } from '../js/motor/posicoes.js';
import { Precos } from '../js/motor/precos.js';

export const ATIVOS = new Map([
  { id: 'B3:AAAA3', ticker: 'AAAA3', mercado: 'B3', classe: 'acao', moeda: 'BRL', pais: 'Brasil', setor: 'Energia' },
  { id: 'B3:BBBB4', ticker: 'BBBB4', mercado: 'B3', classe: 'acao', moeda: 'BRL', pais: 'Brasil', setor: 'Bancos' },
  { id: 'B3:FFFF11', ticker: 'FFFF11', mercado: 'B3', classe: 'fii', moeda: 'BRL', pais: 'Brasil' },
  { id: 'EUA:USUS', ticker: 'USUS', mercado: 'EUA', classe: 'etf_ext', moeda: 'USD', pais: 'Estados Unidos' }
].map(a => [a.id, a]));

let n = 0;
const id = () => `r${String(++n).padStart(4, '0')}`;
const op = tipo => (ativoId, data, quantidade, preco, extra = {}) => ({ id: id(), tipo, ativoId, data, quantidade, preco, taxas: 0, ...extra });
export const compra = op('compra'), venda = op('venda');
export const evento = (tipo, ativoId, data, extra) => ({ id: id(), tipo, ativoId, data, ...extra });
export const provento = (tipo, ativoId, dataPagamento, valorBruto, extra = {}) => ({ id: id(), tipo, ativoId, dataPagamento, valorBruto, imposto: 0, status: 'recebido', ...extra });
export const serie = (pontos, fonte = 'b3') => ({ pontos: Object.fromEntries(Object.entries(pontos).map(([d, v]) => [d, Array.isArray(v) ? v : [v, fonte, 0]])) });

export function montar({ operacoes = [], eventos = [], proventos = [], series = {}, cotacoes = {}, ...resto }) {
  const precos = new Precos({ series: new Map(Object.entries(series)), cotacoes: new Map(Object.entries(cotacoes)), operacoes, eventos });
  const calc = calcular({ ativos: ATIVOS, operacoes, eventos, proventos, cambioEm: (m, d) => precos.cambio(m, d), ...resto });
  return { precos, calc, estados: [...calc.values()] };
}
export const perto = (assert, a, b, tol = 1e-9) => assert.ok(a != null && Math.abs(a - b) <= tol, `esperado ${b}, veio ${a}`);
