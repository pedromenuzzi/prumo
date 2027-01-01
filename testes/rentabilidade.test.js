import test from 'node:test';
import assert from 'node:assert/strict';
import { ATIVOS, compra, venda, evento, provento, serie, montar, perto } from './apoio.js';
import { perimetroDeTitulos, perimetroComCaixa, periodo, semOsQueFaltam, comPrecoProximo, composicaoEm, ponderadaPeloDinheiro, ultimaSessao, decompor } from '../js/motor/rentabilidade.js';
import { lancamentosDeCaixa, saldoPorMoeda, saldosInformados } from '../js/motor/caixa.js';

const A = 'B3:AAAA3', B = 'B3:BBBB4', U = 'EUA:USUS';
const per = (m, hoje) => perimetroDeTitulos(m.estados, m.precos, hoje);

test('sem fluxos no meio, TWR = MWR = retorno simples', () => {
  const m = montar({ operacoes: [compra(A, '2025-01-01', 100, 10)], series: { [A]: serie({ '2025-01-01': 10, '2025-12-31': 12 }) } });
  const p = periodo(per(m, '2025-12-31'), null, '2025-12-31', '2025-12-31');
  perto(assert, p.twr.valor, 0.2); perto(assert, p.mwr.valor, 0.2, 1e-9); perto(assert, p.resultado, 200);
});

test('aporte grande antes de uma queda: patrimônio cresce, mas a rentabilidade é negativa', () => {
  // +10% em janeiro com R$ 1.000; aporte de R$ 10.000 e queda de 10%.
  const m = montar({
    operacoes: [compra(A, '2025-01-01', 100, 10), compra(A, '2025-02-01', 1000, 11)],
    series: { [A]: serie({ '2025-01-01': 10, '2025-01-31': 11, '2025-02-01': 11, '2025-02-28': 9.9 }) }
  });
  const p = periodo(per(m, '2025-02-28'), null, '2025-02-28', '2025-02-28');
  perto(assert, p.twr.valor, 1.1 * 0.9 - 1);           // −1%: não depende do tamanho do aporte
  assert.ok(p.mwr.valor < -0.09);                       // o dinheiro, em média, perdeu bem mais
  perto(assert, p.resultado, 1100 * 9.9 - 12000);
  assert.ok(p.valorFinal > 1000);                       // comparar patrimônio final e inicial daria um "ganho" falso
});

test('provento recebido soma à rentabilidade', () => {
  const m = montar({
    operacoes: [compra(A, '2025-01-01', 100, 10)], proventos: [provento('dividendo', A, '2025-01-20', 100)],
    series: { [A]: serie({ '2025-01-01': 10, '2025-01-20': 9, '2025-01-31': 9 }) }
  });
  const p = periodo(per(m, '2025-01-31'), null, '2025-01-31', '2025-01-31');
  perto(assert, p.twr.valor, 0); perto(assert, p.resultado, 0); perto(assert, p.mwr.valor, 0, 1e-9);
});

test('trocar um ativo por outro no mesmo dia não distorce o TWR', () => {
  const m = montar({
    operacoes: [compra(A, '2025-01-01', 10, 10), venda(A, '2025-01-10', 10, 11), compra(B, '2025-01-10', 1, 110)],
    series: { [A]: serie({ '2025-01-01': 10, '2025-01-09': 10, '2025-01-10': 11 }), [B]: serie({ '2025-01-10': 110, '2025-01-15': 121 }) }
  });
  const p = periodo(per(m, '2025-01-15'), null, '2025-01-15', '2025-01-15');
  perto(assert, p.twr.valor, 1.1 * 1.1 - 1);
});

test('compra feita hoje e taxas aparecem como perda', () => {
  const m = montar({ operacoes: [compra(A, '2025-01-10', 100, 10, { taxas: 10 })], cotacoes: { [A]: { preco: 10, data: '2025-01-10', consultadoEm: '2025-01-10T20:00:00Z', anterior: 9.9, fonte: 'brapi' } } });
  const p = periodo(per(m, '2025-01-10'), null, '2025-01-10', '2025-01-10');
  perto(assert, p.mwr.valor, 1000 / 1010 - 1, 1e-9); perto(assert, p.twr.valor, 1000 / 1010 - 1);
});

test('falta de fechamento no meio: TWR indisponível diz o que falta; MWR continua', () => {
  const m = montar({ operacoes: [compra(A, '2025-01-01', 100, 10), compra(A, '2025-06-02', 100, 14)], series: { [A]: serie({ '2025-12-31': 15 }) } });
  const p = periodo(per(m, '2025-12-31'), null, '2025-12-31', '2025-12-31');
  assert.equal(p.twr.valor, null); assert.deepEqual(p.twr.faltando, [{ id: A, data: '2025-06-01' }]);
  assert.ok(p.mwr.valor > 0);
});

