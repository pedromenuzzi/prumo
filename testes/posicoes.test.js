import test from 'node:test';
import assert from 'node:assert/strict';
import { compra, venda, evento, provento, serie, montar, perto } from './apoio.js';
import { situacaoEm } from '../js/motor/posicoes.js';

const A = 'B3:AAAA3', B = 'B3:BBBB4', F = 'B3:FFFF11', U = 'EUA:USUS';

test('preço médio soma taxas de compra e pondera pela quantidade', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 100, 10, { taxas: 5 }), compra(A, '2025-02-10', 200, 13, { taxas: 10 })] });
  const a = calc.get(A);
  assert.equal(a.q, 300); perto(assert, a.custo, 3615); perto(assert, a.pm, 12.05);
});

test('venda não muda o preço médio, desconta taxas e apura o resultado', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 100, 10), compra(A, '2025-01-20', 100, 20), venda(A, '2025-02-10', 50, 18, { taxas: 3 })] });
  const a = calc.get(A);
  assert.equal(a.q, 150); perto(assert, a.pm, 15); perto(assert, a.realizado, 50 * 18 - 3 - 50 * 15);
});

test('zerar e recomprar recomeça o preço médio', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 100, 10), venda(A, '2025-02-10', 100, 12), compra(A, '2025-03-10', 10, 30)] });
  perto(assert, calc.get(A).pm, 30); perto(assert, calc.get(A).realizado, 200);
});

test('quantidades fracionárias zeram sem sobra de arredondamento', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 0.1, 10), compra(A, '2025-01-11', 0.2, 10), venda(A, '2025-02-10', 0.3, 12)] });
  assert.equal(calc.get(A).q, 0); assert.equal(calc.get(A).custo, 0); assert.equal(calc.get(A).alertas.length, 0);
});

test('desdobramento e grupamento preservam o custo total', () => {
  const ops = [compra(A, '2025-01-10', 100, 40)];
  const d = montar({ operacoes: ops, eventos: [evento('desdobramento', A, '2025-02-01', { de: 1, para: 4 })] }).calc.get(A);
  assert.equal(d.q, 400); perto(assert, d.custo, 4000); perto(assert, d.pm, 10);
  const g = montar({ operacoes: ops, eventos: [evento('grupamento', A, '2025-02-01', { de: 10, para: 1 })] }).calc.get(A);
  assert.equal(g.q, 10); perto(assert, g.pm, 400);
});

test('no mesmo dia o evento vale antes das operações, que já saem no preço novo', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 100, 40), venda(A, '2025-02-01', 400, 11)], eventos: [evento('desdobramento', A, '2025-02-01', { de: 1, para: 4 })] });
  assert.equal(calc.get(A).q, 0); perto(assert, calc.get(A).realizado, 400); assert.equal(calc.get(A).alertas.length, 0);
});

test('bonificação entra pelo custo atribuído', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 100, 20)], eventos: [evento('bonificacao', A, '2025-03-01', { percentual: 10, custoUnitario: 8 })] });
  const a = calc.get(A);
  perto(assert, a.q, 110); perto(assert, a.custo, 2080); perto(assert, a.pm, 2080 / 110); perto(assert, a.bonificadoBRL, 80);
});

test('amortização reduz o custo; o excedente vira resultado', () => {
  const ops = [compra(F, '2025-01-10', 10, 100)];
  const a = montar({ operacoes: ops, proventos: [provento('amortizacao', F, '2025-02-10', 150)] }).calc.get(F);
  perto(assert, a.custo, 850); perto(assert, a.pm, 85); assert.equal(a.proventosBRL, 0); assert.equal(a.vendas.length, 0);
  const b = montar({ operacoes: ops, proventos: [provento('amortizacao', F, '2025-02-10', 1100)] }).calc.get(F);
  perto(assert, b.custo, 0); perto(assert, b.realizado, 100);
});

test('troca de código leva quantidade e custo para o novo ativo', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 100, 20), compra(B, '2025-01-10', 10, 30)], eventos: [evento('troca', A, '2025-03-01', { destinoId: B, de: 2, para: 1 })] });
  assert.equal(calc.get(A).q, 0); assert.equal(calc.get(B).q, 60); perto(assert, calc.get(B).custo, 2300);
});

test('venda maior que a posição gera alerta e não cria posição negativa', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 10, 20), venda(A, '2025-02-10', 25, 30)] });
  const a = calc.get(A);
  assert.equal(a.q, 0); perto(assert, a.realizado, 100); assert.match(a.alertas[0].texto, /havia só 10/);
});

