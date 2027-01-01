import test from 'node:test';
import assert from 'node:assert/strict';
import { dividirAporte, ajustarPara100, dividirIgual, margemDoTeto, tetoPorDividendos, vigiarTetos } from '../js/motor/aporte.js';
import { perto } from './apoio.js';

const item = (id, peso, preco, x = {}) => ({ id, peso, preco, passo: 1, ...x }), por = (r, id) => r.itens.find(x => x.id === id);

test('aporte: cada ativo recebe a sua porcentagem, em ações inteiras, e a sobra aparece', () => {
  const r = dividirAporte({ valor: 1000, itens: [item('A', 50, 30), item('B', 30, 70), item('C', 20, 11)], aproveitar: false });
  assert.deepEqual(r.itens.map(x => [x.id, x.alvo, x.quantidade, x.gasto]), [['A', 500, 16, 480], ['B', 300, 4, 280], ['C', 200, 18, 198]]);
  assert.deepEqual([r.soma, r.comprado, r.sobra, r.livre], [100, 958, 42, 0]);
});
test('aporte: aproveitar a sobra compra de quem ficou mais longe do alvo, sem passar do valor', () => {
  const r = dividirAporte({ valor: 1000, itens: [item('A', 50, 30), item('B', 30, 70), item('C', 20, 11)] });
  assert.deepEqual(r.itens.map(x => x.quantidade), [17, 4, 19]); assert.deepEqual([r.comprado, r.sobra], [999, 1]); // A faltavam 20 de 30; B, 20 de 70; C, 2 de 11
  for (const valor of [0, 1, 37.5, 999.99, 12345.67]) { const q = dividirAporte({ valor, itens: [item('A', 33.3, 27.31), item('B', 33.3, 104.02), item('C', 33.4, 9.87)] }); assert.ok(q.comprado <= valor + 1e-9 && q.sobra >= 0, String(valor)); perto(assert, q.comprado + q.sobra, valor, 1e-6); }
});
test('aporte: o que não soma 100% fica no caixa; o que passa de 100% é dividido na proporção', () => {
  const menos = dividirAporte({ valor: 1000, itens: [item('A', 50, 10), item('B', 30, 10)] });
  assert.deepEqual([por(menos, 'A').alvo, por(menos, 'B').alvo, menos.livre, menos.comprado, menos.sobra], [500, 300, 200, 800, 200]);
  const mais = dividirAporte({ valor: 1000, itens: [item('A', 100, 10), item('B', 60, 10)] });
  assert.deepEqual([por(mais, 'A').alvo, por(mais, 'B').alvo, mais.soma, mais.livre], [625, 375, 160, 0]);
  assert.equal(dividirAporte({ valor: 100, itens: [item('A', 33.3, 1), item('B', 33.3, 1), item('C', 33.4, 1)] }).itens.reduce((s, x) => s + x.alvo, 0), 100);
});
test('aporte: pular quem está acima do teto passa a parte dele aos outros', () => {
  const itens = [item('A', 50, 10, { acima: true }), item('B', 30, 10), item('C', 10, 10)], r = dividirAporte({ valor: 1000, itens, pularAcima: true });
  assert.deepEqual(r.itens.map(x => [x.alvo, x.pulado]), [[0, true], [675, false], [225, false]]); assert.equal(r.livre, 100); // continuam 90% do aporte
  assert.equal(por(dividirAporte({ valor: 1000, itens }), 'A').alvo, 500);
  const todos = dividirAporte({ valor: 1000, itens: itens.slice(0, 1), pularAcima: true }); assert.deepEqual([todos.comprado, todos.sobra], [0, 1000]);
});
test('aporte: sem cotação o valor fica reservado; frações respeitam o passo do mercado', () => {
  const r = dividirAporte({ valor: 1000, itens: [item('A', 50, null), item('T', 30, 15000, { passo: 0.01 }), item('U', 20, 1234.5, { passo: 0.0001 })] });
  assert.deepEqual([por(r, 'A').alvo, por(r, 'A').quantidade, r.semPreco], [500, null, 500]);
  perto(assert, por(r, 'T').quantidade, 0.02); perto(assert, por(r, 'U').quantidade, 0.162, 1e-9); assert.ok(r.sobra >= 0 && r.comprado + r.semPreco + r.sobra <= 1000 + 1e-6);
  const vazio = dividirAporte({ valor: null, itens: [] }); assert.deepEqual([vazio.comprado, vazio.sobra, vazio.soma], [0, 0, 0]);
});
test('prioridades: ajustar para 100% mantém a proporção, e dividir igual fecha a conta', () => {
  assert.deepEqual(ajustarPara100([50, 30]), [62.5, 37.5]); assert.deepEqual(ajustarPara100([1, 1, 1]), [33.4, 33.3, 33.3]); assert.deepEqual(ajustarPara100([0, 0]), [50, 50]); assert.deepEqual(ajustarPara100([100, 60, 0]), [62.5, 37.5, 0]);
  assert.deepEqual(dividirIgual(3), [33.4, 33.3, 33.3]); assert.deepEqual(dividirIgual(4), [25, 25, 25, 25]); assert.deepEqual(dividirIgual(0), []);
  for (let n = 1; n < 40; n++) perto(assert, dividirIgual(n).reduce((s, x) => s + x, 0), 100, 1e-9);
});
test('margem de segurança: positiva abaixo do teto, negativa acima', () => {
  assert.deepEqual([margemDoTeto(36, 40), margemDoTeto(40, 40), margemDoTeto(44, 40)].map(x => [+x.margem.toFixed(4), x.lado]), [[0.1, 'abaixo'], [0, 'teto'], [-0.1, 'acima']]);
  for (const [p, t] of [[null, 40], [36, null], [36, 0], [0, 40]]) assert.equal(margemDoTeto(p, t), null);
  assert.equal(tetoPorDividendos(2.4, 6), 40); assert.equal(tetoPorDividendos(2.4, 0), null); assert.equal(tetoPorDividendos(null, 6), null);
});
test('aviso do teto: só quando o preço cruza, não quando a pessoa muda o teto', () => {
  const planos = teto => [{ id: 'A', teto }], preco = v => () => (v == null ? null : { valor: v });
  let r = vigiarTetos(planos(40), preco(42), {}, 't1'); assert.deepEqual([r.novo.A.lado, r.novo.A.visto, r.mudou], ['acima', true, true]);
  r = vigiarTetos(planos(40), preco(41), r.novo, 't2'); assert.equal(r.mudou, false);
  r = vigiarTetos(planos(40), preco(40), r.novo, 't3'); assert.deepEqual(r.novo.A, { teto: 40, lado: 'abaixo', preco: 40, em: 't3', visto: false });
  assert.equal(vigiarTetos(planos(40), preco(39), r.novo, 't4').mudou, false); // continua sem visto, sem repetir
  assert.deepEqual([vigiarTetos(planos(40), preco(43), r.novo, 't5').novo.A.lado, vigiarTetos(planos(40), preco(null), r.novo, 't5').novo.A.em], ['acima', 't3']); // sem cotação, guarda o que sabia
  assert.equal(vigiarTetos(planos(30), preco(39), r.novo, 't6').novo.A.visto, true); assert.deepEqual(vigiarTetos(planos(undefined), preco(39), r.novo, 't7').novo, {});
});
