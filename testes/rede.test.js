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
test('logo do exterior: só imagem, só do endereço da própria Twelve Data', async () => {
  assert.equal(await com(async () => Response.json({ url: 'https://outro.test/x.png' }), () => logo({ ticker: 'AAAA', mercado: 'EUA' }, 'k')), null);
  assert.equal(await com(async () => Response.json({ url: 'https://api.twelvedata.com/logo/a.com' }), () => logo({ ticker: 'AAAA', mercado: 'EUA' }, 'k')), 'https://api.twelvedata.com/logo/a.com');
  const img = tipo => async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': tipo } });
  assert.equal(await com(img('image/jpeg'), () => baixarFoto('x')), 'data:image/jpeg;base64,AQID'); assert.equal(await com(img('text/html'), () => baixarFoto('x')), null);
});
