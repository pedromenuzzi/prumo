import test from 'node:test';
import assert from 'node:assert/strict';
import { coletar, entrar, problemaDaConexao, resumo, rodar, plist, horario } from '../ferramentas/pluggy.mjs';
import { proporPluggy, tituloDoBanco, contaDoBanco } from '../js/importar/reconhecer.js';
import { conferir } from '../js/importar/conferir.js';
import { cobertura, novidades, compararPosicoes, contaProvavel } from '../js/importar/banco.js';
import { receberDoBanco, enviarDoBanco } from '../js/sincronia.js';
import { ATIVOS, compra, provento, perto } from './apoio.js';

const item = { status: 'UPDATED', executionStatus: 'SUCCESS', lastUpdatedAt: '2026-05-04T11:00:00.000Z', connector: { name: 'Inter' } };
const respostas = {
  '/items/i1': item,
  '/investments?itemId=i1&pageSize=500&page=1': { totalPages: 2, results: [{ id: 'a', type: 'EQUITY', subtype: 'STOCK', code: 'AAAA3', isin: 'BRX', name: 'EMPRESA A', quantity: 6, value: 6, balance: 36, status: 'ACTIVE' }, { id: 'o', type: 'EQUITY', subtype: 'OPTION', code: 'AAAAE10' }] },
  '/investments?itemId=i1&pageSize=500&page=2': { totalPages: 2, results: [{ id: 'b', type: 'FIXED_INCOME', subtype: 'CDB', name: 'CDB' }, { id: 'c', type: 'EQUITY', subtype: 'REAL_ESTATE_FUND', code: 'FFFF11', quantity: 0 }, { id: 'd', type: 'FIXED_INCOME', subtype: 'TREASURY', name: 'Tesouro Selic', dueDate: '2029-03-01T03:00:00.000Z', rateType: 'SELIC', quantity: 0.5, value: 1000 }] },
  '/investments/a/transactions?pageSize=500&page=1': { totalPages: 1, results: [{ id: 't1', type: 'BUY', date: '2025-01-10T03:00:00.000Z', tradeDate: '2025-01-14T03:00:00.000Z', quantity: 10, value: 5, amount: 50, expenses: { brokerageFee: 0.3, serviceTax: 0.01, incomeTax: 9, iofProvision: 9, other: null } }, { id: 't2', type: 'SELL', tradeDate: '2025-02-10', date: '2025-02-12', quantity: -4, value: 6, amount: -24, expenses: null }] },
  '/investments/c/transactions?pageSize=500&page=1': { results: [] },
  '/investments/d/transactions?pageSize=500&page=1': { results: [{ id: 't3', type: 'BUY', date: '2025-02-07', quantity: 0.5, value: 1000, amount: 500 }] }
};
test('ferramenta do Mac: páginas, datas, taxas e o que fica de fora', async () => {
  const pedidos = [], r = await coletar(async c => { pedidos.push(c); if (!respostas[c]) throw new Error(`pedido inesperado: ${c}`); return respostas[c]; }, ['i1']);
  assert.deepEqual(r.fora, { OPTION: 1, CDB: 1 }); assert.deepEqual(r.semDetalhe, ['FFFF11']); assert.ok(pedidos.every(p => /^\/(items|investments)/.test(p)));
  assert.deepEqual(r.arquivo.posicoes.map(p => [p.codigo ?? p.nome, p.quantidade]), [['AAAA3', 6], ['Tesouro Selic', 0.5]]);
  const [c, v, t] = proporPluggy(r.arquivo, () => null);
  assert.deepEqual([c.dados.tipo, c.dados.data, c.dados.quantidade, c.dados.preco, c.dados.conta, c.erros], ['compra', '2025-01-10', 10, 5, 'Inter', []]); perto(assert, c.dados.taxas, 0.31);
  assert.deepEqual([v.dados.tipo, v.dados.data, v.dados.quantidade], ['venda', '2025-02-10', 4]); assert.deepEqual([t.dados.mercado, t.dados.ticker], ['TD', 'Selic 2029']);
  assert.match(resumo(r), /2 posições: 1 ações, 1 Tesouro\n3 movimentos, de 10\/01\/2025 a 10\/02\/2025/); assert.doesNotMatch(resumo(r), /36|500/);
});
test('autorização vencida vira erro, nunca carteira vazia', async () => {
  const ruim = { ...item, status: 'LOGIN_ERROR', executionStatus: 'USER_AUTHORIZATION_REVOKED' };
  await assert.rejects(coletar(async () => ruim, ['i1']), /Inter: a autorização acabou/); assert.equal(problemaDaConexao(item), null); assert.equal(problemaDaConexao({ ...item, status: 'OUTDATED' }), null);
});
test('chaves recusadas, vencidas e limite de consultas', async () => {
  const r = (status, j = {}, h = {}) => ({ ok: status < 300, status, json: async () => j, headers: new Headers(h) }), chave = { id: 'x', segredo: 'SEGREDO' };
  await assert.rejects(entrar(chave, async () => r(401)), e => /recusou as chaves/.test(e.message) && !e.message.includes('SEGREDO'));
  await assert.rejects(entrar(chave, async () => r(401, { codeDescription: 'CLIENT_SECRET_EXPIRED' })), /venceu/);
  const fila = [r(200, { apiKey: 'k' }), r(429, {}, { 'retry-after': '7' }), r(200, { ok: 1 })], esperas = [];
  assert.deepEqual(await (await entrar(chave, async () => fila.shift(), async s => esperas.push(s)))('/investments?itemId=i'), { ok: 1 }); assert.deepEqual(esperas, [7]);
});
test('tarefa diária tenta de novo sem internet e avisa o Prumo quando falha', async () => {
  const cfg = { repo: 'u/d' }, enviados = [], enviar = async (_, p) => { enviados.push(p); }, bom = { arquivo: { posicoes: [], transacoes: [] } }; let vez = 0;
  await rodar({ cfg, enviar, esperar: async () => {}, buscar: async () => { if (++vez < 3) throw Object.assign(new Error('sem rede'), { rede: true }); return bom; } }); assert.equal(vez, 3); assert.equal(enviados.length, 1);
  await assert.rejects(rodar({ cfg, enviar, esperar: async () => {}, buscar: async () => { throw new Error('A chave venceu'); } }), /venceu/); assert.equal(enviados[1].erro, 'A chave venceu');
  await assert.rejects(rodar({ cfg, enviar, esperar: async () => {}, buscar: async () => { throw Object.assign(new Error('sem rede'), { rede: true }); } })); assert.equal(enviados.length, 2);
  assert.match(plist('/bin/node', '/a & b/x.mjs', '/l'), /\/a &amp; b\/x\.mjs/);
});
test('nomes de títulos e de corretora como os bancos escrevem', () => {
  const t = (nome, vencimento, indexador) => tituloDoBanco({ nome, vencimento, indexador })?.ticker ?? null;
  assert.equal(t('TESOURO SELIC 2031'), 'Selic 2031'); assert.equal(t('Tesouro Selic 01/03/2031', '2031-03-01'), 'Selic 2031'); assert.equal(t('LFT', '2029-03-01', 'SELIC'), 'Selic 2029'); assert.equal(t('NTN-B PRINCIPAL', '2035-05-15'), 'IPCA+ 2035'); assert.equal(t('NTN-B', '2040-08-15'), 'IPCA+ Juros 2040'); assert.equal(t('LTN', '2029-01-01'), 'Prefixado 2029');
  assert.equal(t('Tesouro Renda+ Aposentadoria Extra 2040', '2059-12-15'), 'Renda+ 2040'); assert.equal(t('TÍTULO PÚBLICO', '2035-05-15', 'IPCA'), null); // com ou sem juros? Não adivinha.
  assert.deepEqual(['Banco Inter', 'BANCO INTER S.A.', 'Banco do Brasil', null].map(contaDoBanco), ['Inter', 'Inter', 'Banco do Brasil', 'Open Finance']);
});

