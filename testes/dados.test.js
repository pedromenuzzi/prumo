import test from 'node:test';
import assert from 'node:assert/strict';
import { cifrar, decifrar } from '../js/cripto.js';
import { explicar } from '../js/cofre.js';
import { mesclar, validarRetrato } from '../js/estado.js';
import { sincronizar, impressao, SincroniaInterrompida } from '../js/sincronia.js';
import { repetidosAoJuntar } from '../js/importar/conferir.js';
import { lerCotahist } from '../js/fontes/cotahist.js';
import { doCatalogo } from '../js/fontes/brapi.js';
import { pregao } from '../js/datas.js';
import { aliquotaJcp, jaRegistrado, aReceber } from '../js/atualizar.js';

const vazio = () => Object.fromEntries(['ativo', 'operacao', 'evento', 'provento', 'caixa', 'preferencia'].map(t => [t, []]));
const pacote = (operacoes = [], excluidos = {}, series = {}) => ({ formato: 'prumo-backup', versao: 1, registros: { ...vazio(), operacao: operacoes }, excluidos, series });
const local = p => ({ registros: Object.fromEntries(Object.entries(p.registros).map(([t, l]) => [t, new Map(l.map(r => [r.id, r]))])), excluidos: new Map(Object.entries(p.excluidos)) });

