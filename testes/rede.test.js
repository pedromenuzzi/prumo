import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarJson } from '../js/fontes/rede.js';
import { serieDoBC } from '../js/fontes/bcb.js';
import { baixarFoto } from '../js/fontes/logos.js';
import { logo } from '../js/fontes/twelvedata.js';

const com = async (falso, fazer) => { const real = globalThis.fetch; globalThis.fetch = falso; try { return await fazer(); } finally { globalThis.fetch = real; } };
test('rede: 304 pede de novo a resposta inteira, em vez de virar erro', async () => {
  const modos = []; const f = async (u, o) => { modos.push(o.cache); return modos.length === 1 ? new Response(null, { status: 304 }) : Response.json({ ok: 1 }); };
  assert.deepEqual(await com(f, () => buscarJson('https://exemplo.test/', { nome: 'o servidor' })), { ok: 1 }); assert.deepEqual(modos, ['default', 'no-store']);
});
test('rede: o Banco Central é sempre consultado sem cache, e o aviso começa com maiúscula', async () => {
  const modos = []; const d = await com(async (u, o) => { modos.push(o.cache); return Response.json([{ data: '30/12/2026', valor: '0.05' }]); }, () => serieDoBC(12, '2026-12-01', '2026-12-31'));
  assert.deepEqual(modos, ['no-store']); assert.equal(d['2026-12-30'][0], 0.05);
  await assert.rejects(com(async () => new Response('', { status: 500 }), () => serieDoBC(12, '2026-12-01', '2026-12-31')), /^ErroFonte|^Error: O Banco Central respondeu com erro 500/);
});
test('Banco Central: mais de dez anos vai em partes, sem dia repetido nem faltando', async () => {
  const pedidos = [], iso = t => t.split('/').reverse().join('-'), falso = async u => { const q = new URL(u).searchParams, [a, b] = [iso(q.get('dataInicial')), iso(q.get('dataFinal'))]; pedidos.push([a, b]); return Response.json([{ data: q.get('dataInicial'), valor: '0.01' }, { data: q.get('dataFinal'), valor: '0.02' }]); };
  const d = await com(falso, () => serieDoBC(12, '2005-02-28', '2026-12-31'));
  assert.deepEqual(pedidos, [['2005-02-28', '2015-02-27'], ['2015-02-28', '2025-02-27'], ['2025-02-28', '2026-12-31']]); assert.equal(Object.keys(d).length, 6);
  pedidos.length = 0; await com(falso, () => serieDoBC(12, '2016-12-22', '2026-12-31')); assert.equal(pedidos.length, 2);
  pedidos.length = 0; await com(falso, () => serieDoBC(12, '2026-12-22', '2026-12-31')); assert.deepEqual(pedidos, [['2026-12-22', '2026-12-31']]);
  await assert.rejects(com(async u => (/2015/.test(u) ? new Response('', { status: 500 }) : falso(u)), () => serieDoBC(12, '2005-02-28', '2026-12-31')), /erro 500/); // parte que falta não vira série incompleta
});
test('logo do exterior: só imagem, só do endereço da própria Twelve Data', async () => {
  assert.equal(await com(async () => Response.json({ url: 'https://outro.test/x.png' }), () => logo({ ticker: 'AAAA', mercado: 'EUA' }, 'k')), null);
  assert.equal(await com(async () => Response.json({ url: 'https://api.twelvedata.com/logo/a.com' }), () => logo({ ticker: 'AAAA', mercado: 'EUA' }, 'k')), 'https://api.twelvedata.com/logo/a.com');
  const img = tipo => async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': tipo } });
  assert.equal(await com(img('image/jpeg'), () => baixarFoto('x')), 'data:image/jpeg;base64,AQID'); assert.equal(await com(img('text/html'), () => baixarFoto('x')), null);
});
