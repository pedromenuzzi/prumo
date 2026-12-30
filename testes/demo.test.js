import test from 'node:test';
import assert from 'node:assert/strict';
import { gerarDemo } from '../js/demo.js';
import { validarRetrato } from '../js/estado.js';
import { calcular } from '../js/motor/posicoes.js';
import { Precos } from '../js/motor/precos.js';
import { perimetroDeTitulos, periodo } from '../js/motor/rentabilidade.js';
import { coletar } from '../ferramentas/pluggy.mjs';
import { proporPluggy } from '../js/importar/reconhecer.js';
import { perto } from './apoio.js';

for (const dia of ['2026-12-30', '2026-01-01', '2027-02-28', '2028-02-29']) test(`demonstração de ${dia}: válida, sem avisos e com rentabilidade completa`, () => {
  const { pacote, cotacoes } = gerarDemo(dia), r = pacote.registros; validarRetrato(pacote);
  const series = new Map(Object.entries(pacote.series).map(([k, pontos]) => [k, { pontos }]));
  const precos = new Precos({ series, cotacoes: new Map(Object.entries(cotacoes)), operacoes: r.operacao, eventos: r.evento });
  const calc = calcular({ ativos: new Map(r.ativo.map(a => [a.id, a])), operacoes: r.operacao, eventos: r.evento, proventos: r.provento, cambioEm: (m, d) => precos.cambio(m, d), ate: dia });
  const estados = [...calc.values()];
  assert.deepEqual(estados.flatMap(e => e.alertas), []);
  assert.ok(r.operacao.every(o => o.data <= dia) && r.provento.every(p => p.status !== 'recebido' || p.dataPagamento <= dia));
  assert.ok(r.provento.some(p => p.status === 'anunciado' && p.dataPagamento > dia));
  const p = periodo(perimetroDeTitulos(estados, precos, dia), null, dia, dia);
  assert.ok(Number.isFinite(p.twr.valor) && Number.isFinite(p.mwr.valor));
  assert.ok(Object.values(pacote.series).every(s => Object.values(s).every(x => x[1] === 'demo')));
});
test('demonstração é sempre igual no mesmo dia', () => {
  const s = () => JSON.stringify(gerarDemo('2026-12-30').pacote.series);
  assert.equal(s(), s());
});
test('ferramenta da Pluggy: percorre páginas, ignora renda fixa e gera o formato importável', async () => {
  const pedidos = [], resposta = {
    '/items/i1': { connector: { name: 'Inter' } },
    '/investments?itemId=i1&pageSize=500&page=1': { totalPages: 2, results: [{ id: 'a', type: 'EQUITY', subtype: 'STOCK', code: 'AAAA3', isin: 'BRX', name: 'EMPRESA A' }] },
    '/investments?itemId=i1&pageSize=500&page=2': { totalPages: 2, results: [{ id: 'b', type: 'FIXED_INCOME', code: 'CDB' }, { id: 'c', type: 'EQUITY', subtype: 'REAL_ESTATE_FUND', code: 'FFFF11' }] },
    '/investments/a/transactions?pageSize=500&page=1': { totalPages: 1, results: [{ id: 't1', type: 'BUY', tradeDate: '2025-01-10T03:00:00Z', date: '2025-01-14T03:00:00Z', quantity: 10, value: 5, amount: 50, expenses: { brokerageFee: 0.3, serviceTax: 0.01, outro: null } }, { id: 't2', type: 'SELL', date: '2025-02-10', quantity: -4, value: 6, amount: -24 }] },
    '/investments/c/transactions?pageSize=500&page=1': { results: [] }
  };
  const { arquivo, semDetalhe } = await coletar(async c => { pedidos.push(c); if (!resposta[c]) throw new Error(`pedido inesperado: ${c}`); return resposta[c]; }, ['i1']);
  assert.equal(arquivo.transacoes.length, 2); assert.deepEqual(semDetalhe, ['FFFF11']); assert.ok(!pedidos.some(p => p.includes('/b/')));
  const [c, v] = proporPluggy(arquivo, () => null);
  assert.deepEqual([c.dados.tipo, c.dados.data, c.dados.quantidade, c.dados.preco, c.dados.conta, c.erros], ['compra', '2025-01-10', 10, 5, 'Inter', []]);
  perto(assert, c.dados.taxas, 0.31); assert.deepEqual([v.dados.tipo, v.dados.quantidade], ['venda', 4]);
});