test('cifra vai e volta; senha errada é recusada; o texto não fica legível', async () => {
  const c = await cifrar({ segredo: 'PETR4 100 ações' }, 'frase longa e única');
  assert.ok(!c.includes('PETR4')); assert.deepEqual(await decifrar(c, 'frase longa e única'), { segredo: 'PETR4 100 ações' });
  await assert.rejects(decifrar(c, 'outra'), /Frase-senha incorreta/);
});
test('mesclar: vence a alteração mais recente e o que foi excluído não volta', () => {
  const aqui = local(pacote([{ id: 'a', v: 1, atualizadoEm: '2025-01-02' }, { id: 'b', v: 1, atualizadoEm: '2025-01-05' }], { 'operacao/c': '2025-01-10' }));
  const m = mesclar(aqui, pacote([{ id: 'a', v: 2, atualizadoEm: '2025-01-03' }, { id: 'c', v: 1, atualizadoEm: '2025-01-04' }, { id: 'd', v: 1, atualizadoEm: '2025-01-01' }], { 'operacao/b': '2025-01-04' }));
  assert.deepEqual(m.salvar.map(([, r]) => `${r.id}${r.v}`), ['a2', 'd1']); assert.deepEqual(m.excluir, []);
  assert.equal(mesclar(aqui, pacote([], { 'operacao/a': '2025-01-09' })).excluir.length, 1);
});
test('juntar: aponta o mesmo negócio registrado em separado nos dois aparelhos, e só ele', () => {
  const o = (id, x = {}) => ({ id, tipo: 'compra', ativoId: 'B3:AAAA3', data: '2025-02-10', quantidade: 100, preco: 36.5, atualizadoEm: '1', ...x });
  const contar = (daqui, dela, t = 'operacao') => { const l = local(pacote()), b = pacote(); for (const x of daqui) l.registros[t].set(x.id, x); b.registros[t] = dela; return repetidosAoJuntar(l.registros, b.registros, mesclar(l, b).salvar).map(([, r]) => r.id); };
  assert.deepEqual(contar([o('a1')], [o('b1')]), ['b1']);
  assert.deepEqual(contar([o('a1'), o('a2')], [o('b1'), o('b2'), o('b3')]), ['b1', 'b2']); // dois iguais aqui explicam só dois de lá
  assert.deepEqual(contar([o('a1')], [o('a1', { atualizadoEm: '2', preco: 37 })]), []); // o mesmo lançamento, alterado
  assert.deepEqual(contar([o('a1')], [o('a1'), o('b1')]), []); // dois negócios iguais que o backup já separa
  assert.deepEqual(contar([o('a1')], [o('b1', { data: '2025-02-11' })]), []);
  const cx = (id, valor) => ({ id, tipo: 'aporte', data: '2025-02-10', moeda: 'BRL', valor, atualizadoEm: '1' });
  assert.deepEqual(contar([cx('a', 500)], [cx('b', 500), cx('c', 200)], 'caixa'), ['b']);
  const ev = id => ({ id, tipo: 'desdobramento', ativoId: 'B3:AAAA3', data: '2025-02-10', de: 1, para: 2, atualizadoEm: '1' });
  assert.deepEqual(contar([ev('a')], [ev('b')], 'evento'), ['b']);
});
test('backup com registro defeituoso é recusado com o motivo; o que o app grava é aceito', () => {
  const T = '2026-01-01T00:00:00.000Z', base = () => { const p = pacote([{ id: 'o', tipo: 'compra', ativoId: 'B3:AAAA3', data: '2025-02-10', quantidade: 100, preco: 36.5, atualizadoEm: T }]); p.registros.ativo = [{ id: 'B3:AAAA3', ticker: 'AAAA3', moeda: 'BRL', atualizadoEm: T }]; return p; };
  const com = mexer => { const p = base(), r = p.registros; mexer(r, p); return p; }, por = (t, x) => r => { r[t].push({ id: 'z', ativoId: 'B3:AAAA3', atualizadoEm: T, ...x }); };
  const ruins = [[r => { r.ativo[0].moeda = 'R$'; }, /Ativo AAAA3: moeda “R\$” desconhecida/], [r => { r.operacao[0].data = null; }, /Operação AAAA3: data inválida/], [r => { r.operacao[0].data = '2025-02-31'; }, /data inválida/], [r => { r.operacao[0].quantidade = '100'; }, /quantidade inválida/], [r => { r.operacao[0].tipo = 'troca'; }, /compra ou venda/], [r => { r.operacao[0].ativoId = 'B3:XXXX3'; }, /B3:XXXX3 não está no backup/],
    [r => { r.operacao = { a: 1 }; }, /incompleto/], [(_, p) => { p.series = { 'B3:AAAA3': null }; }, /incompleto/], [por('evento', { tipo: 'desdobramento', data: '2025-03-01', de: 0, para: 2 }), /proporção/], [por('evento', { tipo: 'troca', data: '2025-03-01', de: 1, para: 1, destinoId: 'B3:CCCC3' }), /B3:CCCC3/], [por('provento', { status: 'recebido', valorBruto: 10 }), /data de pagamento/], [por('caixa', { data: '2025-03-01', moeda: 'real', valor: 1 }), /moeda/]];
  for (const [mexer, motivo] of ruins) assert.throws(() => validarRetrato(com(mexer)), motivo);
  assert.throws(() => validarRetrato(com(r => { for (let i = 0; i < 5; i++) r.operacao.push({ ...r.operacao[0], id: `n${i}`, preco: null }); })), /5 registros com defeito.*e mais 2/);
  const bons = [r => r, por('operacao', { tipo: 'compra', data: '2025-03-01', quantidade: 1, preco: 0 }), por('evento', { tipo: 'descoberto', data: '2025-03-01' }), por('evento', { tipo: 'bonificacao', data: '2025-03-01', percentual: 5 }), por('provento', { status: 'anunciado', valorBruto: 10 }), por('preferencia', { modoCaixa: 'informado' })];
  for (const mexer of bons) validarRetrato(com(mexer));
  assert.ok(validarRetrato(com(r => { r.operacao[0].ativoId = 'B3:BBBB4'; }), new Map([['B3:BBBB4', {}]]))); // ao juntar, vale o ativo que já está aqui
});

test('falha ao gravar é explicada em português, com o que fazer', () => {
  assert.match(explicar(new DOMException('Encountered full disk while opening backing store', 'QuotaExceededError')).message, /espaço livre/);
  assert.match(explicar(new DOMException("Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.", 'InvalidStateError')).message, /faça um backup/);
  assert.match(explicar(new DOMException('Connection to Indexed Database server lost. Please refresh the page', 'UnknownError')).message, /faça um backup/);
  assert.match(explicar(null).message, /Tente de novo/);
});

/** Simula a API de conteúdo do GitHub, com recusa quando o sha está velho. */
function github({ privado = true, corrida } = {}) {
  let arq = null, n = 0;
  const r = (status, j) => ({ status, ok: status < 300, json: async () => j });
  return {
    envios: () => n, conteudo: () => arq && Buffer.from(arq.content, 'base64').toString(),
    buscar: async (url, o = {}) => {
      if (!o.headers.Authorization.endsWith('certo')) return r(401);
      if (url.endsWith('/u/dados')) return r(200, { private: privado });
      if (o.method !== 'PUT') return arq ? r(200, arq) : r(404);
      const b = JSON.parse(o.body); if (corrida) { const c = corrida; corrida = null; await c(); }
      if ((arq?.sha ?? undefined) !== b.sha) return r(409);
      arq = { sha: `s${++n}`, content: b.content }; return r(200, {});
    }
  };
}
const aparelho = p => { let atual = p; return { ver: () => atual, retrato: () => atual, incorporar: async j => { const l = local(atual), m = mesclar(l, j); for (const [t, x] of m.salvar) l.registros[t].set(x.id, x); atual = { ...atual, registros: Object.fromEntries(Object.entries(l.registros).map(([t, mm]) => [t, [...mm.values()]])) }; return m.salvar.length; } }; };

