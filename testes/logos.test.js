import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emImagem, baixarLogo } from '../js/fontes/logos.js';

test('logo: só um SVG de verdade e pequeno vira imagem', () => {
  assert.match(emImagem('<svg xmlns="x"><path d="M0 0"/></svg>'), /^data:image\/svg\+xml,%3Csvg/);
  assert.match(emImagem('<?xml version="1.0"?>\n<!-- a -->\n<svg></svg>'), /^data:image/);
  assert.equal(emImagem('<html><svg></svg></html>'), null);
  assert.equal(emImagem('não encontrado'), null);
  assert.equal(emImagem(`<svg>${'a'.repeat(70000)}</svg>`), null);
});
test('logo: 404 é "não existe", outro erro é falha, e só o código sai no pedido', async () => {
  const real = globalThis.fetch, pedidos = [];
  try {
    globalThis.fetch = async (u, o) => { pedidos.push([u, o]); return new Response(u.includes('AAAA3') ? '<svg></svg>' : '', { status: u.includes('AAAA3') ? 200 : u.includes('BBBB4') ? 404 : 500 }); };
    assert.match(await baixarLogo('AAAA3'), /^data:image/); assert.equal(await baixarLogo('BBBB4'), null); await assert.rejects(baixarLogo('CCCC3'), /500/);
    assert.equal(pedidos[0][0], 'https://icons.brapi.dev/icons/AAAA3.svg'); assert.equal(pedidos[0][1].credentials, 'omit'); assert.equal(pedidos[0][1].referrerPolicy, 'no-referrer'); assert.equal(pedidos[0][1].body, undefined);
  } finally { globalThis.fetch = real; }
});