const T = (id, tipo, data, quantidade, valorUnitario, x = {}) => ({ id, tipo, classe: 'EQUITY', codigo: 'AAAA3', nome: 'EMPRESA A', instituicao: 'Inter', data, quantidade, valorUnitario, valor: quantidade * valorUnitario, ...x });
const ctx = (operacoes, x = {}) => ({ ativos: ATIVOS, operacoes, eventos: [], proventos: [], cambioEm: () => null, ...x }), A = 'B3:AAAA3', inter = { conta: 'Inter' };
test('o que já está na carteira não volta, mesmo partido em vários negócios', () => {
  const { novas } = novidades({ transacoes: [T('1', 'BUY', '2026-05-04', 60, 10), T('2', 'BUY', '2026-05-04', 40, 10.02), T('3', 'BUY', '2026-05-20', 10, 11)] }, ctx([compra(A, '2026-05-04', 100, 10.01, inter)]), () => null);
  assert.deepEqual(novas.map(p => p.dados.externoId), ['3']); assert.equal(novas[0].situacao, 'ok');
});
test('duas compras iguais na mesma semana são duas compras', () => {
  const b = { transacoes: [T('1', 'BUY', '2026-05-04', 10, 10), T('2', 'BUY', '2026-05-06', 10, 10.05)] };
  assert.deepEqual(novidades(b, ctx([compra(A, '2026-05-04', 10, 10, inter)]), () => null).novas.map(p => p.dados.externoId), ['2']);
  assert.deepEqual(novidades(b, ctx([compra(A, '2026-05-06', 10, 10.05, inter)]), () => null).novas.map(p => p.dados.externoId), ['1']);
  assert.equal(novidades(b, ctx([compra(A, '2026-05-04', 10, 10, inter), compra(A, '2026-05-06', 10, 10.05, inter)]), () => null).novas.length, 0);
  // Já gravada a partir do banco: reconhece pelo identificador e não gasta outra compra.
  assert.deepEqual(novidades(b, ctx([compra(A, '2026-05-04', 10, 10, { ...inter, externoId: '1' })]), () => null).novas.map(p => p.dados.externoId), ['2']);
});
test('compra parcial do mesmo dia é oferecida com aviso', () => {
  const { novas } = novidades({ transacoes: [T('1', 'BUY', '2026-05-04', 100, 10), T('2', 'BUY', '2026-05-04', 50, 10.1)] }, ctx([compra(A, '2026-05-04', 100, 10, inter)]), () => null);
  assert.deepEqual(novas.map(p => p.dados.externoId), ['2']); assert.match(novas[0].checagens.join(), /já tem compra de 100/);
});
test('Tesouro: o banco traz o dia do pedido e a B3, o dia seguinte', () => {
  const a = { id: 'TD:Selic 2029', ticker: 'Selic 2029', mercado: 'TD', moeda: 'BRL' }, b = { transacoes: [T('1', 'BUY', '2026-05-08', 0.5, 1000, { classe: 'FIXED_INCOME', codigo: null, nome: 'Tesouro Selic 2029' })] };
  assert.equal(novidades(b, ctx([compra(a.id, '2026-05-11', 0.5, 1000.01, inter)], { ativos: new Map([[a.id, a]]) }), () => null).novas.length, 0);
});
test('proventos: repetido some, confirmação de anunciado entra, imposto é separado', () => {
  const j = (id, data, valor, x) => T(id, 'INTEREST', data, 100, valor / 100, { valor, valorLiquido: null, descricao: 'JUROS S/ CAPITAL', ...x });
  const { novas } = novidades({ transacoes: [j('1', '2026-05-04', 10, { impostoDeRenda: 1.75 }), j('2', '2026-08-04', 20, { valorLiquido: 16.5 }), j('3', '2026-11-04', 30, { impostoDeRenda: 5.25 })] }, ctx([compra(A, '2026-01-04', 100, 10, inter)], { proventos: [provento('jcp', A, '2026-05-04', 10, { imposto: 1.75 }), provento('jcp', A, '2026-08-04', 20, { id: 'anun', imposto: 3.5, status: 'anunciado' })] }), () => null);
  assert.deepEqual(novas.map(p => [p.dados.externoId, p.dados.valorBruto, p.dados.imposto, p.substitui]), [['2', 20, 3.5, 'anun'], ['3', 30, 5.25, null]]);
});
test('datas que o extrato da B3 já cobre e lançamentos dispensados ficam separados', () => {
  const op = compra(A, '2026-04-01', 5, 10, { ...inter, origem: { formato: 'B3 · Negociação', em: '2026-05-10T13:00:00.000Z' } }), cobertoAte = cobertura([op]);
  assert.deepEqual([cobertoAte('Inter'), cobertoAte('Outra')], ['2026-05-09', null]);
  const b = { transacoes: [T('1', 'BUY', '2026-05-09', 7, 10), T('2', 'BUY', '2026-05-10', 8, 10), T('3', 'BUY', '2026-05-12', 9, 10)] }, r = novidades(b, ctx([op], { cobertoAte }), () => null, ['3']);
  assert.deepEqual([r.novas, r.fora].map(l => l.map(p => p.dados.externoId)), [['2'], ['1', '3']]); assert.equal(r.fora[0].incluir, false);
  const semPreco = novidades({ transacoes: [T('9', 'BUY', '2026-05-01', 7, 0)] }, ctx([op], { cobertoAte }), () => null); assert.deepEqual([semPreco.novas.length, semPreco.fora.length], [0, 1]);
});
test('extrato da B3 importado depois reconhece o que veio do banco', () => {
  const [p] = conferir([{ n: 1, destino: 'operacao', erros: [], avisos: [], dados: { tipo: 'compra', ticker: 'AAAA3', mercado: 'B3', data: '2026-05-04', quantidade: 100, preco: 10.01, taxas: 0 } }], ctx([compra(A, '2026-05-04', 60, 10, { externoId: '1' }), compra(A, '2026-05-04', 40, 10.02, { externoId: '2' })]));
  assert.match(p.duplicata, /banco já trouxe/); assert.equal(p.incluir, false);
});
test('preço que não fecha com o total é corrigido e avisado', () => {
  const [p] = proporPluggy({ transacoes: [T('1', 'BUY', '2026-05-04', 1000, 5000, { valor: 5000 })] }, () => null); assert.equal(p.dados.preco, 5); assert.match(p.avisos.join(), /não fecha/);
});
test('compara quantidades com a corretora ou com o total', () => {
  const pos = (codigo, quantidade) => ({ tipo: 'EQUITY', codigo, nome: codigo, quantidade, instituicao: 'Banco Inter' });
  const r = compararPosicoes({ posicoes: [pos('AAAA3', 10), pos('BBBB4', 5), pos('FFFF11', 3), pos(null, 1)] }, new Map([[A, { q: 10 }], ['B3:BBBB4', { q: 8 }], ['B3:FFFF11', { q: 2 }]]), (id, conta) => (id === 'B3:BBBB4' && conta === 'Inter' ? 5 : 0), () => null);
  assert.deepEqual([r.iguais, r.total, r.diferentes.map(d => d.ticker), r.semCodigo.length], [2, 3, ['FFFF11'], 1]);
});
test('entrega cifrada: o app só baixa quando muda', async () => {
  let arq = null, n = 0; const r = (status, j) => ({ ok: status < 300, status, json: async () => j });
  const cfg = { repo: 'u/dados', token: 't', senha: 'frase longa e única', buscar: async (url, o = {}) => { if (url.endsWith('/u/dados')) return r(200, { private: true }); assert.match(url, /banco\.prumo\.json$/); if (o.method !== 'PUT') return arq ? r(200, arq) : r(404); const b = JSON.parse(o.body); if ((arq?.sha ?? undefined) !== b.sha) return r(409); arq = { sha: `s${++n}`, content: b.content }; return r(200, {}); } };
  assert.equal(await receberDoBanco(cfg), null); await enviarDoBanco(cfg, { transacoes: [{ codigo: 'AAAA3' }] }); await enviarDoBanco(cfg, { transacoes: [{ codigo: 'BBBB4' }] });
  assert.ok(!Buffer.from(arq.content, 'base64').toString().includes('BBBB4')); const b = await receberDoBanco(cfg, 's1'); assert.deepEqual(b, { sha: 's2', pacote: { transacoes: [{ codigo: 'BBBB4' }] } }); assert.equal(await receberDoBanco(cfg, 's2'), null);
});

