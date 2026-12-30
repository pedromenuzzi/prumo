// Extratos da conta global: PDFs mínimos no mesmo formato, com ativos, datas e valores fictícios.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { lerPdf } from '../js/importar/pdf.js';
import { lerExtrato, proporGlobal } from '../js/importar/global.js';
import { conferir } from '../js/importar/conferir.js';
import { preparar } from '../js/fontes/proventos.js';
import { tickerDoIsin, linha, escrever } from '../ferramentas/proventos.mjs';

const esc = t => t.replace(/([\\()])/g, '\\$1');
const pdf = (...paginas) => Buffer.concat([Buffer.from('%PDF-1.3\n'), ...paginas.map(c => { const z = deflateSync(Buffer.from(c, 'latin1')); return Buffer.concat([Buffer.from(`1 0 obj\n<< /Length ${z.length} /Filter /FlateDecode >>\nstream\r\n`), z, Buffer.from('\nendstream\nendobj\n')]); })]);
/** Formato novo: cada célula em um bloco próprio, com Td absoluto. */
const dw = linhas => linhas.map((l, i) => l.map((t, j) => (t === '' ? '' : `BT /F4 7.9 Tf 475 TL ${20 + j * 60} ${500 - i * 12} Td (${esc(t)}) Tj T* ET`)).join('\n')).join('\n');
/** Formato antigo: página deitada, um BT só, textos em TJ. */
const apex = linhas => `BT\n${linhas.map((l, i) => l.map((t, j) => (t === '' ? '' : `0 8 -8 0 ${100 + i * 12} ${70 + j * 60} Tm\n[(${esc(t)})] TJ`)).join('\n')).join('\n')}\nET`;
const ler = async b => lerExtrato(await lerPdf(b));
const DW = 'Clearing and execution services provided by DriveWealth, LLC', AP = 'Apex Clearing Corporation';

const junho = pdf(apex([[AP], ['June 1, 2025 - June 30, 2025'], ['FUNDO MODELO ETF', 'FMOD', 'C', '0.5', '$100.00', '$50.00', '$48.00', '4%'],
  ['BOUGHT', '06/09/25', 'C', 'OUTRA EMPRESA INC', '1.5', '$20.00', '$30.00'], ['OUTRA EMPRESA INC', 'OUTR', 'C', '1.5', '22.00', '33.00', 'N/A', ''], ['JOURNAL', '06/06/25', 'C', 'Journal from X', '$30.00'],
  ['DIVIDEND', '06/20/25', 'C', 'FUNDO MODELO ETF', '$0.40', '$0.20'], ['', '', '', 'CASH DIV ON', 'WH', '0.06']]));
const julho = pdf('BT (sem relação) Tj ET', dw([['July 01, 2025 - July 31, 2025'], ['FUNDO MODELO ETF SHS', 'FMOD', '0.5', '0.00', '0.00', '102.00', '51.00', '51.00', 'M'], ['OUTRA EMPRESA INC COM', 'OUTR', '1', '20.00', '20.00', '23.00', '23.00', '3.00', 'M'],
  ['07/03/2025', '07/03/2025', 'USD', 'ACATS', 'FMOD - FUNDO MODELO ETF SHS - 724:ACAT', '0.5', '0.00', '0.00'], ['07/15/2025', '07/16/2025', 'USD', 'SELL', 'OUTR - OUTRA EMPRESA INC COM - TRD OUTR S 0.5 at 24.00', '-0.5', '24.00', '12.00'],
  ['07/16/2025', '07/16/2025', 'USD', 'CDEP', 'INSTANT_FUNDING', '10.00'], ['07/18/2025', '07/18/2025', 'USD', 'DIV', 'FMOD - FUNDO MODELO ETF SHS - DIV:FMOD(0.4/sh)', '0', '0.00', '0.20'], ['07/18/2025', '07/18/2025', 'USD', 'DIVNRA', 'FMOD - FUNDO MODELO ETF SHS - DIVNRA', '0', '0.00', '(0.06)'],
  ['07/31/2025', '08/01/2025', 'USD', 'BUY', 'NOVA - NOVA EMPRESA CORP COM - TRD NOVA B 2', '2', '10.00', '(20.00)'], ['07/18/2025', '07/18/2025', 'USD', 'BUY', 'DWBDS - DW Bank Sweep', '0.14', '1.00', '(0.14)'], [DW]]));