test('ativo em dólar: custo em reais pelo câmbio de cada compra', () => {
  const { calc } = montar({
    operacoes: [compra(U, '2025-01-10', 10, 100, { cambio: 5 }), compra(U, '2025-02-10', 10, 200)],
    series: { 'FX:USD': serie({ '2025-02-10': 6 }, 'bcb') }
  });
  const u = calc.get(U);
  perto(assert, u.custo, 3000); perto(assert, u.custoBRL, 5000 + 12000); perto(assert, u.pm, 150); perto(assert, u.pmBRL, 850);
});

test('sem câmbio na data, avisa e não inventa valor em reais', () => {
  const u = montar({ operacoes: [compra(U, '2025-01-10', 10, 100)] }).calc.get(U);
  assert.ok(Number.isNaN(u.custoBRL)); perto(assert, u.custo, 1000); assert.equal(u.alertas[0].tipo, 'cambio');
});

test('provento anunciado não entra no resultado', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 10, 20)], proventos: [provento('dividendo', A, '2025-02-10', 50, { status: 'anunciado' }), provento('jcp', A, '2025-02-10', 100, { imposto: 15 })] });
  perto(assert, calc.get(A).proventosBRL, 85);
});

test('situação em uma data passada', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 10, 20), venda(A, '2025-02-10', 4, 30)] });
  const s = d => situacaoEm(calc.get(A), d).q;
  assert.deepEqual([s('2025-01-09'), s('2025-01-10'), s('2025-02-09'), s('2025-02-10'), s('2026-01-01')], [0, 10, 10, 6, 6]);
});

test('filtro por corretora calcula só com as operações dela', () => {
  const { calc } = montar({ operacoes: [compra(A, '2025-01-10', 10, 20, { conta: 'Inter' }), compra(A, '2025-01-10', 10, 40, { conta: 'Outra' })], aceita: r => r.conta === 'Inter' });
  perto(assert, calc.get(A).pm, 20);
});

test('venda a descoberto: posição negativa, recompra realiza a diferença', () => {
  const e = (tipo, data, q, p, extra) => ({ id: `${tipo}${data}`, tipo, ativoId: 'B3:AAAA3', data, quantidade: q, preco: p, taxas: 0, ...extra });
  const operacoes = [e('compra', '2024-01-02', 10, 20), e('venda', '2024-03-01', 25, 30, { taxas: 5 }), e('compra', '2024-06-03', 20, 22, { taxas: 4 })];
  const ev = [{ id: 'd', tipo: 'descoberto', ativoId: 'B3:AAAA3', data: '2024-03-01' }];
  const com = montar({ operacoes, eventos: ev }).calc.get('B3:AAAA3');
  assert.equal(com.alertas.length, 0);
  // 10 saem do que havia (30−20)×10−2 = 98; 15 a descoberto recebem 447; recompra de 15 custa 333 → 114; sobram 5 a 22,20.
  perto(assert, com.realizado, 98 + 114); perto(assert, com.q, 5); perto(assert, com.pm, 22.2);
  perto(assert, com.fluxos.reduce((s, x) => s + x.orig, 0), 200 - 745 + 444);
  assert.equal(com.descoberto, false);
  const sem = montar({ operacoes, eventos: [] }).calc.get('B3:AAAA3');
  assert.equal(sem.alertas.length, 1); perto(assert, sem.q, 20);
});

test('entrada sem custo (direitos) e troca de código com posição vendida', () => {
  const r = (tipo, id, data, q, p) => ({ id: `${id}${tipo}${data}`, tipo, ativoId: id, data, quantidade: q, preco: p, taxas: 0 });
  const d = montar({ operacoes: [r('compra', 'B3:AAAA3', '2026-08-06', 8, 0), r('venda', 'B3:AAAA3', '2026-08-07', 8, 0.29)] });
  perto(assert, d.calc.get('B3:AAAA3').realizado, 2.32);
  assert.equal(d.precos.observacoes('B3:AAAA3').length, 1); // preço zero não vira cotação
  const t = montar({
    operacoes: [r('venda', 'B3:AAAA3', '2024-01-02', 10, 30), r('compra', 'B3:BBBB4', '2024-05-02', 10, 25)],
    eventos: [{ id: 'd', tipo: 'descoberto', ativoId: 'B3:AAAA3', data: '2024-01-02' }, { id: 't', tipo: 'troca', ativoId: 'B3:AAAA3', destinoId: 'B3:BBBB4', data: '2024-03-01', de: 1, para: 1 }]
  });
  perto(assert, t.calc.get('B3:BBBB4').realizado, 50); assert.equal(t.calc.get('B3:BBBB4').q, 0);
});