test('sincronização: dois aparelhos convergem, mesmo gravando ao mesmo tempo', async () => {
  const note = aparelho(pacote([{ id: 'a', atualizadoEm: '1' }])), iphone = aparelho(pacote([{ id: 'b', atualizadoEm: '1' }]));
  const cfg = { repo: 'u/dados', token: 'certo', senha: 'frase' };
  const gh = github({ corrida: () => sincronizar({ ...cfg, buscar: gh.buscar }, iphone) });
  await sincronizar({ ...cfg, buscar: gh.buscar }, note);
  await sincronizar({ ...cfg, buscar: gh.buscar }, iphone);
  assert.equal(impressao(note.ver()), impressao(iphone.ver())); assert.equal(note.ver().registros.operacao.length, 2);
  assert.ok(!gh.conteudo().includes('operacao'));
  const antes = gh.envios(); assert.equal((await sincronizar({ ...cfg, buscar: gh.buscar }, note)).enviou, false); assert.equal(gh.envios(), antes);
});
test('sincronização recusa repositório público e token inválido', async () => {
  const a = aparelho(pacote());
  await assert.rejects(sincronizar({ repo: 'u/dados', token: 'certo', senha: 'x', buscar: github({ privado: false }).buscar }, a), /público/);
  await assert.rejects(sincronizar({ repo: 'u/dados', token: 'errado', senha: 'x', buscar: github().buscar }, a), /recusou o token/);
});
test('sincronização recusa o arquivo da demonstração e não envia a demonstração', async () => {
  const cfg = { repo: 'u/dados', token: 'certo', senha: 'frase' }, gh = github();
  const real = aparelho(pacote([{ id: 'a', atualizadoEm: '1' }])), falso = { ...pacote([{ id: 'x', atualizadoEm: '9' }]), demonstracao: true };
  await assert.rejects(sincronizar({ ...cfg, buscar: gh.buscar }, { ...real, retrato: () => falso }), SincroniaInterrompida); assert.equal(gh.envios(), 0);
  const sujo = github(); await sujo.buscar('/contents/carteira.prumo.json', { method: 'PUT', headers: { Authorization: 'certo' }, body: JSON.stringify({ content: Buffer.from(await cifrar(falso, 'frase')).toString('base64') }) });
  await assert.rejects(sincronizar({ ...cfg, buscar: sujo.buscar }, real), /é da demonstração/); assert.equal(sujo.envios(), 1); assert.equal(real.ver().registros.operacao.length, 1);
  assert.throws(() => validarRetrato(falso), /demonstração/);
});
test('sincronização interrompida no meio não grava nem envia nada', async () => {
  const cfg = { repo: 'u/dados', token: 'certo', senha: 'frase' }, gh = github();
  await sincronizar({ ...cfg, buscar: gh.buscar }, aparelho(pacote([{ id: 'b', atualizadoEm: '1' }])));
  // A pessoa muda de carteira, ou cancela, logo depois do enésimo pedido à rede.
  for (const n of [1, 2]) for (const jeito of ['modo', 'sinal']) {
    const a = aparelho(pacote([{ id: 'a', atualizadoEm: '1' }])), controle = new AbortController(); let pedidos = 0, mudou = false;
    const buscar = async (...x) => { const r = await gh.buscar(...x); if (++pedidos === n) { if (jeito === 'modo') mudou = true; else controle.abort(); } return r; };
    await assert.rejects(sincronizar({ ...cfg, buscar, sinal: controle.signal }, { ...a, valida: () => !mudou }), SincroniaInterrompida);
    assert.equal(a.ver().registros.operacao.length, 1); assert.equal(gh.envios(), 1);
  }
  // Aqui a mudança acontece depois de juntar: o que já foi lido fica, mas nada sobe.
  const a = aparelho(pacote([{ id: 'a', atualizadoEm: '1' }])); let mudou = false;
  await assert.rejects(sincronizar({ ...cfg, buscar: gh.buscar }, { ...a, incorporar: async j => { const r = await a.incorporar(j); mudou = true; return r; }, valida: () => !mudou }), SincroniaInterrompida); assert.equal(gh.envios(), 1);
});

