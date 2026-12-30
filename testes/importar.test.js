import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { lerArquivo, lerCsv } from '../js/importar/planilha.js';
import { identificar, propor, proporPluggy, normalizarTicker } from '../js/importar/reconhecer.js';
import { conferir } from '../js/importar/conferir.js';
import { lerNumero, lerData } from '../js/formato.js';
import { ATIVOS, compra, provento } from './apoio.js';

function zip(arquivos) {
  const partes = [], dir = []; let pos = 0;
  for (const [nome, texto] of Object.entries(arquivos)) {
    const n = Buffer.from(nome), dados = Buffer.from(texto), c = deflateRawSync(dados);
    const cab = Buffer.alloc(30); cab.writeUInt32LE(0x04034b50, 0); cab.writeUInt16LE(20, 4); cab.writeUInt16LE(8, 8); cab.writeUInt32LE(crc32(dados), 14); cab.writeUInt32LE(c.length, 18); cab.writeUInt32LE(dados.length, 22); cab.writeUInt16LE(n.length, 26);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(8, 10); d.writeUInt32LE(c.length, 20); d.writeUInt32LE(dados.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(pos, 42);
    partes.push(cab, n, c); dir.push(d, n); pos += 30 + n.length + c.length;
  }
  const tam = dir.reduce((s, b) => s + b.length, 0), fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(Object.keys(arquivos).length, 10); fim.writeUInt32LE(tam, 12); fim.writeUInt32LE(pos, 16);
  return new Blob([...partes, ...dir, fim]);
}
/** x = prefixo de namespace, para cobrir geradores que escrevem <x:row> em vez de <row>. */
function xlsx(linhas, { x = '', nomeAba = 'Negociação' } = {}) {
  const textos = [], esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const col = i => String.fromCharCode(65 + i);
  const corpo = linhas.map((l, r) => `<${x}row r="${r + 1}">${l.map((v, i) => {
    if (v === '') return `<${x}c r="${col(i)}${r + 1}"/>`;
    if (v?.serial) return `<${x}c r="${col(i)}${r + 1}" s="1"><${x}v>${v.serial}</${x}v></${x}c>`;
    if (typeof v === 'number') return `<${x}c r="${col(i)}${r + 1}"><${x}v>${v}</${x}v></${x}c>`;
    textos.push(v); return `<${x}c r="${col(i)}${r + 1}" t="s"><${x}v>${textos.length - 1}</${x}v></${x}c>`;
  }).join('')}</${x}row>`).join('');
  return zip({
    'xl/workbook.xml': `<${x}workbook xmlns:r="r"><${x}sheets><${x}sheet name="${nomeAba}" sheetId="1" r:id="rId7"/></${x}sheets></${x}workbook>`,
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Target="worksheets/sheet1.xml" Id="rId7"/></Relationships>',
    'xl/styles.xml': `<${x}styleSheet><${x}cellXfs count="2"><${x}xf numFmtId="0"/><${x}xf numFmtId="14"/></${x}cellXfs></${x}styleSheet>`,
    'xl/sharedStrings.xml': `<${x}sst>${textos.map(t => `<${x}si><${x}t xml:space="preserve">${esc(t)}</${x}t></${x}si>`).join('')}</${x}sst>`,
    'xl/worksheets/sheet1.xml': `<${x}worksheet><${x}sheetData>${corpo}</${x}sheetData></${x}worksheet>`
  });
}
const estadoVazio = { ativos: new Map(), operacoes: [], eventos: [], proventos: [], cambioEm: () => null };
const importar = async (blob, estado = estadoVazio, op) => {
  const { abas: [{ linhas }] } = await lerArquivo(blob), ident = identificar(linhas);
  return { ident, ps: conferir(propor(linhas, ident, op), estado) };
};
const NEG = ['Data do Negócio', 'Tipo de Movimentação', 'Mercado', 'Prazo/Vencimento', 'Instituição', 'Código de Negociação', 'Quantidade', 'Preço', 'Valor'];
const MOV = ['Entrada/Saída', 'Data', 'Movimentação', 'Produto', 'Instituição', 'Quantidade', 'Preço unitário', 'Valor da Operação'];

test('números em formato brasileiro, americano e com moeda', () => {
  const casos = [['1.234,56', 1234.56], ['R$ 1.234,56', 1234.56], ['1,234.56', 1234.56], ['10.50', 10.5], ['0,125', 0.125], ['0.125', 0.125], ['1.234', 1234], ['1.234.567', 1234567], ['-5,5', -5.5], ['(5,50)', -5.5], [' 12 ', 12], ['', null], ['-', null], ['abc', null], ['12a', null], ['1,2,3.4.5', null], [7.25, 7.25]];
  for (const [t, v] of casos) assert.equal(lerNumero(t), v, `lerNumero(${JSON.stringify(t)})`);
  assert.equal(lerNumero('1.234', '.'), 1.234);
});
test('datas válidas e inválidas', () => {
  const casos = [['05/03/2025', '2025-03-05'], ['5/3/25', '2025-03-05'], ['2025-03-05', '2025-03-05'], ['2025-03-05T03:00:00.000Z', '2025-03-05'], [45721, '2025-03-05'], ['31/02/2025', null], ['13/13/2025', null], ['ontem', null], ['', null]];
  for (const [t, v] of casos) assert.equal(lerData(t), v, `lerData(${t})`);
});
test('código fracionário vira o papel principal', () => {
  assert.equal(normalizarTicker('petr4f'), 'PETR4'); assert.equal(normalizarTicker('HGLG11'), 'HGLG11'); assert.equal(normalizarTicker('BOVA11F'), 'BOVA11');
});
test('CSV com aspas, separador e quebra de linha dentro do campo', () => {
  assert.deepEqual(lerCsv('a;b\r\n"x;1";"linha 1\nlinha ""2"""\r\n'), [['a', 'b'], ['x;1', 'linha 1\nlinha "2"']]);
  assert.deepEqual(lerCsv('a,b\n"1.234,50",x'), [['a', 'b'], ['1.234,50', 'x']]);
});
test('CSV em Windows-1252 mantém os acentos', async () => {
  const bytes = Buffer.from('Data;Ativo;Operação;Quantidade;Preço\n10/01/2025;AAAA3;Compra;100;10,50\n', 'latin1');
  const { ident, ps } = await importar(new Blob([bytes]));
  assert.equal(ident.tipo, 'generico'); assert.equal(ps[0].situacao, 'ok'); assert.equal(ps[0].dados.preco, 10.5);
});

for (const x of ['', 'x:']) {
  test(`XLSX de Negociação da B3 (prefixo "${x}")`, async () => {
    const { ident, ps } = await importar(xlsx([NEG,
      ['10/01/2025', 'Compra', 'Mercado à Vista', '-', 'INTER DTVM', 'AAAA3', 100, 10.5, 1050],
      [{ serial: 45680 }, 'Venda', 'Mercado Fracionário', '-', 'INTER DTVM', 'AAAA3F', 40, 12, 480],
      ['12/01/2025', 'Compra', 'Opção de Compra', '-', 'INTER DTVM', 'AAAAA100', 100, 1, 100]
    ], { x }));
    assert.equal(ident.tipo, 'negociacao');
    assert.deepEqual(ps.map(p => p.situacao), ['ok', 'ok', 'ignorar']);
    assert.deepEqual({ ...ps[1].dados }, { tipo: 'venda', ticker: 'AAAA3', mercado: 'B3', data: '2025-01-23', quantidade: 40, preco: 12, taxas: 0, conta: 'INTER DTVM' });
  });
}

test('Movimentação da B3: proventos, liquidação, desdobramento e fração', async () => {
  const estado = { ...estadoVazio, ativos: ATIVOS, operacoes: [compra('B3:AAAA3', '2025-01-02', 100, 40)] };
  const P = 'AAAA3 - EMPRESA A S.A.';
  const { ident, ps } = await importar(xlsx([MOV,
    ['Credito', '10/02/2025', 'Juros Sobre Capital Próprio', P, 'INTER', 100, 1, 85],
    ['Credito', '10/02/2025', 'Dividendo', P, 'INTER', 100, 0.5, 50],
    ['Credito', '01/03/2025', 'Desdobro', P, 'INTER', 300, '-', '-'],
    ['Credito', '05/03/2025', 'Transferência - Liquidação', P, 'INTER', 10, 11, 110],
    ['Credito', '06/03/2025', 'Bonificação em Ativos', P, 'INTER', 40, 8, 320],
    ['Debito', '07/03/2025', 'Fração em Ativos', P, 'INTER', 0.5, '-', '-'],
    ['Credito', '08/03/2025', 'Leilão de Fração', P, 'INTER', 0.5, 12, 6],
    ['Credito', '09/03/2025', 'Rendimento', 'Tesouro Selic 2029', 'INTER', 1, 5, 5],
    ['Credito', '09/03/2025', 'Direito de Subscrição', P, 'INTER', 5, '-', '-']
  ]), estado);
  assert.equal(ident.tipo, 'movimentacao');
  assert.deepEqual([ps[0].dados.valorBruto, ps[0].dados.imposto], [100, 15]);
  assert.deepEqual([ps[1].dados.valorBruto, ps[1].dados.imposto], [50, 0]);
  assert.deepEqual([ps[2].destino, ps[2].dados.de, ps[2].dados.para, ps[2].incluir], ['evento', 100, 400, true]);
  assert.deepEqual([ps[3].situacao, ps[3].incluir], ['atencao', false]);
  assert.equal(ps[4].dados.percentual, 10); assert.equal(ps[4].dados.custoUnitario, 8);
  assert.equal(ps[5].situacao, 'ignorar');
  assert.deepEqual([ps[6].destino, ps[6].dados.tipo, ps[6].dados.quantidade, ps[6].dados.preco], ['operacao', 'venda', 0.5, 12]);
  assert.equal(ps[7].situacao, 'ignorar'); assert.equal(ps[8].situacao, 'ignorar');
});

test('duplicidades: idêntica, repetida no arquivo e parecida ficam desmarcadas', async () => {
  const csv = 'Data;Ativo;Tipo;Quantidade;Preço\n10/01/2025;AAAA3;Compra;100;10\n11/01/2025;BBBB4;C;5;20\n11/01/2025;BBBB4;C;5;20\n13/01/2025;AAAA3;Compra;50;10,01\n20/02/2025;AAAA3;Compra;1;10';
  const estado = { ...estadoVazio, ativos: ATIVOS, operacoes: [compra('B3:AAAA3', '2025-01-10', 100, 10), compra('B3:AAAA3', '2025-01-11', 50, 10)] };
  const { ps } = await importar(new Blob([csv]), estado);
  assert.deepEqual(ps.map(p => p.incluir), [false, true, false, false, true]);
  assert.match(ps[0].duplicata, /idêntico/); assert.match(ps[2].duplicata, /deste arquivo/); assert.match(ps[3].duplicata, /Parecida/);
});
test('importar o mesmo arquivo duas vezes não acrescenta nada', async () => {
  const csv = 'Data;Ativo;Tipo;Quantidade;Preço\n10/01/2025;AAAA3;Compra;100;10\n10/01/2025;AAAA3;Compra;100;10\n';
  const um = await importar(new Blob([csv]), { ...estadoVazio, ativos: ATIVOS });
  um.ps[1].manual = true;
  const gravadas = um.ps.map((p, i) => ({ ...p.dados, id: `g${i}`, ativoId: p.ativoId }));
  const dois = await importar(new Blob([csv]), { ...estadoVazio, ativos: ATIVOS, operacoes: gravadas });
  assert.deepEqual(dois.ps.map(p => p.incluir), [false, false]);
});
test('erros são apontados por linha e nunca entram', async () => {
  const csv = 'Data;Ativo;Tipo;Quantidade;Preço\n31/02/2025;AAAA3;Compra;100;10\n10/01/2025;;Compra;100;10\n10/01/2025;AAAA3;Troca;abc;-3\n10/01/2025;XPTO;Compra;1;1';
  const { ps } = await importar(new Blob([csv]));
  assert.deepEqual(ps.map(p => p.situacao), ['erro', 'erro', 'erro', 'erro']);
  assert.ok(ps.every(p => !p.incluir)); assert.equal(ps[2].erros.length, 3); assert.match(ps[3].falhas[0], /não parece um código da B3/);
});
test('venda sem saldo é sinalizada na simulação', async () => {
  const { ps } = await importar(new Blob(['Data;Ativo;Tipo;Quantidade;Preço\n10/01/2025;AAAA3;Compra;10;10\n11/01/2025;AAAA3;Venda;20;10']));
  assert.equal(ps[1].situacao, 'atencao'); assert.match(ps[1].checagens[0], /havia só 10/);
});
test('arquivos não aceitos explicam o que fazer', async () => {
  await assert.rejects(lerArquivo(new Blob(['%PDF-1.7 ...'])), /PDF não é aceito/);
  await assert.rejects(lerArquivo(new Blob([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0])])), /\.xls antigo/);
  await assert.rejects(lerArquivo(new Blob([])), /vazio/);
});
test('arquivo da Pluggy: compra, provento e identificador do banco', () => {
  const t = (tipo, x) => ({ id: `t-${tipo}`, tipo, codigo: null, isin: 'BRAAAAACNOR1', nome: 'EMPRESA A', instituicao: 'Inter', data: '2025-01-10T03:00:00.000Z', quantidade: 10, valorUnitario: 5, valor: 50, ...x });
  const ps = proporPluggy({ transacoes: [t('BUY', { taxas: 0.31 }), t('INTEREST', { descricao: 'JUROS S/ CAPITAL', valor: 10, valorLiquido: 8.5 }), t('TAX')] }, i => (i === 'BRAAAAACNOR1' ? 'AAAA3' : null));
  conferir(ps, { ...estadoVazio, operacoes: [{ ...compra('B3:AAAA3', '2020-01-01', 1, 1), externoId: 't-BUY' }] });
  assert.match(ps[0].duplicata, /identificador do banco/);
  assert.deepEqual([ps[1].dados.tipo, ps[1].dados.valorBruto, ps[1].dados.imposto, ps[1].incluir], ['jcp', 10, 1.5, true]);
  assert.equal(ps[2].situacao, 'ignorar');
});
test('provento recebido substitui o anunciado; anunciado não duplica o recebido', () => {
  const A = 'B3:AAAA3', p = (n, status, valorBruto, dataPagamento) => ({ n, destino: 'provento', erros: [], avisos: [], dados: { ticker: 'AAAA3', mercado: 'B3', tipo: 'dividendo', status, valorBruto, imposto: 0, dataPagamento } });
  const base = { ...estadoVazio, ativos: ATIVOS, operacoes: [compra(A, '2025-01-01', 100, 10)] };
  const [r] = conferir([p(1, 'recebido', 50, '2025-02-10')], { ...base, proventos: [provento('dividendo', A, '2025-02-10', 50.01, { id: 'anun', status: 'anunciado' })] });
  assert.deepEqual([r.incluir, r.substitui, r.duplicata], [true, 'anun', null]);
  const [a] = conferir([p(1, 'anunciado', 50, '2025-02-10')], { ...base, proventos: [provento('dividendo', A, '2025-02-10', 50)] });
  assert.equal(a.incluir, false); assert.match(a.duplicata, /idêntico/);
});