test('extratos: lê os dois formatos de PDF, com negócio, dividendo e posição', async () => {
  const a = await ler(junho), b = await ler(julho);
  assert.deepEqual([a.tipo, a.de, a.ate, b.tipo, b.de, b.ate], ['apex', '2025-06-01', '2025-06-30', 'dw', '2025-07-01', '2025-07-31']);
  assert.deepEqual([a.posicoes.map(p => p.ticker), b.posicoes.map(p => [p.ticker, p.q, p.preco])], [['FMOD', 'OUTR'], [['FMOD', 0.5, 102], ['OUTR', 1, 23]]]);
  assert.equal(await ler(pdf(dw([['Outro documento qualquer']]))), null);
  await assert.rejects(lerPdf(Buffer.from('%PDF-1.4 /Encrypt 5 0 R')), /protegido por senha/);
});
test('extratos: propostas com data do negócio, imposto retido e o que já estava na conta', async () => {
  const { propostas: ps, precos, periodo } = proporGlobal([await ler(julho), await ler(junho), await ler(junho)]), l = ps.filter(p => p.destino !== 'ignorar');
  assert.deepEqual(periodo, ['2025-06-01', '2025-07-31']);
  assert.deepEqual(l.map(p => [p.dados.tipo, p.dados.ticker, p.dados.data ?? p.dados.dataPagamento, p.dados.quantidade ?? p.dados.valorBruto, p.dados.preco ?? p.dados.imposto]), [
    ['compra', 'FMOD', '2025-05-30', 0.5, 96], // sábado, 31/05: vale o último dia útil; 48 ÷ 0,5
    ['compra', 'OUTR', '2025-06-06', 1.5, 20], // liquidou segunda, 09/06: negócio na sexta
    ['dividendo', 'FMOD', '2025-06-20', 0.2, 0.06], ['venda', 'OUTR', '2025-07-15', 0.5, 24], ['dividendo', 'FMOD', '2025-07-18', 0.2, 0.06], ['compra', 'NOVA', '2025-07-31', 2, 10]]);
  assert.match(l[0].avisos.join(), /não mostra quanto você pagou/); assert.ok(l.every(p => !p.erros.length && p.dados.moeda === 'USD' && p.dados.mercado === 'EUA'));
  assert.deepEqual(l[0].cadastro, { nome: 'Fundo Modelo ETF', classe: 'etf_ext' }); assert.deepEqual(precos['EUA:FMOD'], { '2025-06-30': [100, 'extrato', 0], '2025-07-31': [102, 'extrato', 0] });
  conferir(ps, { ativos: new Map(), operacoes: [], eventos: [], proventos: [], cambioEm: () => ({ valor: 5 }) });
  const saldos = ps.filter(p => p.saldoB3); assert.equal(saldos.length, 4); assert.ok(saldos.every(p => /Saldo do extrato confere/.test(p.motivo)), JSON.stringify(saldos.map(p => p.motivo)));
  assert.ok(l.every(p => p.incluir));
});
test('extratos: importar de novo não duplica; mês novo continua do que já havia', async () => {
  const { propostas } = proporGlobal([await ler(junho), await ler(julho)]), reg = d => propostas.filter(p => p.destino === d).map((p, i) => ({ ...p.dados, id: d + i, ativoId: `EUA:${p.dados.ticker}` })), ops = reg('operacao'), provs = reg('provento');
  const saldoEm = (t, d) => ops.filter(o => o.ticker === t && o.data <= d).reduce((s, o) => s + (o.tipo === 'compra' ? 1 : -1) * o.quantidade, 0), ativos = new Map(ops.map(o => [o.ativoId, { id: o.ativoId, ticker: o.ticker, moeda: 'USD' }]));
  const de = async (...a) => { const { propostas: ps } = proporGlobal(await Promise.all(a.map(ler)), saldoEm); conferir(ps, { ativos, operacoes: ops, eventos: [], proventos: provs, cambioEm: () => ({ valor: 5 }) }); return ps; };
  for (const ps of [await de(junho, julho), await de(julho)]) { assert.equal(ps.filter(p => p.incluir).length, 0); assert.ok(ps.filter(p => p.destino === 'operacao').every(p => p.duplicata)); }
  const agosto = pdf(dw([['August 01, 2025 - August 31, 2025'], ['NOVA EMPRESA CORP COM', 'NOVA', '3', '10.00', '30.00', '11.00', '33.00', '3.00', 'M'], ['08/12/2025', '08/13/2025', 'USD', 'BUY', 'NOVA - NOVA EMPRESA CORP COM - TRD', '1', '10.00', '(10.00)'], ['08/14/2025', '08/14/2025', 'USD', 'SPINOFF', 'FMOD - FUNDO MODELO ETF SHS - X', '1', '0.00', '0.00'], [DW]]));
  const ps = await de(agosto); assert.deepEqual(ps.filter(p => p.incluir).map(p => [p.dados.ticker, p.dados.quantidade]), [['NOVA', 1]]);
  assert.match(ps.find(p => p.situacao === 'erro').erros.join(), /“SPINOFF” não reconhecido/); assert.match(ps.find(p => p.saldoB3).motivo, /confere: 3/);
});
test('extratos: posição vinda de outra corretora, sem o extrato antigo, pede o preço', async () => {
  const { propostas } = proporGlobal([await ler(julho)]), l = propostas.filter(p => p.destino === 'operacao' && p.dados.data < '2025-07-01');
  assert.deepEqual(l.map(p => [p.dados.ticker, p.dados.quantidade, p.dados.preco, p.erros.length]), [['FMOD', 0.5, null, 1], ['OUTR', 1.5, null, 1]]);
});

