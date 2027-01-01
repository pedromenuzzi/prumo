import test from 'node:test';
import assert from 'node:assert/strict';
import { ATIVOS, compra, venda, evento, provento, serie, montar, perto } from './apoio.js';
import { INDICES, variacaoDoIndice } from '../js/motor/indices.js';
import { Precos } from '../js/motor/precos.js';
import { acumulada, composicaoEm, perimetroDeTitulos, periodo } from '../js/motor/rentabilidade.js';
import { posicao, datasDaCurva, porCotas } from '../js/visao.js';
import { grupoDe, distribuir } from '../js/motor/alocacao.js';

const ix = id => INDICES.find(x => x.id === id), com = s => new Precos({ series: new Map(Object.entries(s)), cotacoes: new Map() });

test('CDI: cada taxa rende até o dia útil seguinte; série curta não vira número', () => {
  const p = com({ 'IX:CDI': serie({ '2025-01-02': 0.05, '2025-01-03': 0.05, '2025-01-06': 0.06 }, 'bcb') });
  perto(assert, variacaoDoIndice(ix('cdi'), '2025-01-02', '2025-01-03', p), 0.0005);
  perto(assert, variacaoDoIndice(ix('cdi'), '2025-01-02', '2025-01-07', p), 1.0005 ** 2 * 1.0006 - 1);
  perto(assert, variacaoDoIndice(ix('cdi'), '2025-01-01', '2025-01-02', p), 0);
  assert.equal(variacaoDoIndice(ix('cdi'), '2024-06-01', '2025-01-07', p), null);
  assert.equal(variacaoDoIndice(ix('cdi'), '2025-01-02', '2025-03-01', p), null);
});
test('IPCA conta só meses inteiros; índice de bolsa usa o preço do ETF', () => {
  const p = com({ 'IX:IPCA': serie({ '2025-01-01': 0.5, '2025-02-01': 1, '2025-03-01': -0.1 }, 'bcb'), 'B3:BOVA11': serie({ '2024-12-30': 100, '2025-02-28': 110 }) });
  perto(assert, variacaoDoIndice(ix('ipca'), '2024-12-31', '2025-03-15', p), 1.005 * 1.01 - 1);
  perto(assert, variacaoDoIndice(ix('ipca'), '2025-01-10', '2025-03-31', p), 1.01 * 0.999 - 1);
  perto(assert, variacaoDoIndice(ix('ibov'), '2024-12-31', '2025-03-01', p), 0.1);
  assert.equal(variacaoDoIndice(ix('ibov'), '2024-12-31', '2025-06-01', p), null);
});
test('curva acumulada termina no mesmo número do período inteiro', () => {
  const m = montar({ operacoes: [compra('B3:AAAA3', '2025-01-02', 100, 10), compra('B3:AAAA3', '2025-02-10', 50, 12), venda('B3:AAAA3', '2025-03-10', 30, 9)], proventos: [provento('dividendo', 'B3:AAAA3', '2025-02-20', 40)],
    series: { 'B3:AAAA3': serie({ '2025-01-02': 10, '2025-01-31': 11, '2025-02-07': 11.5, '2025-02-10': 12, '2025-02-20': 11, '2025-02-28': 10, '2025-03-10': 9, '2025-03-31': 9.5 }) } });
  const per = perimetroDeTitulos(m.estados, m.precos, '2025-12-30'), tudo = periodo(per, null, '2025-03-31', '2025-12-30');
  const c = acumulada(per, [tudo.inicio, '2025-01-31', '2025-02-28', '2025-03-31'], '2025-12-30');
  assert.equal(c[0], 0); perto(assert, c.at(-1), tudo.twr.valor); perto(assert, c[1], 0.1);
  assert.equal(acumulada(per, [tudo.inicio, '2025-01-31', '2025-05-30'], '2025-12-30').at(-1), null); // sem fechamento, sem número
});
test('patrimônio por mês: ativo sem preço entra pelo custo e é nomeado', () => {
  const m = montar({ operacoes: [compra('B3:AAAA3', '2025-01-02', 100, 10), compra('B3:FFFF11', '2024-12-02', 2, 100)], series: { 'B3:AAAA3': serie({ '2025-01-31': 12 }) } });
  const c = composicaoEm(m.estados, m.precos, '2025-01-31');
  assert.deepEqual([c.custo, c.ganho, c.semPreco, c.valido], [1200, 200, ['B3:FFFF11'], true]);
  assert.equal(composicaoEm(m.estados, m.precos, '2025-06-30').valido, false);
});
test('rentabilidade da posição: valorização e proventos da posição atual, sobre o custo', () => {
  const m = montar({ operacoes: [compra('B3:AAAA3', '2024-01-02', 10, 10), venda('B3:AAAA3', '2024-06-03', 10, 11), compra('B3:AAAA3', '2025-01-02', 100, 10)], proventos: [provento('dividendo', 'B3:AAAA3', '2024-03-01', 999), provento('dividendo', 'B3:AAAA3', '2025-02-03', 50)], series: { 'B3:AAAA3': serie({ '2025-03-31': 11 }) } });
  const p = posicao(m.calc.get('B3:AAAA3'), m.precos, '2025-03-31');
  perto(assert, p.difPMPct, 0.1); perto(assert, p.proventosBRL, 50); perto(assert, p.retornoPct, 0.15);
});
test('units contam como ações; curva longa usa fins de mês e não repete a borda', () => {
  assert.equal(grupoDe('unit'), 'acao');
  assert.deepEqual(distribuir([{ ativo: { classe: 'unit' }, valorBRL: 1 }, { ativo: { classe: 'acao' }, valorBRL: 3 }], 'classe').map(x => [x.nome, x.valor]), [['Ações', 4]]);
  assert.deepEqual(datasDaCurva('2025-01-30', '2025-06-02'), ['2025-01-30', '2025-02-28', '2025-03-31', '2025-04-30', '2025-06-02']);
});
test('as duas rentabilidades: a do dinheiro pesa cada compra, a por cotas não', () => {
  const m = montar({ operacoes: [compra('B3:AAAA3', '2025-01-02', 1, 10), compra('B3:AAAA3', '2025-02-03', 9, 20)], series: { 'B3:AAAA3': serie({ '2025-01-02': 10, '2025-01-31': 20, '2025-02-03': 20, '2025-03-31': 20 }) } }), v = { precos: m.precos, dia: '2025-03-31', trocas: [] };
  perto(assert, posicao(m.calc.get('B3:AAAA3'), m.precos, v.dia).retornoPct, 10 / 190);
  assert.equal(porCotas(v, m.estados).aprox, false); perto(assert, porCotas(v, m.estados).valor, 1);
});
test('por cotas de um ativo sem fechamentos: usa os preços das operações e avisa', () => {
  const m = montar({ operacoes: [compra('B3:FFFF11', '2025-01-02', 1, 100), compra('B3:FFFF11', '2025-02-03', 1, 110)], series: { 'B3:FFFF11': serie({ '2025-03-31': 121 }) } }), v = { precos: m.precos, dia: '2025-03-31', trocas: [] };
  const c = porCotas(v, m.estados); assert.equal(c.aprox, true);
  perto(assert, c.valor, 121 / 100 - 1); // a segunda compra não pode diluir o que a primeira já tinha rendido
});