test('ativo sem cotação nenhuma: nada é calculado como se valesse zero', () => {
  const m = montar({ operacoes: [compra(A, '2025-01-01', 100, 10)] });
  const p = periodo(per(m, '2025-12-31'), null, '2025-12-31', '2025-12-31');
  assert.equal(p.mwr.valor, null); assert.equal(p.resultado, null); assert.equal(p.valorFinal, null);
});

test('período no meio da história usa o valor de abertura', () => {
  const m = montar({ operacoes: [compra(A, '2025-01-01', 100, 10), compra(A, '2025-03-10', 100, 12)], series: { [A]: serie({ '2025-01-01': 10, '2025-02-28': 11, '2025-03-09': 12, '2025-03-10': 12, '2025-03-31': 13.2 }) } });
  const p = periodo(per(m, '2025-03-31'), '2025-02-28', '2025-03-31', '2025-03-31');
  perto(assert, p.valorInicial, 1100); perto(assert, p.twr.valor, 13.2 / 11 - 1); perto(assert, p.resultado, 2640 - 1100 - 1200);
});

test('desdobramento não cria ganho falso, com preço bruto ou já ajustado', () => {
  const base = { operacoes: [compra(A, '2025-01-02', 100, 40)], eventos: [evento('desdobramento', A, '2025-02-03', { de: 1, para: 4 })] };
  const bruto = montar({ ...base, series: { [A]: serie({ '2025-01-02': 40, '2025-01-31': 44, '2025-02-28': 11 }) } });
  const ajustado = montar({ ...base, series: { [A]: { pontos: { '2025-01-02': [10, 'brapi', 1, '2025-03-01'], '2025-01-31': [11, 'brapi', 1, '2025-03-01'], '2025-02-28': [11, 'brapi', 1, '2025-03-01'] } } } });
  for (const m of [bruto, ajustado]) {
    perto(assert, m.precos.em(A, '2025-01-31').valor, 44);
    perto(assert, m.precos.em(A, '2025-02-28').valor, 11);
    perto(assert, periodo(per(m, '2025-02-28'), null, '2025-02-28', '2025-02-28').twr.valor, 0.1);
    perto(assert, m.precos.em(A, '2025-02-03', 10).valor, 11); // sexta antes do evento, consultada depois dele
  }
});

test('variação cambial entra no retorno em reais', () => {
  const m = montar({ operacoes: [compra(U, '2025-01-02', 10, 100)], series: { [U]: serie({ '2025-01-02': 100, '2025-12-31': 100 }, 'td'), 'FX:USD': serie({ '2025-01-02': 5, '2025-12-31': 6 }, 'bcb') } });
  perto(assert, periodo(per(m, '2025-12-31'), null, '2025-12-31', '2025-12-31').twr.valor, 0.2);
});

test('decomposição fecha com o resultado total', () => {
  const m = montar({
    operacoes: [compra(A, '2025-01-02', 100, 10, { taxas: 2 }), venda(A, '2025-03-03', 40, 13, { taxas: 1 }), compra(U, '2025-01-02', 10, 100, { cambio: 5 })],
    proventos: [provento('jcp', A, '2025-02-10', 50, { imposto: 7.5 }), provento('amortizacao', U, '2025-02-11', 20, { cambio: 5.5 })],
    eventos: [evento('bonificacao', A, '2025-04-01', { percentual: 10, custoUnitario: 5 })],
    series: { [A]: serie({ '2025-06-30': 12 }), [U]: serie({ '2025-06-30': 110 }, 'td'), 'FX:USD': serie({ '2025-06-30': 5.8 }, 'bcb') }
  });
  const p = periodo(per(m, '2025-06-30'), null, '2025-06-30', '2025-06-30'), d = decompor(m.estados, p);
  const naoRealizado = 66 * 12 - m.calc.get(A).custoBRL + 10 * 110 * 5.8 - m.calc.get(U).custoBRL;
  perto(assert, d.naoRealizado, naoRealizado, 1e-6);
  perto(assert, d.proventos, 42.5); perto(assert, d.bonificacoes, 30);
  perto(assert, d.naoRealizado + d.realizado + d.proventos + d.bonificacoes, p.resultado, 1e-6);
});

