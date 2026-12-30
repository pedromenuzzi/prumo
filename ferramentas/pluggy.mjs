#!/usr/bin/env node
// Traz os seus investimentos do Inter (ou de outro banco) pelo Open Finance, via Pluggy Passport.
// Roda só no seu Mac. As chaves ficam nas Chaves do macOS. Só lê investimentos: não consulta conta, cartão nem empréstimo.
//   node ferramentas/pluggy.mjs configurar     guarda as chaves da Pluggy e testa a conexão
//   node ferramentas/pluggy.mjs [pasta]        gera um arquivo para importar no Prumo (padrão: ~/Downloads)
//   node ferramentas/pluggy.mjs automatico     busca todo dia e entrega cifrado ao Prumo, pelo seu repositório privado
//   node ferramentas/pluggy.mjs desligar       para a busca diária
//   node ferramentas/pluggy.mjs esquecer       para a busca diária e apaga as chaves deste Mac
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { enviarDoBanco, testar } from '../js/sincronia.js';

const API = 'https://api.pluggy.ai', UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, TAREFA = 'prumo.banco';
const PLIST = join(homedir(), 'Library/LaunchAgents', `${TAREFA}.plist`), REGISTRO = join(homedir(), 'Library/Logs/prumo-banco.log');
const NOMES = ['id', 'segredo', 'itens', 'repo', 'token', 'senha'], servico = k => `prumo-pluggy-${k}`;

