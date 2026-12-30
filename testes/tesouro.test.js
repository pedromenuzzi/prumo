import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerTitulo, ativoDoTesouro, anosQueFaltam } from '../js/motor/tesouro.js';
import { resumir, escrever } from '../ferramentas/tesouro.mjs';
import { identificar, propor } from '../js/importar/reconhecer.js';
import { conferir } from '../js/importar/conferir.js';
import { diaUtilAntes } from '../js/datas.js';
import { calcular } from '../js/motor/posicoes.js';
import { Precos } from '../js/motor/precos.js';
import { perimetroDeTitulos, periodo } from '../js/motor/rentabilidade.js';
import { compra, serie, perto } from './apoio.js';

test('o mesmo título é reconhecido em qualquer grafia', () => {
  for (const [t, esperado] of [['Tesouro Selic 2029', 'Selic 2029'], ['tesouro ipca+ com juros semestrais 2040', 'IPCA+ Juros 2040'], ['IPCA+ Juros 2040', 'IPCA+ Juros 2040'], ['Tesouro IPCA+ 2035', 'IPCA+ 2035'], ['Tesouro Prefixado 2029', 'Prefixado 2029'], ['Tesouro RendA+ Aposentadoria Extra 2050', 'Renda+ 2050'], ['Tesouro Educa+ 2030', 'Educa+ 2030'], ['Tesouro IGPM+ com Juros Semestrais 2031', 'IGP-M+ Juros 2031']]) assert.equal(lerTitulo(t)?.ticker, esperado, t);
  for (const t of ['CDB - CDB123 - BANCO', 'PETR4 - PETROBRAS', 'Tesouro Selic', 'Selic', '', null, 'LCA 2030']) assert.equal(lerTitulo(t), null, String(t));
  const a = ativoDoTesouro(lerTitulo('selic 2029')); assert.deepEqual([a.id, a.nome, a.classe, a.moeda], ['TD:Selic 2029', 'Tesouro Selic 2029', 'tesouro', 'BRL']);
  assert.equal(lerTitulo(a.ticker).ticker, a.ticker); assert.equal(lerTitulo(a.nome).ticker, a.ticker);
});

const CAB = 'Tipo Titulo;Data Vencimento;Data Base;Taxa Compra Manha;Taxa Venda Manha;PU Compra Manha;PU Venda Manha;PU Base Manha';
test('lista oficial vira um arquivo por ano, com o preço de resgate', () => {
  const l = (t, v, d, c, p) => `${t};${v};${d};0,10;0,11;${c};${p};${p}`;
  const r = resumir([CAB, l('Tesouro Selic', '01/03/2029', '30/12/2025', '1.001,50', '1.000,25'), l('Tesouro Selic', '01/03/2029', '02/01/2026', '1002,50', '1001,25'), l('Tesouro Renda+ Aposentadoria Extra', '15/12/2049', '02/01/2026', '500,00', '499,00'), l('Tesouro Educa+', '15/12/2034', '05/01/2026', '700,00', '699,00'),
    l('Tesouro Selic', '01/03/2029', '05/01/2026', '0,00', '0,00'), l('Tesouro Prefixado', '01/01/2009', '05/01/2006', '10,00', '9,00'), l('Tesouro Prefixado', '01/07/2009', '05/01/2006', '10,00', '8,00')].join('\r\n'));
  assert.deepEqual([...r.anos.keys()].sort(), ['2025', '2026']); assert.deepEqual(r.fora, ['Prefixado 2009']); assert.equal(r.ultima, '2026-01-05');
  const j = JSON.parse(escrever('2026', r.anos.get('2026')));
  assert.deepEqual(j.datas, ['2026-01-02', '2026-01-05']);
  assert.deepEqual(j.titulos, { 'Educa+ 2030': [null, 699], 'Renda+ 2030': [499, null], 'Selic 2029': [1001.25, null] });
  assert.throws(() => resumir('Tipo;Data\nx;y'), /mudou de formato/);
  assert.throws(() => resumir([CAB, l('Tesouro Novo', '01/01/2030', '05/01/2026', '1,00', '1,00')].join('\n')), /desconhecido/);
});

test('busca o ano atual, o anterior e só os antigos que faltam', () => {
  assert.deepEqual(anosQueFaltam('2023-05-10', [], '2026-12-30'), [2023, 2024, 2025, 2026]);
  assert.deepEqual(anosQueFaltam('2023-05-10', ['2023-05-10', '2024-01-02', '2026-12-29'], '2026-12-30'), [2025, 2026]);
  assert.deepEqual(anosQueFaltam('2026-05-10', ['2026-12-29'], '2027-01-01'), [2026, 2027]);
  assert.equal(diaUtilAntes('2026-12-28'), '2026-12-25'); assert.equal(diaUtilAntes('2026-12-28', ['2026-12-25', '2026-12-24']), '2026-12-23');
});