// ——— Formato visto em uma conta real do Inter, refeito com ativos e valores fictícios ———
const real = (id, tipo, data, x) => ({ id, tipo, classe: 'EQUITY', subtipo: 'STOCK', codigo: 'AAAA3', isin: 'BRX', nome: 'AAAA3', instituicao: null, data, quantidade: null, valorUnitario: null, valor: null, valorLiquido: null, impostoDeRenda: null, taxas: 0, descricao: '', ...x });
test('Inter: rendimento marcado como venda sem quantidade é provento', () => {
  const [r, i, v] = proporPluggy({ transacoes: [real('1', 'SELL', '2026-05-20', { valor: 1.5, valorLiquido: 1.5, descricao: 'Rendimento' }), real('2', 'INTEREST', '2026-05-20', { valor: 20, valorLiquido: 20 }), real('3', 'SELL', '2026-05-21', { quantidade: 5, valorUnitario: 10, valor: 50 })] }, () => null, 'Inter');
  assert.deepEqual([r.destino, r.dados.tipo, r.dados.valorBruto, r.dados.imposto, r.dados.conta, r.erros], ['provento', 'rendimento', 1.5, 0, 'Inter', []]);
  assert.deepEqual([i.dados.tipo, i.dados.valorBruto], ['outro', 20]); assert.match(i.avisos.join(), /dividendo ou JCP/); assert.deepEqual([v.destino, v.dados.tipo], ['operacao', 'venda']);
  assert.match(proporPluggy({ transacoes: [real('4', 'SELL', '2026-05-21', { valor: 50 })] }, () => null)[0].erros.join(), /quantidade ou preço/); // sem descrição, não adivinha
});
test('Inter: o nome da corretora sai dos negócios iguais aos da carteira', () => {
  const pac = { posicoes: [{ tipo: 'EQUITY', codigo: 'AAAA3', quantidade: 10 }], transacoes: [real('1', 'BUY', '2026-05-04', { quantidade: 10, valorUnitario: 10, valor: 100 }), real('2', 'BUY', '2026-05-12', { quantidade: 3, valorUnitario: 10, valor: 30 })] };
  const ops = [compra(A, '2026-05-04', 10, 10, inter), compra(A, '2024-01-04', 90, 10, { conta: 'Outra' }), compra(A, '2024-02-04', 90, 10, { conta: 'Outra' })];
  assert.equal(contaProvavel(pac, ops, () => null), 'Inter'); assert.equal(contaProvavel(pac, [], () => null), null);
  const { novas } = novidades(pac, ctx(ops), () => null); assert.deepEqual(novas.map(p => [p.dados.externoId, p.dados.conta]), [['2', 'Inter']]);
  assert.equal(compararPosicoes(pac, new Map([[A, { q: 190 }]]), (_, c) => (c === 'Inter' ? 10 : 0), () => null, 'Inter').iguais, 1);
});
test('Inter: o anúncio completa o tipo e o imposto do que o banco trouxe líquido', () => {
  const { novas: [p] } = novidades({ transacoes: [real('1', 'INTEREST', '2026-08-04', { valor: 16.5, valorLiquido: 16.5 })] }, ctx([compra(A, '2026-01-04', 100, 10, inter)], { proventos: [provento('jcp', A, '2026-08-04', 20, { id: 'anun', imposto: 3.5, status: 'anunciado' })] }), () => null);
  assert.deepEqual([p.substitui, p.dados.tipo, p.dados.valorBruto, p.dados.imposto, p.incluir], ['anun', 'jcp', 20, 3.5, true]);
});
test('busca diária logo depois da atualização da Pluggy; autorização sem prazo não vira data', () => {
  const d = new Date(2026, 4, 5, 23, 45); assert.deepEqual(horario([{ proximaEm: d.toISOString() }]), [0, 15]); assert.deepEqual(horario([{ proximaEm: null }]), [13, 10]);
  assert.match(plist('/n', '/s', '/l', [12, 30]), /<integer>12<\/integer><key>Minute<\/key><integer>30</);
  assert.doesNotMatch(resumo({ arquivo: { conexoes: [{ nome: 'MeuPluggy', atualizadoEm: '2026-05-04', autorizadoAte: '9999-12-31T00:00:00Z' }], posicoes: [], transacoes: [] }, semDetalhe: [], fora: {} }), /9999|autorização/);
});
test('Inter: a previsão que ficou só na tela também completa tipo e imposto, sem substituir nada', () => {
  const previstos = [{ id: null, ativoId: A, tipo: 'jcp', status: 'anunciado', dataPagamento: '2026-08-04', valorBruto: 20, imposto: 3.5 }], pac = { transacoes: [real('1', 'INTEREST', '2026-08-04', { valor: 16.5, valorLiquido: 16.5 }), real('2', 'INTEREST', '2026-09-04', { valor: 16.5, valorLiquido: 16.5 })] };
  const { novas } = novidades(pac, { ...ctx([compra(A, '2026-01-04', 100, 10, inter)]), previstos }, () => null);
  assert.deepEqual(novas.map(p => [p.dados.tipo, p.dados.valorBruto, p.dados.imposto, Boolean(p.substitui), p.incluir]), [['jcp', 20, 3.5, false, true], ['outro', 16.5, 0, false, true]]);
});