test('rentabilidade depois de venda parcial: contam só os proventos das ações que ficaram', () => {
  const A = 'B3:AAAA3', B = 'B3:BBBB4', dia = '2025-06-30', s = { [A]: serie({ '2025-06-30': 60 }), [B]: serie({ '2025-06-30': 60 }) }, pos = (x, id = A) => posicao(x.calc.get(id), x.precos, dia);
  const base = [compra(A, '2025-01-10', 1000, 60)], div = provento('dividendo', A, '2025-03-10', 3000);
  let p = pos(montar({ series: s, operacoes: [...base, venda(A, '2025-04-10', 900, 60)], proventos: [div] }));
  perto(assert, p.proventosBRL, 300); perto(assert, p.retornoPct, 0.05); // antes dava 50%
  perto(assert, pos(montar({ series: s, operacoes: base, proventos: [div] })).retornoPct, 0.05); // vender parte não muda a rentabilidade do que ficou
  // Vendeu entre a data-com e o pagamento: o extrato diz sobre quantas ações o valor foi pago.
  p = pos(montar({ series: s, operacoes: [...base, venda(A, '2025-03-05', 900, 60)], proventos: [{ ...div, quantidade: 1000 }] })); perto(assert, p.retornoPct, 0.05);
  p = pos(montar({ series: s, operacoes: [...base, venda(A, '2025-03-05', 900, 60)], proventos: [{ ...div, dataCom: '2025-03-01' }] })); perto(assert, p.retornoPct, 0.05);
  // Zerou e recomprou: a posição nova começa sem os proventos da antiga, mesmo os pagos depois da venda.
  p = pos(montar({ series: s, operacoes: [...base, venda(A, '2025-03-05', 1000, 60), compra(A, '2025-05-05', 10, 60)], proventos: [div] })); perto(assert, p.retornoPct, 0);
  // Troca de código: o custo migra, e os proventos dele também.
  const t = montar({ series: s, operacoes: base, proventos: [div], eventos: [evento('troca', A, '2025-05-02', { destinoId: B, de: 1, para: 1 })] }); perto(assert, pos(t, B).retornoPct, 0.05);
  assert.deepEqual(t.calc.get(B).mantidas, [{ data: '2025-03-10', brl: 3000 }]);
  perto(assert, t.calc.get(A).proventosBRL, 3000); // o total recebido continua inteiro
});
