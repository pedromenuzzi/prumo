import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { lerArquivo, lerCsv } from '../js/importar/planilha.js';
import { identificar, lerMoeda, nomeDaCorretora, propor, proporPluggy, normalizarTicker } from '../js/importar/reconhecer.js';
import { conferir } from '../js/importar/conferir.js';
import { lerNumero, lerData, moeda, preco } from '../js/formato.js';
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
    assert.deepEqual({ ...ps[1].dados }, { tipo: 'venda', ticker: 'AAAA3', mercado: 'B3', data: '2025-01-23', quantidade: 40, preco: 12, taxas: 0, conta: 'Inter' });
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
  assert.deepEqual((await lerArquivo(new Blob(['%PDF-1.7 ...']))).pdfs[0].paginas, []); // sem texto legível: a tela recusa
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

// ——— Casos vistos em extratos reais da B3, refeitos com ativos e valores fictícios ———
const CAB_MOV = ['Entrada/Saída', 'Data', 'Movimentação', 'Produto', 'Instituição', 'Quantidade', 'Preço unitário', 'Valor da Operação'];
const INST = 'INTER DISTRIBUIDORA DE TITULOS E VALORES MOBILIARIOS LTDA', OUTRA = 'XP INVESTIMENTOS CCTVM S/A';
const mov = linhas => { const l = [CAB_MOV, ...linhas]; return propor(l, identificar(l)); };
const carteira = (operacoes, extra = {}) => ({ ativos: new Map([...new Set(operacoes.map(o => o.ativoId))].map(i => [i, { id: i, ticker: i.slice(3), mercado: 'B3', moeda: 'BRL' }])), operacoes, eventos: [], proventos: [], cambioEm: () => null, ...extra });
const op = (tipo, t, data, quantidade, preco) => ({ id: `${t}-${tipo}-${data}-${quantidade}`, tipo, ativoId: `B3:${t}`, data, quantidade, preco, taxas: 0, criadoEm: '' });
const incluidas = ps => ps.filter(p => p.incluir);

test('troca de código: mesma empresa e mesma quantidade viram um evento', () => {
  const linhas = [
    ['Credito', '02/05/2024', 'Dividendo', 'ZETA4 - ZETA - CIA DE ENERGIA', INST, 19, 1, 19],
    ['Credito', '19/11/2024', 'Atualização', 'ZENA4 - ZETA - CIA DE ENERGIA', INST, 19, '-', '-'],
    ['Credito', '20/12/2024', 'Atualização', 'ZENA4 - ZETA - CIA DE ENERGIA', INST, 19, '-', '-']
  ], c = carteira([op('compra', 'ZETA4', '2024-01-10', 19, 20), op('venda', 'ZENA4', '2025-12-15', 19, 28)]);
  const ps = conferir(mov(linhas), c), troca = ps.find(p => p.dados.tipo === 'troca');
  assert.deepEqual([troca.ativoId, troca.dados.destinoId, troca.dados.data, troca.incluir], ['B3:ZETA4', 'B3:ZENA4', '2024-11-19', true]);
  assert.equal(ps.filter(p => p.dados.tipo === 'troca').length, 1);
  assert.match(ps[2].motivo, /confere: 19/);
  // Desmarcar vale: o evento continua visível e a linha seguinte não o recria.
  troca.manual = false; conferir(ps, c);
  assert.equal(incluidas(ps).filter(p => p.dados.tipo === 'troca').length, 0);
  assert.equal(ps[1].dados.tipo, 'troca');
  // Depois de gravado, reimportar não propõe de novo.
  const de_novo = conferir(mov(linhas), { ...c, eventos: [{ id: 'e', tipo: 'troca', ativoId: 'B3:ZETA4', destinoId: 'B3:ZENA4', data: '2024-11-19', de: 1, para: 1 }] });
  assert.equal(de_novo.filter(p => p.destino === 'evento').length, 0);
});

