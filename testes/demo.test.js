import test from 'node:test';
import assert from 'node:assert/strict';
import { gerarDemo } from '../js/demo.js';
import { validarRetrato } from '../js/estado.js';
import { calcular } from '../js/motor/posicoes.js';
import { Precos } from '../js/motor/precos.js';
import { perimetroDeTitulos, periodo } from '../js/motor/rentabilidade.js';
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
