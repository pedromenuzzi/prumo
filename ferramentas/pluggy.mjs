#!/usr/bin/env node
// Traz seus investimentos do Open Finance pela Pluggy e grava um arquivo para importar no Prumo.
// Roda só no seu Mac. As chaves ficam nas Chaves do macOS e só são enviadas para api.pluggy.ai.
//   node ferramentas/pluggy.mjs configurar        guarda Client ID, Client Secret e itemId
//   node ferramentas/pluggy.mjs [pasta]           gera o arquivo (padrão: ~/Downloads)
//   node ferramentas/pluggy.mjs esquecer          apaga as chaves deste Mac
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const API = 'https://api.pluggy.ai', CHAVES = { id: 'Client ID', segredo: 'Client Secret', itens: 'itemId (se houver mais de um, separe por vírgula)' }, servico = k => `prumo-pluggy-${k}`;
const ler = k => { try { return execFileSync('security', ['find-generic-password', '-a', 'prumo', '-s', servico(k), '-w'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; } };

/** Junta investimentos e transações no formato que o Prumo importa. `pedir(caminho)` devolve o JSON da API. */
export async function coletar(pedir, itens) {
  const transacoes = [], semDetalhe = [];
  const paginas = async caminho => { const tudo = []; for (let p = 1, n = 1; p <= n; p++) { const r = await pedir(`${caminho}${caminho.includes('?') ? '&' : '?'}page=${p}`); tudo.push(...(r.results ?? [])); n = r.totalPages ?? 1; } return tudo; };
  for (const item of itens) {
    const { connector } = await pedir(`/items/${encodeURIComponent(item)}`);
    for (const inv of await paginas(`/investments?itemId=${encodeURIComponent(item)}&pageSize=500`)) {
      if (!['EQUITY', 'ETF'].includes(inv.type)) continue; // renda fixa e fundos não entram no Prumo; o Tesouro, por enquanto, só pelo extrato da B3
      const ts = await paginas(`/investments/${encodeURIComponent(inv.id)}/transactions?pageSize=500`);
      if (!ts.length) semDetalhe.push(inv.code || inv.name);
      for (const t of ts) transacoes.push({
        id: t.id, tipo: t.type, subtipo: inv.subtype ?? null, codigo: inv.code ?? null, isin: inv.isin ?? null, nome: inv.name ?? null, instituicao: connector?.name ?? null,
        data: String(t.tradeDate ?? t.date ?? '').slice(0, 10), quantidade: t.quantity == null ? null : Math.abs(t.quantity), valorUnitario: t.value ?? null, valor: t.amount == null ? null : Math.abs(t.amount), valorLiquido: t.netAmount == null ? null : Math.abs(t.netAmount),
        taxas: Object.values(t.expenses ?? {}).reduce((s, x) => s + (typeof x === 'number' ? Math.abs(x) : 0), 0), descricao: t.description ?? ''
      });
    }
  }
  return { arquivo: { formato: 'prumo-pluggy', geradoEm: new Date().toISOString(), transacoes }, semDetalhe };
}

async function principal([comando]) {
  if (process.platform !== 'darwin') throw new Error('Esta ferramenta usa as Chaves do macOS e só roda em Mac.');
  if (comando === 'configurar') {
    for (const [k, nome] of Object.entries(CHAVES)) {
      console.log(`\n${nome}: cole e tecle Enter (nada aparece na tela; será pedido duas vezes).`);
      // O próprio macOS lê o valor: ele não passa por este programa nem pelo histórico do Terminal.
      if (spawnSync('security', ['add-generic-password', '-U', '-a', 'prumo', '-s', servico(k), '-w'], { stdio: 'inherit' }).status !== 0) throw new Error('Não foi possível guardar nas Chaves.');
    }
    return console.log('\nPronto. Agora rode: node ferramentas/pluggy.mjs');
  }
  if (comando === 'esquecer') { for (const k of Object.keys(CHAVES)) spawnSync('security', ['delete-generic-password', '-a', 'prumo', '-s', servico(k)], { stdio: 'ignore' }); return console.log('Chaves apagadas deste Mac. Para revogar o acesso, use o site da Pluggy.'); }
  const [clientId, clientSecret, itens] = [ler('id'), ler('segredo'), ler('itens')];
  if (!clientId || !clientSecret || !itens) throw new Error('Faltam as chaves. Rode antes: node ferramentas/pluggy.mjs configurar');
  const chamar = async (caminho, opcoes) => {
    const r = await fetch(API + caminho, { ...opcoes, signal: AbortSignal.timeout(60000) });
    if (r.status === 401 || r.status === 403) throw new Error('A Pluggy recusou o acesso. A chave pode ter vencido (180 dias): gere outra e rode “configurar”.');
    if (!r.ok) throw new Error(`A Pluggy respondeu com erro ${r.status} em ${caminho.split('?')[0]}.`);
    return r.json();
  };
  const { apiKey } = await chamar('/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId, clientSecret }) });
  const { arquivo, semDetalhe } = await coletar(c => chamar(c, { headers: { 'X-API-KEY': apiKey } }), itens.split(',').map(s => s.trim()).filter(Boolean));
  const destino = join(resolve(comando ?? join(homedir(), 'Downloads')), `prumo-open-finance-${arquivo.geradoEm.slice(0, 10)}.json`);
  writeFileSync(destino, JSON.stringify(arquivo, null, 1), { mode: 0o600 });
  console.log(`${arquivo.transacoes.length} transações gravadas em ${destino}`);
  if (semDetalhe.length) console.log(`Sem histórico de transações no banco: ${semDetalhe.join(', ')}. Use o extrato da B3 para esses.`);
  console.log('Importe o arquivo no Prumo e depois apague-o: ele contém seus dados financeiros.');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) principal(process.argv.slice(2)).catch(e => { console.error(`Erro: ${e.message}`); process.exitCode = 1; });