test('liquidação que já está na carteira sai da revisão; a que falta fica para conferir', () => {
  const c = carteira([op('compra', 'AAAA3', '2026-03-02', 60, 10), op('compra', 'AAAA3', '2026-03-02', 40, 10.1)]);
  const ps = conferir(mov([
    ['Credito', '04/03/2026', 'Transferência - Liquidação', 'AAAA3 - EMPRESA A', INST, 100, 10.04, 1004],
    ['Credito', '10/04/2026', 'Transferência - Liquidação', 'AAAA3 - EMPRESA A', INST, 30, 11, 330]
  ]), c);
  assert.equal(ps[0].situacao, 'ignorar'); assert.match(ps[0].motivo, /Já está na carteira: compra de 02\/03\/2026/);
  assert.equal(ps[1].situacao, 'atencao'); assert.equal(ps[1].incluir, false); assert.match(ps[1].checagens.join(), /Pode faltar uma operação/);
});

test('direito de subscrição entra sem custo só quando foi vendido', () => {
  const linhas = [['Credito', '06/08/2026', 'Direito de Subscrição', 'AAAA1 - EMPRESA A', INST, 8, '-', '-'], ['Credito', '01/11/2023', 'Direito de Subscrição', 'FFFF12 - FUNDO F', INST, 3, '-', '-']];
  const ps = conferir(mov(linhas), carteira([op('venda', 'AAAA1', '2026-08-07', 8, 0.29)]));
  assert.deepEqual([ps[0].destino, ps[0].dados.preco, ps[0].incluir, ps[1].situacao], ['operacao', 0, true, 'ignorar']);
  const c = carteira([op('venda', 'AAAA1', '2026-08-07', 8, 0.29), { ...ps[0].dados, id: 'd', ativoId: 'B3:AAAA1' }]);
  assert.match(conferir(mov(linhas), c)[0].duplicata, /idêntico/);
});

test('aluguel de ações: crédito é renda, custo e movimentos de cobertura ficam fora', () => {
  const ps = conferir(mov([
    ['Credito', '28/06/2023', 'Empréstimo', 'AAAA3 - EMPRESA A', OUTRA, 0, '-', 0.04],
    ['Debito', '17/05/2024', 'Empréstimo', 'AAAA3 - EMPRESA A', OUTRA, 0, '-', 0.24],
    ['Credito', '11/04/2024', 'Transferência - Liquidação', 'AAAA3 - EMPRESA A', OUTRA, 17, '-', '-']
  ]), carteira([op('compra', 'AAAA3', '2023-01-02', 20, 10)]));
  assert.deepEqual([ps[0].destino, ps[0].dados.tipo, ps[0].dados.valorBruto], ['provento', 'aluguel', 0.04]);
  assert.match(ps[1].motivo, /Custo de aluguel de ações \(R\$ 0,24\)/);
  assert.equal(ps[2].situacao, 'ignorar');
});

test('venda sem saldo com aluguel tomado na época vira venda a descoberto', () => {
  const c = carteira([op('venda', 'AAAA3', '2024-11-08', 17, 16.38), op('compra', 'AAAA3', '2025-04-10', 17, 16.06)]);
  const ps = conferir(mov([['Debito', '20/01/2025', 'Empréstimo', 'AAAA3 - EMPRESA A', OUTRA, 17, '-', '-']]), c);
  assert.deepEqual([ps[0].destino, ps[0].dados.tipo, ps[0].dados.data, ps[0].incluir], ['evento', 'descoberto', '2024-11-08', true]);
  ps[0].manual = false; conferir(ps, c);
  assert.deepEqual([ps[0].dados.tipo, ps[0].incluir], ['descoberto', false]);
  // Sem aluguel tomado, uma venda sem saldo continua sendo um erro a resolver.
  assert.equal(conferir(mov([['Credito', '20/01/2025', 'Dividendo', 'AAAA3 - EMPRESA A', OUTRA, 17, 1, 17]]), c).some(p => p.destino === 'evento'), false);
});

test('saldo da B3 diferente da carteira é apontado', () => {
  const ps = conferir(mov([['Credito', '10/09/2024', 'Atualização', 'AAAA3 - EMPRESA A', INST, 17, '-', '-']]), carteira([op('compra', 'AAAA3', '2024-01-02', 12, 10)]));
  assert.deepEqual([ps[0].saldoB3, ps[0].saldoCarteira], [17, 12]); assert.match(ps[0].motivo, /mostrava 17; na carteira havia 12/);
});