const linhaB3 = (data, cod, preco, { mercado = '010', fator = 1 } = {}) => {
  const l = Array(245).fill(' '), por = (i, t) => [...t].forEach((c, k) => { l[i + k] = c; });
  por(0, '01'); por(2, data); por(10, '02'); por(12, cod.padEnd(12)); por(24, mercado); por(108, String(Math.round(preco * 100)).padStart(13, '0')); por(210, String(fator).padStart(7, '0'));
  return l.join('');
};
test('COTAHIST: lê só os papéis pedidos, do mercado à vista, com fator de cotação', async () => {
  const txt = ['00COTAHIST.2025BOVESPA 20250110'.padEnd(245), linhaB3('20250109', 'AAAA3', 10.55), linhaB3('20250110', 'AAAA3', 11), linhaB3('20250110', 'AAAA3', 99, { mercado: '020' }), linhaB3('20250110', 'BBBB4', 5), linhaB3('20250110', 'CCCC3', 2500, { fator: 1000 }), '99COTAHIST'.padEnd(245)].join('\r\n');
  const r = await lerCotahist(new Blob([txt]), new Set(['AAAA3', 'CCCC3']));
  assert.deepEqual(r.pontos, { AAAA3: { '2025-01-09': [10.55, 'b3', 0], '2025-01-10': [11, 'b3', 0] }, CCCC3: { '2025-01-10': [2.5, 'b3', 0] } });
  assert.deepEqual([r.de, r.ate], ['2025-01-09', '2025-01-10']);
  await assert.rejects(lerCotahist(new Blob(['qualquer coisa que não é da B3']), new Set()), /não é uma série histórica/);
});
test('pregão de referência respeita horário, fim de semana e feriado', () => {
  const p = (iso, f) => { const x = pregao(iso, f); return `${x.data} ${x.encerrado}`; };
  assert.equal(p('2026-12-30T12:00:00Z'), '2026-12-29 true');   // 9h em São Paulo, antes de abrir
  assert.equal(p('2026-12-30T15:00:00Z'), '2026-12-30 false');
  assert.equal(p('2026-12-30T22:00:00Z'), '2026-12-30 true');
  assert.equal(p('2026-12-27T15:00:00Z', ['2026-12-24', '2026-12-25']), '2026-12-23 true');
});
test('IR sobre JCP muda em 2026', () => { assert.equal(aliquotaJcp('2025-12-31'), 0.15); assert.equal(aliquotaJcp('2026-01-01'), 0.175); });
test('catálogo: classe, setor e país só quando a fonte informa', () => {
  const x = doCatalogo({ symbol: 'IVVB11', name: 'ISHARE SP500', longName: 'iShares S&P 500 - Investimento no Exterior', subType: 'etf', quote: { lastPrice: 1 } });
  assert.deepEqual([x.classe, x.pais, x.setor], ['etf', 'Exterior (via fundo)', null]);
  assert.equal(doCatalogo({ symbol: 'BOVA11', longName: 'iShares Ibovespa', subType: 'etf' }).pais, null);
});
test('provento anunciado que já caiu na conta não volta como novidade', () => {
  const r = (tipo, dataPagamento, valorBruto, status = 'recebido') => ({ ativoId: 'B3:AAAA3', tipo, dataPagamento, valorBruto, status }), dia = '2026-12-30';
  const l = [r('jcp', '2026-11-23', 96.4), r('dividendo', '2027-03-22', 51.76, 'anunciado')], d = (tipo, dataPagamento, valorBruto) => ({ tipo, dataPagamento, valorBruto });
  assert.equal(jaRegistrado(d('jcp', '2026-11-20', 96.39), 'B3:AAAA3', l, dia), true);
  assert.equal(jaRegistrado(d('dividendo', '2026-11-23', 96.39), 'B3:AAAA3', l, dia), false);
  assert.equal(jaRegistrado(d('dividendo', '2027-03-22', 51.75), 'B3:AAAA3', l, dia), true);
  assert.equal(jaRegistrado(d('dividendo', '2027-03-22', 33.14), 'B3:AAAA3', l, dia), false); // outro pagamento no mesmo dia
  assert.equal(jaRegistrado(d('jcp', '2026-11-23', 96.4), 'B3:BBBB4', l, dia), false);
});