test('proventos da B3: código pelo ISIN, janela de datas e formato do arquivo', () => {
  assert.deepEqual(['BRAAAAACNOR1', 'BRAAAAACNPR3', 'BRAAAAACNPA0', 'BRAAAACDAM10', 'BRAAAAUNT006', 'BRAAAAR01M10', 'BRAAAADBS001'].map(tickerDoIsin), ['AAAA3', 'AAAA4', 'AAAA5', 'AAAA11', 'AAAA11', null, null]);
  const x = { paymentDate: '15/03/2027', rate: '1.234,50000000000', lastDatePrior: '20/12/2026', label: 'JRS CAP PROPRIO ' };
  assert.deepEqual(linha(x, '2026-11-15'), ['j', '2026-12-20', '2027-03-15', 1234.5]);
  assert.equal(linha({ ...x, paymentDate: '01/10/2026' }, '2026-11-15'), null); // pago há muito tempo
  assert.deepEqual(linha({ ...x, paymentDate: '', label: 'DIVIDENDO' }, '2026-11-15'), ['d', '2026-12-20', null, 1234.5]);
  assert.equal(linha({ ...x, paymentDate: '31/12/9999', lastDatePrior: '01/01/2026' }, '2026-11-15'), null);
  const b = preparar(JSON.parse(escrever({ em: '2026-12-30', desde: '2026-11-15', empresas: new Set(['BBBB', 'AAAA']), proventos: { AAAA3: [['j', '2026-12-20', '2027-03-15', 0.5]], BBBB3: [] } })));
  assert.deepEqual([b.cobre('AAAA3'), b.cobre('BBBB4'), b.cobre('CCCC3'), b.cobre('Selic 2031')], [true, true, false, false]);
  assert.deepEqual(b.de('AAAA3'), [{ tipo: 'jcp', dataCom: '2026-12-20', dataPagamento: '2027-03-15', valor: 0.5, bruto: 0.5, prazoMaximo: false }]); assert.deepEqual(b.de('BBBB3'), []);
});