test('JCP: bruto pela alíquota quando o unitário vem arredondado; dividendo não ganha imposto falso', () => {
  const ps = mov([
    ['Credito', '01/12/2026', 'Juros Sobre Capital Próprio', 'AAAA3 - EMPRESA A', INST, 408, 0.017, 5.8],
    ['Credito', '27/12/2024', 'Juros Sobre Capital Próprio', 'AAAA3 - EMPRESA A', INST, 151, 0.176, 22.66],
    ['Credito', '01/12/2025', 'Dividendo', 'AAAA3 - EMPRESA A', INST, 408, 0.018, 7.18]
  ]);
  assert.deepEqual([ps[0].dados.valorBruto, ps[0].dados.imposto], [7.03, 1.23]);
  assert.deepEqual([ps[1].dados.valorBruto, ps[1].dados.imposto], [26.66, 4]);
  assert.deepEqual([ps[2].dados.valorBruto, ps[2].dados.imposto], [7.18, 0]);
});

test('CSV com aspas que não fecham diz a linha, em vez de engolir as seguintes', () => {
  const cab = 'Data;Ativo;Obs\n10/02/2025;AAAA3;"comprei\n11/03/2025;BBBB4;';
  assert.throws(() => lerCsv(`${cab}\n12/03/2025;CCCC3;\n`), /aspas abertas na linha 2 não fecham/);
  assert.throws(() => lerCsv(`${cab}"vendi"\n12/03/2025;CCCC3;\n`), /linha 2/); // outra aspa mais adiante fecharia a errada
  assert.deepEqual(lerCsv('a;"duas\nlinhas";b\n"c ""d""";e\n'), [['a', 'duas\nlinhas', 'b'], ['c "d"', 'e']]); // quebra de linha dentro de aspas é permitida
  assert.equal(lerCsv('a;"x "y" z";b\nc;d;e').length, 2); // aspas soltas na mesma linha continuam aceitas
});
test('moeda por extenso é reconhecida; o resto vira erro da linha', () => {
  const casos = { 'R$': 'BRL', 'r$ ': 'BRL', real: 'BRL', Reais: 'BRL', brl: 'BRL', 'BRL - Real': 'BRL', 'US$': 'USD', 'U$': 'USD', 'Dólar': 'USD', DOLAR: 'USD', 'dólares': 'USD', 'Dólar americano': 'USD', 'Dólar canadense': 'CAD', '€': 'EUR', Euro: 'EUR', 'Libra esterlina': 'GBP', '': undefined, '$': null, bitcoin: null, XYZ: null, 'USD/BRL': null };
  for (const [texto, codigo] of Object.entries(casos)) assert.equal(lerMoeda(texto), codigo, texto);
  const l = [['Data', 'Ativo', 'Operação', 'Quantidade', 'Preço', 'Moeda'], ['10/02/2025', 'AAAA3', 'Compra', '100', '36,50', 'R$'], ['10/02/2025', 'AAAA3', 'Compra', '10', '36,50', 'pontos']], [a, b] = propor(l, identificar(l));
  assert.deepEqual([a.dados.moeda, a.erros], ['BRL', []]); assert.equal(b.dados.moeda, undefined); assert.match(b.erros[0], /Moeda “pontos” não reconhecida/);
  const m = [['tipo', 'mercado', 'ativo', 'data', 'quantidade', 'preco', 'taxas', 'moeda', 'cambio', 'conta', 'situacao', 'observacao'], ['compra', 'EUA', 'USUS', '05/05/2025', '2', '200', '0', 'DOLAR', '5,41', 'Inter', '', '']];
  assert.equal(propor(m, identificar(m))[0].dados.moeda, 'USD');
});
test('formatar dinheiro em moeda desconhecida mostra o número, sem derrubar a tela', () => {
  assert.equal(moeda(1234.5, 'R$'), 'R$ 1.234,50'); assert.equal(preco(10, 'pontos'), 'pontos 10,00'); assert.equal(moeda(10, 'BRL').replace(/\s/, ' '), 'R$ 10,00'); assert.equal(moeda(10, undefined), moeda(10));
});
test('evento que já existe a poucos dias fica desmarcado e diz qual é', () => {
  const c = carteira([compra('B3:AAAA3', '2024-03-05', 100, 50)], { eventos: [{ id: 'e', tipo: 'desdobramento', ativoId: 'B3:AAAA3', data: '2024-04-16', de: 1, para: 2 }] });
  const linha = (data, tipo = 'Desdobro') => [['Credito', data, tipo, 'AAAA3 - EMPRESA A', 'INTER DISTRIBUIDORA DE TITULOS E VALORES MOBILIARIOS LTDA', 100, '-', '-']];
  const [p] = conferir(mov(linha('18/04/2024')), c);
  assert.equal(p.incluir, false); assert.match(p.duplicata, /desdobramento de 16\/04\/2024, de 1 para 2/); assert.deepEqual(p.checagens, []);
  p.manual = true; conferir([p], c); assert.equal(p.incluir, true); assert.match(p.checagens[0], /200 viraram 300/); // a pessoa disse que é outro
  assert.equal(conferir(mov(linha('22/04/2024')), c)[0].duplicata, null); // seis dias depois
  assert.equal(conferir(mov(linha('18/04/2024', 'Bonificação em Ativos')), c)[0].duplicata, null); // outro tipo
});
test('bonificação sem custo no extrato pede o valor atribuído', () => {
  const ps = conferir(mov([['Credito', '28/11/2025', 'Bonificação em Ativos', 'AAAA3 - EMPRESA A', INST, 4, '-', '-']]), carteira([op('compra', 'AAAA3', '2024-01-02', 10, 40)]));
  assert.equal(ps[0].dados.percentual, 40); assert.match(ps[0].avisos.join(), /custo atribuído/); assert.equal(ps[0].incluir, true);
});