test('última sessão usa o fechamento anterior da fonte e desconta compras do dia', () => {
  const q = (preco, anterior) => ({ preco, anterior, data: '2025-01-10', consultadoEm: '2025-01-10T21:00:00Z', fonte: 'brapi' });
  const m = montar({ operacoes: [compra(A, '2025-01-02', 100, 10), compra(A, '2025-01-10', 100, 11)], cotacoes: { [A]: q(11, 10) } });
  const s = ultimaSessao(m.estados, m.precos, '2025-01-10');
  perto(assert, s.resultado, 100); perto(assert, s.valor, 2200 / 2100 - 1); assert.equal(s.sessao, '2025-01-10');
});

test('caixa controlado: comprar com dinheiro em caixa não é aporte', () => {
  const movimentos = [{ tipo: 'aporte', data: '2025-01-01', valor: 2000, moeda: 'BRL' }];
  const m = montar({ operacoes: [compra(A, '2025-01-01', 100, 10)], proventos: [provento('dividendo', A, '2025-01-20', 100)], series: { [A]: serie({ '2025-01-01': 10, '2025-01-31': 11 }) } });
  const l = lancamentosDeCaixa({ movimentos, operacoes: [compra(A, '2025-01-01', 100, 10)], proventos: [provento('dividendo', A, '2025-01-20', 100)], ativos: ATIVOS });
  perto(assert, saldoPorMoeda(l, '2025-01-31').BRL, 1100);
  const p = periodo(perimetroComCaixa(m.estados, m.precos, '2025-01-31', l), null, '2025-01-31', '2025-01-31');
  perto(assert, p.valorFinal, 2200); perto(assert, p.twr.valor, 0.1); assert.equal(p.entradas, 2000);
});

test('saldo informado: vale o mais recente de cada conta', () => {
  const s = saldosInformados([
    { tipo: 'saldo', data: '2025-01-01', conta: 'Inter', moeda: 'BRL', valor: 10 }, { tipo: 'saldo', data: '2025-02-01', conta: 'Inter', moeda: 'BRL', valor: 30 },
    { tipo: 'saldo', data: '2025-01-15', conta: 'Outra', moeda: 'USD', valor: 5 }, { tipo: 'saldo', data: '2025-09-01', conta: 'Inter', moeda: 'BRL', valor: 99 }
  ], '2025-06-30');
  assert.deepEqual(s.map(x => x.valor).sort((a, b) => a - b), [5, 30]);
});

test('TIR confere com cálculo independente', () => {
  // 100 no começo e 100 no início do 51º de 100 dias (restam 50), valor final 220: 100x + 100·raiz(x) = 220
  const x = ((-100 + Math.sqrt(100 ** 2 + 4 * 100 * 220)) / 200) ** 2;
  perto(assert, ponderadaPeloDinheiro(100, 220, [{ data: '2025-02-21', valor: 100 }], '2025-01-01', '2025-04-11'), x - 1, 1e-9);
  perto(assert, ponderadaPeloDinheiro(100, 0, [], '2025-01-01', '2025-04-11'), -1, 1e-6);
});

test('sem posição no período não há retorno; venda a descoberto isolada não ganha taxa', () => {
  const op = (tipo, data, q, p) => ({ id: tipo + data, tipo, ativoId: 'B3:AAAA3', data, quantidade: q, preco: p, taxas: 0 });
  const m = montar({ operacoes: [op('venda', '2024-11-08', 17, 16.38), op('compra', '2025-04-10', 17, 16.06)], eventos: [{ id: 'd', tipo: 'descoberto', ativoId: 'B3:AAAA3', data: '2024-11-08' }] });
  const per = perimetroDeTitulos(m.estados, m.precos, '2026-12-30');
  assert.equal(periodo(per, '2025-12-31', '2026-12-30', '2026-12-30'), null);
  const tudo = periodo(per, null, '2026-12-30', '2026-12-30');
  perto(assert, tudo.resultado, 17 * (16.38 - 16.06)); assert.equal(tudo.mwr.valor, null); assert.equal(tudo.twr.valor, null);
});