const COLS = ['Entrada/Saída', 'Data', 'Movimentação', 'Produto', 'Instituição', 'Quantidade', 'Preço unitário', 'Valor da Operação'];
const ler = linhas => { const l = [COLS, ...linhas]; return propor(l, identificar(l)); };
const vazio = { ativos: new Map(), operacoes: [], eventos: [], proventos: [], cambioEm: () => 1 };
test('extrato da B3: compra, resgate e juros do Tesouro', () => {
  const ps = ler([
    ['Credito', '10/02/2025', 'Compra', 'Tesouro Selic 2029', 'CORRETORA TESTE LTDA', 0.5, 1000, 500], ['Debito', '10/03/2025', 'RESGATE ANTECIPADO', 'Tesouro Selic 2029', 'CORRETORA TESTE LTDA', 0.2, 1010, 202],
    ['Credito', '15/02/2025', 'PAGAMENTO DE JUROS', 'Tesouro IPCA+ com Juros Semestrais 2040', 'CORRETORA TESTE LTDA', 1, 29.5, 29.5], ['Credito', '20/02/2025', 'COMPRA / VENDA', 'CDB - CDBX - BANCO X', 'CORRETORA TESTE LTDA', 10, 1, 10],
    ['Credito', '20/02/2025', 'Transferência', 'Tesouro Selic 2029', 'CORRETORA TESTE LTDA', 0.5, '-', '-']
  ]);
  conferir(ps, { ...vazio, conhecido: (m, t) => (m === 'TD' && t === 'Selic 2029' ? { ticker: t } : null) });
  assert.deepEqual(ps.map(p => p.destino), ['operacao', 'operacao', 'provento', 'ignorar', 'ignorar']);
  assert.deepEqual([ps[0].ativoId, ps[0].situacao, ps[0].incluir, ps[0].dados.tipo, ps[0].dados.quantidade, ps[0].dados.preco], ['TD:Selic 2029', 'ok', true, 'compra', 0.5, 1000]);
  assert.deepEqual([ps[1].dados.tipo, ps[1].situacao, ps[1].dados.quantidade], ['venda', 'atencao', 0.2]);
  assert.deepEqual([ps[2].ativoId, ps[2].dados.tipo, ps[2].dados.valorBruto], ['TD:IPCA+ Juros 2040', 'juros', 29.5]); assert.match(ps[2].checagens.join(), /títulos com preço hoje/);
  // Importar de novo não duplica.
  const de = ler([['Credito', '10/02/2025', 'Compra', 'Tesouro Selic 2029', 'CORRETORA TESTE LTDA', 0.5, 1000, 500]]);
  conferir(de, { ...vazio, ativos: new Map([['TD:Selic 2029', ativoDoTesouro(lerTitulo('Selic 2029'))]]), operacoes: [compra('TD:Selic 2029', '2025-02-10', 0.5, 1000)] });
  assert.ok(de[0].duplicata); assert.equal(de[0].incluir, false);
});

test('modelo e planilha própria aceitam o Tesouro', () => {
  const m = [['tipo', 'mercado', 'ativo', 'data', 'quantidade', 'preco', 'taxas', 'moeda', 'cambio', 'conta', 'situacao', 'observacao'], ['compra', 'TD', 'Tesouro Selic 2029', '10/02/2025', '0,5', '1000', '', '', '', 'X', '', ''], ['compra', '', 'Tesouro Selic 2029', '10/02/2025', '0,5', '1000', '', '', '', 'X', '', ''], ['compra', 'TD', 'ABCD3', '10/02/2025', '1', '10', '', '', '', 'X', '', '']];
  const a = propor(m, identificar(m)); assert.deepEqual(a.map(p => [p.dados.mercado, p.dados.ticker, p.erros.length]), [['TD', 'Selic 2029', 0], ['TD', 'Selic 2029', 0], ['TD', '', 1]]);
  const g = [['Data', 'Papel', 'Operação', 'Qtd', 'Preço'], ['10/02/2025', 'Tesouro IPCA+ 2035', 'Compra', '1,5', '2000'], ['10/02/2025', 'AAAA3', 'Compra', '10', '20']];
  const b = propor(g, identificar(g)); assert.deepEqual(b.map(p => [p.dados.mercado, p.dados.ticker]), [['TD', 'IPCA+ 2035'], ['B3', 'AAAA3']]);
});

test('rentabilidade do Tesouro usa os preços oficiais', () => {
  const id = 'TD:Selic 2029', ativos = new Map([[id, ativoDoTesouro(lerTitulo('Selic 2029'))]]), operacoes = [compra(id, '2025-02-10', 0.5, 1000), compra(id, '2025-03-10', 0.5, 1012)];
  const precos = new Precos({ series: new Map([[id, serie({ '2025-02-10': 999, '2025-03-07': 1009, '2025-03-10': 1011, '2025-03-31': 1020 }, 'tesouro')]]), cotacoes: new Map(), operacoes, eventos: [] });
  const calc = calcular({ ativos, operacoes, eventos: [], proventos: [], cambioEm: () => ({ valor: 1 }) }), hoje = '2025-03-31', c = precos.atual(id, hoje);
  assert.deepEqual([c.valor, c.referencia, c.fonte], [1020, hoje, 'tesouro']); perto(assert, calc.get(id).custo, 1006);
  const r = periodo(perimetroDeTitulos([...calc.values()], precos, hoje), null, hoje, hoje);
  // 500 → 504,5 até a véspera; 504,5 + 506 → 1.020 no segundo trecho.
  perto(assert, r.twr.valor, 504.5 / 500 * 1020 / 1010.5 - 1, 1e-9); perto(assert, r.resultado, 14, 1e-9);
});