test('nome da corretora fica curto e igual ao digitado', () => {
  const casos = { [INST]: 'Inter', [OUTRA]: 'XP Investimentos', 'ITAU UNIBANCO S.A.': 'Itau Unibanco', 'BTG PACTUAL CTVM S.A.': 'BTG Pactual', 'CLEAR CORRETORA - GRUPO XP': 'Clear', 'Inter': 'Inter', '': '' };
  for (const [de, para] of Object.entries(casos)) assert.equal(nomeDaCorretora(de), para);
});

test('proventos a receber entram como anunciados; sem data, pedem correção', () => {
  const l = [['Produto', 'Tipo', 'Tipo de Evento', 'Previsão de pagamento', 'Instituição', 'Quantidade', 'Preço unitário', 'Valor líquido'],
    ['AAAA3 - EMPRESA A', 'ON', 'Dividendo', '15/03/2027', INST, 100, 0.5, 50], ['AAAA3 - EMPRESA A', 'ON', 'Juros Sobre Capital Próprio', '-', INST, 100, 0.2, 16.5], ['Total', '', '', '', '', '', '', 66.5]];
  const ps = mov2(l); assert.equal(identificar(l).tipo, 'provisionados');
  assert.deepEqual([ps[0].dados.status, ps[0].dados.dataPagamento, ps[0].dados.valorBruto, ps[0].erros], ['anunciado', '2027-03-15', 50, []]);
  assert.match(ps[1].erros.join(), /ainda não informou a data/);
});
const mov2 = l => propor(l, identificar(l));