// ——— Chaves do macOS. O valor vai em base64 pela entrada padrão: não aparece na lista de processos nem no histórico. ———
export const chaveiro = {
  ler(k) { try { return Buffer.from(execFileSync('security', ['find-generic-password', '-a', 'prumo', '-s', servico(k), '-w'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(), 'base64').toString(); } catch { return null; } },
  guardar(k, v) {
    spawnSync('security', ['-i'], { input: `add-generic-password -U -a prumo -s ${servico(k)} -w ${Buffer.from(v).toString('base64')}\n`, stdio: ['pipe', 'ignore', 'ignore'] });
    if (this.ler(k) !== v) throw new Error('Não foi possível guardar nas Chaves do macOS.');
  },
  apagar(k) { spawnSync('security', ['delete-generic-password', '-a', 'prumo', '-s', servico(k)], { stdio: 'ignore' }); }
};

/** Pergunta no Terminal. Com `oculto`, mostra só pontos no lugar do que foi colado. */
function perguntar(texto, oculto = false) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error('Rode este comando em uma janela do Terminal.');
  stdout.write(texto); stdin.setRawMode(true); stdin.setEncoding('utf8'); stdin.resume();
  return new Promise((ok, erro) => {
    let v = '';
    const fim = () => { stdin.off('data', ler); stdin.setRawMode(false); stdin.pause(); stdout.write('\n'); };
    const ler = bruto => {
      for (const c of bruto.replace(/\x1b\[[0-9;]*[A-Za-z~]/g, '')) {
        if (c === '\r' || c === '\n') { if (!v.trim()) continue; fim(); return ok(v.trim()); }
        if (c === '\x03') { fim(); return erro(new Error('Cancelado. Nada foi guardado.')); }
        if (c === '\x7f') { if (v) { v = v.slice(0, -1); stdout.write('\b \b'); } } else if (c >= ' ') { v += c; stdout.write(oculto ? '•' : c); }
      }
    };
    stdin.on('data', ler);
  });
}

// ——— Pluggy ———
const dia = d => (d ? String(d).slice(0, 10) : null), br = d => (d ? dia(d).split('-').reverse().join('/') : '—');
/** Diz por que uma conexão não serve agora, ou null. Uma autorização vencida devolve listas vazias, que não querem dizer carteira vazia. */
export function problemaDaConexao(item) {
  const nome = item.connector?.name ?? 'O banco', e = item.executionStatus ?? '';
  if (/^USER_AUTHORIZATION_(EXPIRED|REVOKED|NOT_GRANTED)$/.test(e)) return `${nome}: a autorização acabou ou foi cancelada. Entre em passport.pluggy.ai e autorize o banco de novo.`;
  if (item.status === 'LOGIN_ERROR') return `${nome}: a Pluggy não consegue mais entrar. Entre em passport.pluggy.ai e refaça a conexão.`;
  return null;
}
const ACOMPANHA = inv => (inv.type === 'EQUITY' && !['OPTION', 'DERIVATIVES'].includes(inv.subtype)) || inv.type === 'ETF' || (inv.type === 'FIXED_INCOME' && inv.subtype === 'TREASURY');
const positivo = v => (typeof v === 'number' && Number.isFinite(v) ? Math.abs(v) : null);
const instituicao = (inv, item) => [inv.institution?.name, item.connector?.name].find(n => n && !/pluggy/i.test(n)) ?? null;

/** Junta posições e movimentos no formato que o Prumo lê. `pedir(caminho)` devolve o JSON da API. */
export async function coletar(pedir, itens) {
  const transacoes = [], posicoes = [], conexoes = [], semDetalhe = [], fora = {};
  const paginas = async caminho => { const tudo = []; for (let p = 1, n = 1; p <= n; p++) { const r = await pedir(`${caminho}${caminho.includes('?') ? '&' : '?'}page=${p}`); tudo.push(...(r.results ?? [])); n = r.totalPages ?? 1; } return tudo; };
  for (const id of itens) {
    const item = await pedir(`/items/${encodeURIComponent(id)}`), problema = problemaDaConexao(item);
    if (problema) throw new Error(problema);
    conexoes.push({ nome: item.connector?.name ?? null, situacao: item.status ?? null, atualizadoEm: item.lastUpdatedAt ?? item.updatedAt ?? null, autorizadoAte: item.consentExpiresAt ?? null, proximaEm: item.nextAutoSyncAt ?? null });
    for (const inv of await paginas(`/investments?itemId=${encodeURIComponent(id)}&pageSize=500`)) {
      if (!ACOMPANHA(inv)) { const t = inv.subtype ?? inv.type; fora[t] = (fora[t] ?? 0) + 1; continue; }
      const comum = { tipo: inv.type, subtipo: inv.subtype ?? null, codigo: inv.code ?? null, isin: inv.isin ?? null, nome: inv.name ?? null, vencimento: dia(inv.dueDate), indexador: inv.rateType ?? null, instituicao: instituicao(inv, item) };
      if (inv.quantity > 0 && inv.status !== 'TOTAL_WITHDRAWAL') posicoes.push({ ...comum, quantidade: inv.quantity, valorUnitario: inv.value ?? null, saldo: inv.balance ?? inv.amount ?? null, data: dia(inv.date) });
      const ts = await paginas(`/investments/${encodeURIComponent(inv.id)}/transactions?pageSize=500`);
      if (!ts.length) semDetalhe.push(inv.code || inv.name);
      for (const t of ts) {
        const x = t.expenses ?? {}; // o imposto de renda não é custo da operação, e o IOF provisionado ainda não foi cobrado
        transacoes.push({
          ...comum, id: t.id, tipo: t.type, classe: comum.tipo,
          // A documentação chama uma data de negócio e a outra de liquidação, mas a liquidação nunca vem antes: vale a primeira.
          data: [dia(t.date), dia(t.tradeDate)].filter(Boolean).sort()[0] ?? null,
          quantidade: positivo(t.quantity), valorUnitario: t.value ?? null, valor: positivo(t.amount), valorLiquido: positivo(t.netAmount), impostoDeRenda: positivo(x.incomeTax),
          taxas: Object.entries(x).reduce((s, [k, v]) => s + (['incomeTax', 'iofProvision'].includes(k) ? 0 : positivo(v) ?? 0), 0), descricao: t.description ?? ''
        });
      }
    }
  }
  return { arquivo: { formato: 'prumo-pluggy', versao: 2, geradoEm: new Date().toISOString(), conexoes, posicoes, transacoes }, semDetalhe, fora };
}

/** Troca as chaves por um acesso de duas horas e devolve a função que consulta a API. */
export async function entrar({ id, segredo }, buscar = fetch, esperar = s => new Promise(r => setTimeout(r, s * 1000))) {
  const chamar = async (caminho, opcoes, vez = 0) => {
    let r; try { r = await buscar(API + caminho, { ...opcoes, signal: AbortSignal.timeout(60000) }); } catch { throw Object.assign(new Error('Sem conexão com a Pluggy.'), { rede: true }); }
    if (r.status === 429 && vez < 2) { await esperar(Math.min(+(r.headers.get('retry-after') ?? 60), 90)); return chamar(caminho, opcoes, vez + 1); }
    if (r.ok) return r.json();
    const j = await r.json().catch(() => ({}));
    if (j.codeDescription === 'CLIENT_SECRET_EXPIRED') throw new Error('A chave da Pluggy venceu (ela vale 180 dias). Gere outra em passport.pluggy.ai › Acesso via API e rode “configurar”.');
    if (r.status === 401 || r.status === 403) throw new Error('A Pluggy recusou as chaves. Confira o Client ID e o Client Secret em passport.pluggy.ai › Acesso via API.');
    if (r.status === 404 && caminho.startsWith('/items/')) throw new Error('A Pluggy não encontrou essa conexão. Copie o itemId que aparece abaixo do banco em Acesso via API › Conexões na API.');
    throw Object.assign(new Error(`A Pluggy respondeu com erro ${r.status} em ${caminho.split('?')[0].replace(/[0-9a-f-]{36}/gi, '…')}.`), { rede: r.status >= 500 });
  };
  const { apiKey } = await chamar('/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: id, clientSecret: segredo }) });
  return caminho => chamar(caminho, { headers: { 'X-API-KEY': apiKey } });
}
const separar = t => t.split(/[\s,;]+/).filter(Boolean);
const NOME_TIPO = { STOCK: 'ações', REAL_ESTATE_FUND: 'FIIs', BDR: 'BDRs', ETF: 'ETFs', TREASURY: 'Tesouro' };
/** Resumo sem valores: dá para mostrar a alguém que ajude a conferir. */
export function resumo({ arquivo: a, semDetalhe, fora }) {
  const por = {}; for (const p of a.posicoes) { const n = NOME_TIPO[p.subtipo] ?? NOME_TIPO[p.tipo] ?? p.subtipo ?? p.tipo; por[n] = (por[n] ?? 0) + 1; }
  const datas = a.transacoes.map(t => t.data).filter(Boolean).sort(), conta = o => Object.entries(o).map(([k, v]) => `${v} ${k}`).join(', ');
  return [
    ...a.conexoes.map(c => `${/pluggy/i.test(c.nome ?? '') ? 'Pluggy Passport' : c.nome ?? 'Banco'}: dados de ${br(c.atualizadoEm)}${c.autorizadoAte && c.autorizadoAte < '2100' ? `, autorização até ${br(c.autorizadoAte)}` : ''}${c.situacao === 'OUTDATED' ? ' (a última atualização falhou; estes são os dados anteriores)' : ''}`),
    `${a.posicoes.length} posições${a.posicoes.length ? `: ${conta(por)}` : ''}`,
    `${a.transacoes.length} movimentos${datas.length ? `, de ${br(datas[0])} a ${br(datas.at(-1))}` : ''}`,
    ...(semDetalhe.length ? [`Sem histórico de movimentos no banco: ${semDetalhe.join(', ')}`] : []),
    ...(Object.keys(fora).length ? [`Ficaram de fora, porque o Prumo não acompanha: ${conta(fora)}`] : [])
  ].join('\n');
}

async function buscarTudo() {
  const [id, segredo, itens] = ['id', 'segredo', 'itens'].map(k => chaveiro.ler(k));
  if (!id || !segredo || !itens) throw new Error('Faltam as chaves. Rode antes: node ferramentas/pluggy.mjs configurar');
  return coletar(await entrar({ id, segredo }), separar(itens));
}
const destino = () => { const [repo, token, senha] = ['repo', 'token', 'senha'].map(k => chaveiro.ler(k)); return repo && token && senha ? { repo, token, senha } : null; };

async function configurar() {
  console.log('Você encontra os três dados em passport.pluggy.ai › Acesso via API.\nEsta ferramenta nunca pede a senha do banco.\n');
  const id = await perguntar('Client ID: '); if (!UUID.test(id)) throw new Error('O Client ID tem o formato 00000000-0000-0000-0000-000000000000. Nada foi guardado.');
  const segredo = await perguntar('Client Secret (aparece como pontos): ', true);
  const itens = separar(await perguntar('itemId do banco (se houver mais de um, separe por vírgula): ')); if (!itens.every(i => UUID.test(i))) throw new Error('O itemId tem o mesmo formato do Client ID e aparece abaixo do nome do banco. Nada foi guardado.');
  console.log('\nTestando…');
  const r = await coletar(await entrar({ id, segredo }), itens);
  for (const [k, v] of [['id', id], ['segredo', segredo], ['itens', itens.join(',')]]) chaveiro.guardar(k, v);
  console.log(`\nFuncionou. Chaves guardadas nas Chaves do macOS.\n\n${resumo(r)}\n\nPróximo passo: node ferramentas/pluggy.mjs`);
}

async function automatico() {
  if (!chaveiro.ler('id')) throw new Error('Rode antes: node ferramentas/pluggy.mjs configurar');
  console.log('Use os mesmos dados que estão no Prumo em Ajustes › Notebook e iPhone.\n');
  const cfg = { repo: await perguntar('Repositório privado (usuario/nome): '), token: await perguntar('Token do GitHub (aparece como pontos): ', true), senha: await perguntar('Frase-senha (aparece como pontos): ', true) };
  if (cfg.senha.length < 12) throw new Error('A frase-senha tem pelo menos 12 caracteres. Nada foi guardado.');
  await testar(cfg); console.log('\nBuscando pela primeira vez…');
  const r = await buscarTudo(); await enviarDoBanco(cfg, r.arquivo);
  for (const [k, v] of Object.entries(cfg)) chaveiro.guardar(k, v);
  const quando = horario(r.arquivo.conexoes); agendar(quando);
  console.log(`\n${resumo(r)}\n\nLigado. O Mac busca todo dia às ${quando.map(n => String(n).padStart(2, '0')).join('h')}, ou assim que acordar. No Prumo, o que for novo aparece no Painel para você conferir.`);
}
/** Meia hora depois da atualização diária da Pluggy, no horário do Mac. Sem essa informação, 13h10. */
export function horario(conexoes) {
  const d = conexoes.map(c => c.proximaEm).filter(Boolean).sort().at(-1), x = d ? new Date(new Date(d).getTime() + 30 * 60000) : null;
  return x && !Number.isNaN(+x) ? [x.getHours(), x.getMinutes()] : [13, 10];
}
export const plist = (node, script, registro, [hora, minuto] = [13, 10]) => {
  const x = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${TAREFA}</string>
<key>ProgramArguments</key><array><string>${x(node)}</string><string>${x(script)}</string><string>rodar</string></array>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>${hora}</integer><key>Minute</key><integer>${minuto}</integer></dict>
<key>StandardOutPath</key><string>${x(registro)}</string>
<key>StandardErrorPath</key><string>${x(registro)}</string>
</dict></plist>
`;
};
const alvo = `gui/${process.getuid?.()}`;
function agendar(quando) {
  desagendar(); mkdirSync(join(homedir(), 'Library/LaunchAgents'), { recursive: true });
  const node = ['/opt/homebrew/bin/node', '/usr/local/bin/node'].find(existsSync) ?? process.execPath; // endereço que sobrevive à atualização do Node
  writeFileSync(PLIST, plist(node, import.meta.filename, REGISTRO, quando));
  const r = spawnSync('launchctl', ['bootstrap', alvo, PLIST], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`O macOS não aceitou a tarefa diária: ${r.stderr.trim()}`);
}
function desagendar() { spawnSync('launchctl', ['bootout', `${alvo}/${TAREFA}`], { stdio: 'ignore' }); rmSync(PLIST, { force: true }); }

/** Chamado pela tarefa diária. Se falhar, avisa o Prumo em vez de ficar calado. */
export async function rodar({ cfg = destino(), buscar = buscarTudo, enviar = enviarDoBanco, esperar = s => new Promise(r => setTimeout(r, s * 1000)) } = {}) {
  if (!cfg) throw new Error('A entrega automática não está configurada. Rode: node ferramentas/pluggy.mjs automatico');
  for (let vez = 1; ; vez++) try {
    const r = await buscar(); await enviar(cfg, r.arquivo); return `${new Date().toISOString()} entregue: ${r.arquivo.posicoes.length} posições, ${r.arquivo.transacoes.length} movimentos`;
  } catch (e) {
    if (e.rede && vez < 4) { await esperar(vez * 60); continue; } // logo depois de acordar, o Mac pode ainda estar sem internet
    if (!e.rede) await enviar(cfg, { formato: 'prumo-pluggy', versao: 2, geradoEm: new Date().toISOString(), erro: e.message }).catch(() => {});
    throw e;
  }
}

async function principal([comando]) {
  if (process.platform !== 'darwin') throw new Error('Esta ferramenta usa as Chaves do macOS e só roda em Mac.');
  if (comando === 'configurar') return configurar();
  if (comando === 'automatico') return automatico();
  if (comando === 'rodar') return console.log(await rodar());
  if (comando === 'desligar') { desagendar(); return console.log('Busca diária desligada. As chaves continuam guardadas.'); }
  if (comando === 'esquecer') { desagendar(); NOMES.forEach(k => chaveiro.apagar(k)); return console.log('Busca diária desligada e chaves apagadas deste Mac. Para cancelar o acesso, use passport.pluggy.ai › Acesso via API e o app do banco.'); }
  const r = await buscarTudo(), arq = join(resolve(comando ?? join(homedir(), 'Downloads')), `prumo-open-finance-${r.arquivo.geradoEm.slice(0, 10)}.json`);
  writeFileSync(arq, JSON.stringify(r.arquivo, null, 1), { mode: 0o600 });
  console.log(`${resumo(r)}\n\nArquivo: ${arq}\nAbra em Importar, no Prumo, e depois apague: ele contém seus dados financeiros.`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) principal(process.argv.slice(2)).catch(e => { console.error(`Erro: ${e.message}`); process.exitCode = 1; });