test('ativo sem fechamentos fica de fora, com nome, em vez de travar a conta', () => {
  const operacoes = [compra('B3:AAAA3', '2025-01-02', 100, 10), compra('B3:FFFF11', '2025-02-03', 2, 100), compra('B3:AAAA3', '2025-03-03', 10, 12)];
  const series = { 'B3:AAAA3': serie({ '2025-01-02': 10, '2025-01-31': 11, '2025-02-28': 11.5, '2025-03-03': 12, '2025-03-31': 13 }) };
  const m = montar({ operacoes, series }), dados = { estados: m.estados, precos: m.precos, hoje: '2025-12-30' };
  const r = periodo(perimetroDeTitulos(m.estados, m.precos, '2025-12-30'), null, '2025-03-31', '2025-12-30');
  assert.equal(r.twr.valor, null);
  const q = semOsQueFaltam(dados, null, '2025-03-31', r.twr.faltando);
  const so = montar({ operacoes: operacoes.filter(o => o.ativoId === 'B3:AAAA3'), series }), igual = periodo(perimetroDeTitulos(so.estados, so.precos, '2025-12-30'), null, '2025-03-31', '2025-12-30');
  assert.deepEqual(q.fora, ['B3:FFFF11']); perto(assert, q.twr.valor, igual.twr.valor); perto(assert, q.resultado, igual.resultado);
  perto(assert, q.parte, 200 / 1200); // maior peso no custo, em 03/02
  assert.equal(semOsQueFaltam(dados, null, '2025-03-31', r.twr.faltando, 0.1), null); // pesa demais: não representa a carteira
  assert.equal(semOsQueFaltam(dados, null, '2025-03-31', [{ id: 'FX:USD', data: '2025-02-03' }]), null);
  assert.equal(semOsQueFaltam({ ...dados, trocas: [['B3:FFFF11', 'B3:AAAA3']] }, null, '2025-03-31', r.twr.faltando), null); // a troca leva o par junto
});

test('sem fechamento do dia, vale o preço real mais próximo, com o ativo nomeado', () => {
  const operacoes = [compra('B3:AAAA3', '2025-01-02', 100, 10), compra('B3:FFFF11', '2025-02-03', 2, 100), compra('B3:AAAA3', '2025-03-03', 10, 12), compra('B3:FFFF11', '2025-03-10', 1, 104)];
  const aaaa = { '2025-01-02': 10, '2025-01-31': 11, '2025-02-03': 11, '2025-02-28': 11.5, '2025-03-03': 12, '2025-03-07': 12, '2025-03-10': 12, '2025-03-31': 13 };
  const m = montar({ operacoes, series: { 'B3:AAAA3': serie(aaaa) } }), dados = { estados: m.estados, precos: m.precos, hoje: '2025-12-30' };
  const r = periodo(perimetroDeTitulos(m.estados, m.precos, '2025-12-30'), null, '2025-03-31', '2025-12-30');
  assert.equal(r.twr.valor, null); assert.ok(r.twr.faltando.every(x => x.id === 'B3:FFFF11'));
  const q = comPrecoProximo(dados, null, '2025-03-31', r.twr.faltando);
  // FFFF11 só tem os preços de 03/02 (100) e 10/03 (104); na véspera de 03/03 o mais próximo já é o de 10/03
  const k = (1100 / 1000) * ((1150 + 208) / 1300) * ((1320 + 208) / (1358 + 120)) * ((1430 + 312) / (1320 + 312));
  assert.deepEqual(q.antigos, ['B3:FFFF11']); assert.deepEqual(q.fora, []); perto(assert, q.twr.valor, k - 1); perto(assert, q.resultado, 1430 + 312 - 1000 - 200 - 120 - 104);
  perto(assert, q.peso, 304 / 1424);
  const c = composicaoEm(m.estados, m.precos, '2025-02-28'); assert.deepEqual([c.antigos, c.semPreco], [['B3:FFFF11'], []]); perto(assert, c.ganho, 150 + 8);
});

test('preço velho demais não serve: o ativo volta a ficar de fora', () => {
  const operacoes = [compra('B3:AAAA3', '2025-01-02', 100, 10), compra('B3:FFFF11', '2025-01-03', 2, 100)];
  const m = montar({ operacoes, series: { 'B3:AAAA3': serie({ '2025-01-02': 10, '2025-01-03': 10, '2025-03-31': 13 }) } }), dados = { estados: m.estados, precos: m.precos, hoje: '2025-12-30' };
  const r = periodo(perimetroDeTitulos(m.estados, m.precos, '2025-12-30'), null, '2025-03-31', '2025-12-30'), q = comPrecoProximo(dados, null, '2025-03-31', [...r.twr.faltando, ...r.mwr.faltando]);
  assert.deepEqual([q.fora, q.antigos], [['B3:FFFF11'], []]); perto(assert, q.twr.valor, 0.3);
  assert.deepEqual(composicaoEm(m.estados, m.precos, '2025-03-31').semPreco, ['B3:FFFF11']);
});