// ——— Data ex, subscrição exercida ———
const linhaDe = (data, movimento, produto, q, unit = '-', valor = '-', lado = 'Credito') => [lado, data, movimento, produto, INST, q, unit, valor];
const fechos = l => ({ fechamentos: id => (id === 'B3:AAAA3' ? l : []) });
test('desdobramento importado: o salto do preço dá a data ex, e a proporção sai da posição daquele dia', () => {
  const c = carteira([op('compra', 'AAAA3', '2024-03-05', 100, 58), op('compra', 'AAAA3', '2024-04-17', 50, 27.3)], fechos([['2024-04-12', 56.2], ['2024-04-15', 55.1], ['2024-04-16', 27.4], ['2024-04-17', 27.2], ['2024-04-18', 27.5]]));
  const ps = mov([linhaDe('18/04/2024', 'Desdobro', 'AAAA3 - EMPRESA A', 100)]), [p] = conferir(ps, c);
  assert.deepEqual([p.dados.data, p.dados.creditadoEm, p.dados.de, p.dados.para, p.dados.exConferida, p.incluir], ['2024-04-16', '2024-04-18', 100, 200, true, true]);
  assert.match(p.checagens.join(), /mudou de patamar em 16\/04\/2024/);
  const antes = structuredClone(p.dados); conferir(ps, c); assert.deepEqual(p.dados, antes); // conferir de novo não muda nada
  // Depois de gravado com a data ex, o mesmo extrato não entra outra vez.
  const [q] = conferir(mov([linhaDe('18/04/2024', 'Desdobro', 'AAAA3 - EMPRESA A', 100)]), { ...c, eventos: [{ ...p.dados, id: 'e', ativoId: 'B3:AAAA3' }] });
  assert.equal(q.incluir, false); assert.match(q.duplicata, /16\/04\/2024/);
});
test('desdobramento importado sem preços: avisa que a data é a do crédito e não conta a compra feita já com o preço novo', () => {
  const c = carteira([op('compra', 'AAAA3', '2024-03-05', 100, 58), op('compra', 'AAAA3', '2024-04-17', 50, 27.3)]), [p] = conferir(mov([linhaDe('18/04/2024', 'Desdobro', 'AAAA3 - EMPRESA A', 100)]), c);
  assert.deepEqual([p.dados.data, p.dados.de, p.dados.para, p.dados.exConferida], ['2024-04-17', 100, 200, undefined]);
  assert.match(p.checagens.join(), /data ex/);
  const [s] = conferir(mov([linhaDe('18/04/2024', 'Desdobro', 'AAAA3 - EMPRESA A', 100)]), carteira([op('compra', 'AAAA3', '2024-03-05', 100, 58)]));
  assert.deepEqual([s.dados.data, s.dados.de, s.dados.para], ['2024-04-18', 100, 200]); assert.match(s.checagens.join(), /dia do crédito/);
});
test('grupamento: a queda na quantidade também acha a data ex; oscilação comum não', () => {
  const c = l => carteira([op('compra', 'AAAA3', '2024-03-05', 100, 2)], fechos(l)), linha = () => mov([linhaDe('18/04/2024', 'Grupamento', 'AAAA3 - EMPRESA A', 10)]);
  assert.equal(conferir(linha(), c([['2024-04-15', 2], ['2024-04-16', 20.4], ['2024-04-18', 21]]))[0].dados.data, '2024-04-16');
  const [p] = conferir(linha(), c([['2024-04-15', 2], ['2024-04-16', 2.3], ['2024-04-18', 2.2]])); assert.deepEqual([p.dados.data, p.dados.exConferida], ['2024-04-18', undefined]);
});