test('a receber: anunciado futuro entra sem virar lançamento; pago, sem data ou já registrado não entra', () => {
  const p = (dataPagamento, valorBruto, x = {}) => ({ destino: 'provento', erros: [], dados: { ticker: 'AAAA3', tipo: 'dividendo', dataPagamento, valorBruto, imposto: 0, conta: '', ...x } });
  const l = [p('2027-02-22', 50), p('2027-03-22', 30), p('2026-12-01', 20), p(null, 10), { destino: 'evento', dados: { ticker: 'AAAA3', data: '2027-01-05' } }];
  const r = aReceber(l, [{ ativoId: 'B3:AAAA3', tipo: 'dividendo', status: 'anunciado', dataPagamento: '2027-03-22', valorBruto: 30 }], '2026-12-30');
  assert.deepEqual(r.map(x => [x.id, x.ativoId, x.status, x.dataPagamento, x.valorBruto]), [[null, 'B3:AAAA3', 'anunciado', '2027-02-22', 50]]);
  assert.deepEqual(aReceber(undefined, [], '2026-12-30'), []);
});

test('Twelve Data: respeita 8 consultas por minuto e sabe onde falta histórico', async () => {
  const td = await import('../js/fontes/twelvedata.js'), real = globalThis.fetch, pedidos = [];
  globalThis.fetch = async (u, o) => { pedidos.push([String(u), o.headers?.Authorization]); return new Response(JSON.stringify(pedidos.length === 4 ? { status: 'error', code: 429 } : { values: [{ datetime: '2026-05-04', close: '10.5' }, { datetime: '2026-05-05', close: '11' }] })); };
  try {
    assert.equal(td.vagas(), 8);
    assert.deepEqual(await td.historico({ ticker: 'USUS', mic: 'ARCX' }, 'k', '2026-05-01', '2026-05-05'), { '2026-05-04': [10.5, 'td', 1, '2026-05-05'] }); // o dia de hoje ainda pode mudar
    assert.match(pedidos[0][0], /symbol=USUS&mic_code=ARCX/); assert.ok(!pedidos[0][0].includes('apikey')); assert.equal(pedidos[0][1], 'apikey k');
    await td.buscarAtivos('USUS').catch(() => {}); assert.equal(td.vagas(), 7); // busca por nome não gasta a chave
    await td.historico({ ticker: 'USUS' }, 'k', '2026-05-01', '2026-05-05'); assert.equal(td.vagas(), 6);
    await assert.rejects(td.historico({ ticker: 'USUS' }, 'k', '2026-05-01', '2026-05-05'), /Limite de consultas/); assert.equal(td.vagas(), 0); // recusou: espera o minuto virar
    assert.equal(td.vagas(Date.now() + 62000), 8);
    globalThis.fetch = async u => { pedidos.push([String(u)]); return new Response(JSON.stringify({ meta: { currency: 'EUR' }, values: [{ datetime: '2026-05-04', close: '9' }] })); };
    await assert.rejects(td.historico({ ticker: 'USUS', mercado: 'EUA', moeda: 'USD' }, 'k', '2026-05-01', '2026-05-05'), /veio em EUR/); assert.match(pedidos.at(-1)[0], /symbol=USUS&country=United%20States/);
  } finally { globalThis.fetch = real; }
  const s = (...d) => Object.fromEntries(d.map(x => [x, [1, 'td', 1]]));
  assert.equal(td.faltaDesde(undefined, '2026-05-04', '2026-05-20'), '2026-05-04');
  assert.equal(td.faltaDesde(s('2026-05-01', '2026-05-05', '2026-05-08', '2026-05-12', '2026-05-15', '2026-05-19'), '2026-05-04', '2026-05-20'), null);
  assert.equal(td.faltaDesde(s('2026-05-04', '2026-05-05', '2026-05-19'), '2026-05-04', '2026-05-20'), '2026-05-05'); // buraco de dias sem abrir o app
  assert.equal(td.faltaDesde(s('2026-05-04', '2026-05-08'), '2026-05-04', '2026-05-20'), '2026-05-08');
  assert.equal(td.faltaDesde({ '2026-05-04': [1, 'extrato', 0] }, '2026-05-04', '2026-05-20'), '2026-05-04'); // preço de fim de mês não basta
});