test('se os preços antigos pesariam demais, a conta não é feita com eles', () => {
  const operacoes = [compra('B3:AAAA3', '2025-01-02', 10, 10), compra('B3:FFFF11', '2025-01-03', 10, 100)];
  const m = montar({ operacoes, series: { 'B3:AAAA3': serie({ '2025-01-02': 10, '2025-01-03': 10, '2025-01-31': 13 }) } }), dados = { estados: m.estados, precos: m.precos, hoje: '2025-12-30' };
  const r = periodo(perimetroDeTitulos(m.estados, m.precos, '2025-12-30'), null, '2025-01-31', '2025-12-30');
  assert.equal(comPrecoProximo(dados, null, '2025-01-31', [...r.twr.faltando, ...r.mwr.faltando]), null);
});

test('começo do período: preço do fim, ou longe demais para o tamanho dele, não serve', () => {
  const H = '2026-12-31', cot = (preco, data = H) => ({ preco, anterior: null, data, sessao: data, consultadoEm: `${data}T20:00:00Z`, fonte: 'lista', moeda: 'BRL' });
  const ver = (S, { operacoes, series = {}, cotacoes = { 'B3:AAAA3': cot(41.8) } }, E = H, limite = 1) => {
    const m = montar({ operacoes, series, cotacoes }), r = periodo(perimetroDeTitulos(m.estados, m.precos, H), S, E, H);
    return r.twr.valor != null ? r : comPrecoProximo({ estados: m.estados, precos: m.precos, hoje: H }, S, E, [...r.twr.faltando, ...r.mwr.faltando], limite);
  };
  const MES = '2026-11-30', A = compra('B3:AAAA3', '2026-11-10', 100, 38), antiga = compra('B3:AAAA3', '2026-08-10', 50, 40);
  assert.equal(ver(MES, { operacoes: [A] }), null); // o ganho de novembro não é "deste mês"
  assert.equal(ver(MES, { operacoes: [antiga] }), null); // só o preço de hoje: hoje menos hoje
  assert.equal(ver(MES, { operacoes: [antiga], series: { 'B3:AAAA3': serie({ [H]: 41.8 }) } }), null);
  perto(assert, ver(null, { operacoes: [A] }).twr.valor, 0.1); perto(assert, ver('2025-12-31', { operacoes: [A] }).twr.valor, 0.1); // desde a compra, nada muda
  const perto5 = ver(MES, { operacoes: [antiga], series: { 'B3:AAAA3': serie({ '2026-12-04': 38 }) } }); perto(assert, perto5.twr.valor, 0.1); assert.deepEqual(perto5.antigos, ['B3:AAAA3']); // quatro dias depois: aproximado
  const real = ver(MES, { operacoes: [antiga], series: { 'B3:AAAA3': serie({ '2026-11-27': 38 }) } }); perto(assert, real.twr.valor, 0.1); assert.equal(real.antigos, undefined); // fechamento de verdade: conta exata
  const trimestre = ver('2026-09-30', { operacoes: [antiga], series: { 'B3:AAAA3': serie({ '2026-10-15': 38 }) } }); perto(assert, trimestre.twr.valor, 0.1); // 15 dias em 92 servem
  assert.equal(ver(MES, { operacoes: [antiga, venda('B3:AAAA3', '2026-12-03', 50, 45)] }), null); // vendido: o preço da venda não abre o mês
  // Na carteira, quem não tem preço para o começo fica de fora, com nome, em vez de entrar com 0%.
  const dois = { operacoes: [compra('B3:BBBB4', '2026-08-10', 100, 40), antiga], series: { 'B3:BBBB4': serie({ '2026-08-10': 40, '2026-11-30': 40, [H]: 44 }) }, cotacoes: { 'B3:AAAA3': cot(41.8), 'B3:BBBB4': cot(44) } };
  const q = ver(MES, dois, H, 0.5); perto(assert, q.twr.valor, 0.1); assert.deepEqual([q.fora, q.antigos], [['B3:AAAA3'], []]);
  // Mês passado sem fechamento no fim: o preço do começo não fecha o mês.
  assert.equal(ver('2026-10-31', { operacoes: [antiga], series: { 'B3:AAAA3': serie({ '2026-10-31': 40, '2026-12-31': 44 }) } }, '2026-11-30'), null);
});

test('preço mais próximo: antes ou depois, na escala de quantidades da data pedida', () => {
  const m = montar({ operacoes: [compra('B3:AAAA3', '2025-01-02', 10, 40), compra('B3:AAAA3', '2025-02-20', 10, 22)], eventos: [{ id: 'd', tipo: 'desdobramento', ativoId: 'B3:AAAA3', data: '2025-02-10', de: 1, para: 2 }] });
  const p = d => m.precos.maisProximo('B3:AAAA3', d, 45)?.valor;
  perto(assert, p('2025-01-10'), 40); perto(assert, p('2025-02-05'), 44); perto(assert, p('2025-02-19'), 22); assert.equal(p('2025-06-30'), undefined);
});