test('o mesmo desdobramento em duas corretoras vira um evento só, com a soma das linhas', () => {
  const em = (inst, q, tipo = 'Desdobro') => ['Credito', '18/04/2024', tipo, 'AAAA3 - EMPRESA A', inst, q, '-', '-'], XP = 'XP INVESTIMENTOS CCTVM S/A';
  const c = carteira([op('compra', 'AAAA3', '2024-03-05', 100, 58), op('compra', 'AAAA3', '2024-03-06', 300, 58)]), ps = mov([em(INST, 100), em(XP, 300)]), [a, b] = conferir(ps, c);
  assert.deepEqual([a.dados.de, a.dados.para, a.incluir, b.situacao, b.incluir], [400, 800, true, 'ignorar', false]); assert.match(a.checagens.join(), /Soma o que entrou/); assert.match(b.resolvida, /já está somado/);
  const antes = structuredClone(a.dados); conferir(ps, c); assert.deepEqual(a.dados, antes); // conferir de novo não soma outra vez
  // Corrigida à mão, a primeira linha continua valendo pelas duas.
  delete a.dados.quantidadeRecebida; Object.assign(a.dados, { de: 1, para: 2 }); a.dataInformada = true; conferir(ps, c); assert.deepEqual([a.dados.de, a.dados.para, b.incluir], [1, 2, false]);
  const [g] = conferir(mov([em(INST, 10, 'Grupamento'), em(XP, 30, 'Grupamento')]), c); assert.deepEqual([g.dados.de, g.dados.para], [400, 40]);
  // Já gravado: nenhuma das duas volta.
  assert.deepEqual(conferir(mov([em(INST, 100), em(XP, 300)]), { ...c, eventos: [{ ...antes, id: 'e', ativoId: 'B3:AAAA3' }] }).map(p => p.incluir), [false, false]);
  // Duas linhas iguais na mesma corretora seguem como possível duplicidade.
  const [x, y] = conferir(mov([em(INST, 400), em(INST, 400)]), c); assert.deepEqual([x.dados.para, y.incluir], [800, false]); assert.match(y.duplicata, /idêntica/);
});

const subscricao = [
  linhaDe('05/08/2024', 'Direito de Subscrição', 'FFFF12 - FUNDO F', 4), linhaDe('20/08/2024', 'Direitos de Subscrição - Exercido', 'FFFF12 - FUNDO F', 4, '-', '-', 'Debito'),
  linhaDe('21/08/2024', 'Recibo de Subscrição', 'FFFF13 - FUNDO F', 4, 150, 600), linhaDe('10/09/2024', 'Atualização', 'FFFF13 - FUNDO F', 4)];
test('subscrição exercida vira uma compra no código final, desmarcada até a pessoa confirmar', () => {
  const c = carteira([op('compra', 'FFFF11', '2024-01-10', 40, 155)]), ps = conferir(mov(subscricao), c), compras = ps.filter(p => p.destino === 'operacao' && p.situacao !== 'ignorar');
  assert.equal(compras.length, 1); const [p] = compras;
  assert.deepEqual([p.dados.ticker, p.dados.tipo, p.dados.data, p.dados.quantidade, p.dados.preco, p.ativoId, p.situacao, p.incluir], ['FFFF11', 'compra', '2024-08-21', 4, 150, 'B3:FFFF11', 'atencao', false]);
  assert.match(p.checagens.concat(p.avisos).join(), /FFFF13.*FFFF11/); assert.match(ps[0].motivo, /exerceu/); assert.match(ps[1].motivo, /recibo/); assert.doesNotMatch(ps[3].motivo, /Pode faltar/);
  p.manual = true; conferir(ps, c); assert.equal(p.incluir, true);
  const de_novo = conferir(mov(subscricao), { ...c, operacoes: [...c.operacoes, { ...p.dados, id: 's', ativoId: 'B3:FFFF11' }] }).find(x => x.destino === 'operacao' && x.situacao !== 'ignorar'); assert.match(de_novo.duplicata, /idêntico/);
});
test('subscrição exercida: sem o recibo vale a linha do exercício, e sem preço no extrato a pessoa informa', () => {
  const ps = conferir(mov([linhaDe('05/08/2024', 'Direito de Subscrição', 'AAAA1 - EMPRESA A', 10), linhaDe('20/08/2024', 'Direitos de Subscrição - Exercido', 'AAAA1 - EMPRESA A', 10, '-', '-', 'Debito')]), carteira([op('compra', 'AAAA3', '2024-01-10', 100, 20)]));
  assert.deepEqual([ps[1].destino, ps[1].dados.ticker, ps[1].situacao, ps[1].incluir], ['operacao', 'AAAA3', 'erro', false]); assert.match(ps[1].erros.join(), /preço da subscrição/);
  const [n] = conferir(mov([linhaDe('20/08/2024', 'Direitos de Subscrição - Não Exercido', 'AAAA1 - EMPRESA A', 10, '-', '-', 'Debito')]), carteira([op('compra', 'AAAA3', '2024-01-10', 100, 20)])); assert.equal(n.situacao, 'ignorar');
});
