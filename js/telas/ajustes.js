import { html, acoes, aviso, folha, campo, nota, icone, entregar, confirmar, ErroDeCampo } from '../ui.js';
import * as f from '../formato.js';
import { estado, mapa, lista, salvar, retrato, incorporar, juntar, validarRetrato, apagarTudo, gravarMercado, demo, iniciar, preferencias } from '../estado.js';
import { hoje } from '../datas.js';
import { visao } from '../visao.js';
import { chaves, atualizar, buscarHistorico } from '../atualizar.js';
import { REFERENCIAS } from '../motor/indices.js';
import { lerCotahist } from '../fontes/cotahist.js';
import { LIVRES } from '../fontes/brapi.js';
import { FONTES } from '../motor/precos.js';
import { lerArquivo } from '../importar/planilha.js';
import { identificar, normalizarTicker } from '../importar/reconhecer.js';
import { HaRepetidos, voltarAo } from '../juntar.js';
import { perguntarRepetidos, avisoDeRepetidos } from './repetidos.js';
import { entrarNaDemo } from '../demo.js';
import { testar } from '../sincronia.js';
import { situacaoDoBanco } from './importar.js';
import { csv } from './importar.js';
import { itemDeLista, segmentos } from './comum.js';
import { escolhaDeMovimento, sistemaReduz } from '../animacao.js';

const TELAS = { '': ['Ajustes', menu], precos: ['Histórico de preços', precos], fontes: ['Fontes de cotação', fontes], caixa: ['Controle de caixa', caixa], backup: ['Backup e exportação', backup], sincronia: ['Notebook e iPhone', sincronia], conexoes: ['Conexão com B3 e bancos', conexoes], instalar: ['Instalar no iPhone', instalar] };
const daqui = p => TELAS[p?.[0] ?? ''] ?? TELAS[''];
export const titulo = p => daqui(p)[0];
export const voltar = p => (p?.[0] ? '#/ajustes' : null);
export const montar = p => daqui(p)[1]();

function menu() {
  const item = (rota, ic, t, sub) => html`<a href="#/${rota}">${icone(ic)}<span class="cresce">${t}${sub ? html`<br><span class="mini suave">${sub}</span>` : ''}</span>${icone('seta')}</a>`, c = chaves(), sinc = estado.meta.sincronia;
  return html`<div class="pilha">
    <section class="cartao so-abas"><div class="lista-nav">${item('operacoes', 'operacoes', 'Operações', 'compras, vendas, eventos e caixa')}${item('importar', 'importar', 'Importar planilha')}</div></section>
    <section class="cartao"><div class="lista-nav">
      ${item('ajustes/fontes', 'nuvem', 'Fontes de cotação', `B3: ${c.brapi ? 'com token da brapi' : 'lista pública'} · Exterior: ${c.td ? 'Twelve Data' : 'sem chave'}`)}
      ${item('ajustes/precos', 'rentabilidade', 'Histórico de preços', 'para a rentabilidade por cotas')}
      ${item('ajustes/caixa', 'carteira', 'Controle de caixa', preferencias().modoCaixa === 'controlado' ? 'calculado pelos lançamentos' : 'saldo informado')}
      ${item('ajustes/backup', 'disco', 'Backup e exportação', estado.meta.ultimoBackup ? `último em ${f.dataHora(estado.meta.ultimoBackup)}` : 'nenhum backup feito')}
      ${item('ajustes/sincronia', 'girar', 'Notebook e iPhone', sinc ? (sinc.erro ? 'com erro na última sincronização' : sinc.repetidos ? 'esperando a sua resposta' : `sincronizado em ${f.dataHora(sinc.em)}`) : 'levar os dados de um para o outro')}
      ${item('ajustes/conexoes', 'tomada', 'Conexão com B3 e bancos', 'o que é possível e o que não é')}
      ${item('ajustes/instalar', 'celular', 'Instalar no iPhone')}
      ${item('metodos', 'metodos', 'Como calculamos', 'preço médio, eventos e rentabilidade')}</div></section>
    <section class="cartao"><header><h2>Animações</h2>${segmentos('movimento', escolhaDeMovimento() ?? 'auto', [['auto', 'Automático'], ['sim', 'Sempre'], ['nao', 'Nunca']], 'Animações')}</header><p class="mini suave">Automático segue o ajuste “Reduzir movimento” do aparelho, que agora está ${sistemaReduz() ? 'ligado: os gráficos aparecem prontos' : 'desligado: os gráficos se desenham'}. A escolha vale só para este aparelho.</p></section>
    <section class="cartao"><div class="linha">${demo() ? html`<button class="botao" data-acao="sairDemo">Sair da demonstração</button>` : html`<button class="botao" data-acao="entrarDemo">Ver demonstração</button><button class="botao perigo" data-acao="apagarTudo">Apagar todos os dados</button>`}</div><p class="mini suave" style="margin-top:12px">Os dados ficam gravados neste navegador. O Prumo não tem servidor nem coleta nada.</p></section></div>`;
}
acoes.entrarDemo = async () => { await acoes.pararSincronia(); await entrarNaDemo(); location.hash = '#/painel'; acoes.redesenhar(); };
acoes.sairDemo = async () => { await iniciar('real'); location.hash = '#/painel'; acoes.redesenhar(); atualizar().catch(() => {}); };
acoes.apagarTudo = async () => {
  if (!(await confirmar({ titulo: 'Apagar tudo?', texto: 'Operações, proventos, preços e chaves deste aparelho serão apagados. Isso não pode ser desfeito. Faça um backup antes, se quiser guardar.', sim: 'Apagar tudo' }))) return;
  const c = estado.meta.sincronia; await acoes.pararSincronia(); await apagarTudo(); aviso(`Todos os dados deste aparelho foram apagados.${c ? ' A cópia cifrada continua no seu GitHub.' : ''}`); location.hash = '#/painel';
};

function fontes() {
  const c = chaves();
  return html`<div class="pilha">
    <section class="cartao"><header><h2>Ativos da B3</h2><span class="selo ok">funcionando</span></header><div class="texto"><p>O Prumo baixa a <b>lista pública da brapi.dev</b> com todos os papéis e procura os seus no próprio aparelho. Não precisa de cadastro, e por essa lista a brapi não fica sabendo o que você tem. Essa lista traz o último preço, mas não a hora do negócio.</p><p><b>Opcional:</b> com um token gratuito, a cotação vem com a hora do negócio (até 30 minutos de atraso) e o Prumo busca os últimos 3 meses de fechamentos. Nesse caso, a brapi recebe os códigos dos seus ativos. O plano gratuito dá 1.000 consultas por mês e não inclui proventos.</p></div>
      <div class="linha" style="margin-top:14px"><button class="botao" data-acao="editarChave" data-qual="brapi">${c.brapi ? 'Trocar token' : 'Informar token da brapi'}</button>${c.brapi ? html`<button class="link" data-acao="removerChave" data-qual="brapi">Remover</button>` : ''}</div></section>
    <section class="cartao"><header><h2>Tesouro Direto</h2><span class="selo ok">funcionando</span></header><p>Preço oficial de resgate, publicado pelo <b>Tesouro Nacional</b> na manhã do dia útil seguinte. O site do Tesouro não deixa o app ler a lista, então uma rotina diária copia os preços de todos os títulos para o endereço do Prumo. Ninguém fica sabendo quais você tem.</p></section>
    <section class="cartao"><header><h2>Ativos do exterior</h2><span class="selo ${c.td ? 'ok' : 'atencao'}">${c.td ? 'chave informada' : 'precisa de chave'}</span></header><div class="texto"><p>Vêm da <b>Twelve Data</b>. O plano gratuito é para uso pessoal, com 8 consultas por minuto e 800 por dia, e cobre ações e ETFs dos Estados Unidos. O histórico se completa sozinho em alguns minutos com o Prumo aberto. A Twelve Data recebe os códigos dos ativos, não as quantidades. Sem a chave, você pode informar o preço à mão na página do ativo.</p></div><div class="linha" style="margin-top:14px"><button class="botao" data-acao="editarChave" data-qual="td">${c.td ? 'Trocar chave' : 'Informar chave da Twelve Data'}</button>${c.td ? html`<button class="link" data-acao="removerChave" data-qual="td">Remover</button>` : ''}</div></section>
    <section class="cartao"><header><h2>Logos das empresas</h2><span class="selo ${preferencias().logos !== false ? 'ok' : ''}">${preferencias().logos !== false ? 'ligado' : 'desligado'}</span></header><p>Os da B3 vêm da <b>brapi.dev</b>, que recebe os códigos dos seus ativos, sem quantidades nem valores. Os do exterior vêm da <b>Twelve Data</b>, com a sua chave. Cada logo é baixado uma vez e fica guardado no aparelho.</p><button class="botao" style="margin-top:14px" data-acao="logos" data-v="${preferencias().logos !== false ? 'nao' : 'sim'}">${preferencias().logos !== false ? 'Desligar' : 'Mostrar logos'}</button></section>
    <section class="cartao"><header><h2>Câmbio</h2><span class="selo ok">funcionando</span></header><p>PTAX de venda, boletim de fechamento, direto do <b>Banco Central</b>. Fonte oficial, sem cadastro.</p></section>
    <section class="cartao"><header><h2>Índices</h2><span class="selo ok">funcionando</span></header><p>CDI e IPCA vêm do <b>Banco Central</b>. Para Ibovespa, small caps, dividendos e S&P 500, o Prumo usa o preço dos ETFs BOVA11, SMAL11, DIVO11 e IVVB11, que seguem esses índices e cobram uma pequena taxa. O passado deles vem do arquivo da B3.</p></section>
    ${estado.meta.atualizacao?.falhas?.length ? nota(html`<p><b>Na última atualização:</b></p><ul>${estado.meta.atualizacao.falhas.map(x => html`<li>${x.texto}</li>`)}</ul>`, 'alerta') : ''}
    <p class="mini suave">As chaves ficam só neste aparelho. Elas não entram no backup nem na sincronização.</p></div>`;
}
acoes.editarChave = ({ qual }) => {
  if (demo()) return aviso('Saia da demonstração para configurar as fontes.');
  const t = qual === 'brapi' ? { titulo: 'Token da brapi.dev', url: 'https://brapi.dev/dashboard', onde: 'Crie uma conta gratuita e copie o token do painel.' } : { titulo: 'Chave da Twelve Data', url: 'https://twelvedata.com/account/api-keys', onde: 'Crie uma conta gratuita e copie a chave da página de API Keys.' };
  folha({ titulo: t.titulo, corpo: html`<p>${t.onde} <a href="${t.url}" target="_blank" rel="noopener noreferrer">Abrir site</a></p>${campo('Cole aqui', 'chave', { tipo: 'password', atributos: 'autocomplete="off" spellcheck="false"' })}`, async aoSalvar(d) { const k = d.chave.trim(); if (!k) return false; await gravarMercado({ meta: { chaves: { ...chaves(), [qual]: k } } }); acoes.atualizar(); } });
};
acoes.removerChave = ({ qual }) => { const { [qual]: _, ...resto } = chaves(); return gravarMercado({ meta: { chaves: resto } }); };

function precos() {
  const v = visao({}), linhas = v.estados.map(e => { const p = Object.entries(estado.series.get(e.id)?.pontos ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)); return { e, n: p.length, de: p[0]?.[0], ate: p.at(-1)?.[0], fontes: [...new Set(p.map(([, x]) => FONTES[x[1]] ?? x[1]))] }; });
  return html`<div class="pilha"><p class="suave">A rentabilidade por cotas e o gráfico de evolução precisam dos fechamentos passados. O Prumo guarda um fechamento por dia de uso; para trás, há dois caminhos.</p>
    <section class="cartao"><header><h2>Arquivo oficial da B3</h2></header><div class="texto"><p>É gratuito e cobre qualquer período, sem limite. No site da B3, procure <b>Séries Históricas</b> (Market Data › Histórico), baixe os arquivos dos anos que você precisa (COTAHIST) e abra aqui, ainda em .zip. Dá para escolher vários de uma vez. O Prumo lê só os seus ativos. O arquivo anual é grande: prefira o notebook e depois sincronize.</p><p>ETFs de renda fixa não vêm nesse arquivo. Para eles, use uma planilha.</p></div><label class="botao primario" style="margin-top:14px">Abrir arquivos de preços<input type="file" multiple class="so-leitor" data-acao="importarPrecos" accept=".zip,.txt,.csv,.xlsx"></label><progress hidden max="1" value="0" style="margin-top:12px"></progress><p class="mini suave" style="margin-top:9px">Também aceita CSV ou XLSX com as colunas data, ativo e preço.</p></section>
    <section class="cartao"><header><h2>Pela internet</h2></header><p>Para ativos da B3, exige o token da brapi (3 meses no plano gratuito). O do exterior vem sozinho depois que você informa a chave da Twelve Data. ${LIVRES.join(', ')} não precisam de token.</p><button class="botao" style="margin-top:12px" data-acao="buscarHistorico">Buscar histórico</button><p class="mini" data-andamento aria-live="polite"></p></section>
    ${linhas.length ? html`<section class="cartao"><header><h2>O que já existe</h2></header><div class="itens so-celular">${linhas.map(l => itemDeLista({ a: l.e.ativo, titulo: l.e.ativo.ticker, sub: l.n ? `${f.data(l.de)} a ${f.data(l.ate)}` : 'Sem histórico', valor: l.n, conta: l.n === 1 ? 'fechamento' : 'fechamentos' }))}</div><div class="rolagem so-mesa"><table><thead><tr><th scope="col">Ativo</th><th scope="col" class="d">Fechamentos</th><th scope="col">Período</th><th scope="col">Fonte</th></tr></thead><tbody>${linhas.map(l => html`<tr><td>${l.e.ativo.ticker}</td><td class="d">${l.n}</td><td class="nowrap">${l.n ? `${f.data(l.de)} a ${f.data(l.ate)}` : '—'}</td><td>${l.fontes.join(', ') || '—'}</td></tr>`)}</tbody></table></div></section>` : ''}</div>`;
}
acoes.importarPrecos = async (_, el) => {
  const arquivos = [...el.files]; el.value = ''; if (!arquivos.length) return;
  if (demo()) return aviso('Saia da demonstração para importar preços.');
  const secao = el.closest('section'), barra = secao.querySelector('progress'); barra.hidden = false;
  let n = 0; const ativos = new Set(), falhas = [], vazios = [];
  try {
    for (const [i, arq] of arquivos.entries()) {
      barra.setAttribute('aria-label', `Lendo ${arq.name}`);
      try {
        const { pontos, de, ate } = await lerPrecos(arq, x => { barra.value = (i + x) / arquivos.length; }), meus = Object.entries(pontos).filter(([id]) => mapa('ativo').has(id)), k = meus.reduce((s, [, x]) => s + Object.keys(x).length, 0);
        if (!k) { vazios.push(de ? `${arq.name} cobre ${f.data(de)} a ${f.data(ate)}, mas não tem nenhum dos seus ativos.` : `${arq.name}: nenhuma linha corresponde aos seus ativos.`); continue; }
        await gravarMercado({ series: pontos }); n += k; for (const [id] of meus) ativos.add(id);
      } catch (e) { falhas.push(arquivos.length > 1 ? `${arq.name}: ${e.message}` : e.message); }
    }
  } finally { barra.hidden = true; }
  if (!n) throw new Error([...falhas, ...vazios].join(' '));
  const sem = lista('ativo').filter(a => a.mercado === 'B3' && !Object.keys(estado.series.get(a.id)?.pontos ?? {}).length).map(a => a.ticker);
  if (sem.length) vazios.push(`Ainda sem nenhum preço: ${sem.join(', ')}.`);
  aviso(`${f.numero(n, 0)} fechamentos gravados para ${ativos.size} ${ativos.size === 1 ? 'ativo' : 'ativos'}.${[...falhas, ...vazios].map(x => ` ${x}`).join('')}`);
};
/** Fechamentos dos seus ativos em um arquivo da B3 (COTAHIST) ou em uma planilha com data, ativo e preço. */
async function lerPrecos(arq, progresso) {
  const pontos = {};
  if (/\.(zip|txt)$/i.test(arq.name)) {
    const daB3 = lista('ativo').filter(a => a.mercado === 'B3');
    if (!daB3.length) throw new Error('Cadastre suas operações antes: o Prumo lê só os preços dos seus ativos.');
    const r = await lerCotahist(arq, new Set([...daB3.map(a => a.ticker), ...REFERENCIAS]), progresso);
    return { pontos: Object.fromEntries(Object.entries(r.pontos).map(([t, p]) => [`B3:${t}`, p])), de: r.de, ate: r.ate };
  }
  const { abas } = await lerArquivo(arq), { linhas } = abas[0], id = identificar(linhas), m = id.mapa ?? {};
  const colPreco = m.preco ?? linhas[id.cabecalho].findIndex(c => /fech|close|valor/i.test(c));
  if (m.data == null || m.ativo == null || colPreco < 0) throw new Error('O arquivo precisa ter as colunas data, ativo e preço.');
  for (const l of linhas.slice(id.cabecalho + 1)) { const d = f.lerData(l[m.data]), p = f.lerNumero(l[colPreco]), t = normalizarTicker(l[m.ativo]), a = lista('ativo').find(x => x.ticker === t || x.ticker === String(l[m.ativo]).trim().toUpperCase()); if (d && d <= hoje() && p > 0 && a) (pontos[a.id] ??= {})[d] = [p, 'csv', 0]; }
  return { pontos };
}
acoes.buscarHistorico = async (_, el) => {
  if (demo()) return aviso('A demonstração já tem histórico fictício.');
  const p = el.parentElement.querySelector('[data-andamento]'); el.disabled = true;
  try {
    const { feitos, falhas } = await buscarHistorico((i, n, t) => { const alvo = document.querySelector('[data-andamento]') ?? p; alvo.textContent = `${i + 1} de ${n}: ${t}`; });
    folha({ titulo: 'Histórico de preços', corpo: html`${feitos.length ? html`<p>Gravado:</p><ul class="texto">${feitos.map(x => html`<li>${x}</li>`)}</ul>` : ''}${falhas.length ? html`<p>Não foi possível buscar:</p><ul class="texto">${falhas.map(x => html`<li>${x.texto}</li>`)}</ul>` : ''}${!feitos.length && !falhas.length ? html`<p>Não há ativos para buscar.</p>` : ''}` });
  } finally { acoes.redesenhar(); }
};

function caixa() {
  const m = preferencias().modoCaixa, op = (v, t, d) => html`<label class="marcar"><input type="radio" name="modo" value="${v}" data-acao="modoCaixa" style="width:20px;height:20px;accent-color:var(--acento)" ${m === v ? html`checked` : ''}><span><b>${t}</b><br><span class="suave">${d}</span></span></label>`;
  return html`<div class="pilha"><section class="cartao pilha">${op('informado', 'Saldo informado', 'Você digita quanto tem parado na corretora. Entra no patrimônio e na alocação, mas não na rentabilidade. É o mais simples.')}${op('controlado', 'Caixa controlado', 'Você registra aportes e retiradas; compras, vendas e proventos movimentam o caixa sozinhos. A rentabilidade passa a incluir o dinheiro parado. Só fica certo com todos os aportes registrados.')}</section></div>`;
}
acoes.modoCaixa = (_, el) => salvar('preferencia', { ...preferencias(), modoCaixa: el.value });

function backup() {
  const n = lista('operacao').length + lista('provento').length + lista('evento').length;
  return html`<div class="pilha">
    <section class="cartao"><header><h2>Backup completo</h2></header><p>Um arquivo com ativos, operações, eventos, proventos, caixa e preços (${n} lançamentos). Não inclui chaves de acesso. O arquivo não é cifrado: guarde em lugar seguro.</p><div class="linha" style="margin-top:14px"><button class="botao primario" data-acao="fazerBackup">Fazer backup</button><label class="botao">Restaurar backup<input type="file" class="so-leitor" data-acao="restaurar" accept=".json,application/json"></label></div></section>
    <section class="cartao"><header><h2>Exportar para planilha</h2></header><p>CSV com ponto e vírgula, abre direto no Excel e no Numbers. Pode ser importado de volta.</p><div class="linha" style="margin-top:14px"><button class="botao" data-acao="exportar" data-qual="operacoes">Operações</button><button class="botao" data-acao="exportar" data-qual="proventos">Proventos</button><button class="botao" data-acao="exportar" data-qual="posicoes">Posições de hoje</button></div></section>
    <p class="mini suave">O navegador pode apagar dados de sites sem uso. Com o app instalado na Tela de Início isso não costuma acontecer, mas faça backup de tempos em tempos.</p></div>`;
}
acoes.fazerBackup = async () => { if (await entregar(`prumo-backup-${hoje()}${demo() ? '-demo' : ''}.json`, JSON.stringify(retrato()))) await gravarMercado({ meta: { ultimoBackup: new Date().toISOString() } }); };
acoes.restaurar = async (_, el) => {
  const arq = el.files[0]; el.value = ''; if (!arq) return;
  if (demo()) return aviso('Saia da demonstração para restaurar um backup.');
  let j; try { j = JSON.parse(await arq.text()); } catch { throw new Error('O arquivo não é um backup válido.'); }
  validarRetrato(j, mapa('ativo'));
  const tem = ['operacao', 'provento', 'evento', 'caixa', 'plano'].some(t => lista(t).length), conta = t => j.registros[t]?.length ?? 0;
  folha({ titulo: 'Restaurar backup', salvar: 'Restaurar', corpo: html`<p>Feito em ${f.dataHora(j.geradoEm)}, com ${conta('operacao')} operações, ${conta('provento')} proventos e ${conta('evento')} eventos.</p>${tem ? campo('O que fazer com os dados deste aparelho', 'modo', { valor: 'juntar', opcoes: [['juntar', 'Juntar: vence a alteração mais recente'], ...(estado.meta.sincronia ? [['todos', 'Substituir em todos os aparelhos'], ['aqui', 'Substituir só neste e desligar a sincronização']] : [['substituir', 'Substituir: apagar os daqui']])], dica: `Para substituir, você guarda antes uma cópia do que está aqui.${estado.meta.sincronia ? ' “Em todos” tira do outro aparelho o que não está no backup.' : ''}` }) : html`<input type="hidden" name="modo" value="juntar">`}`,
    async aoSalvar(d) {
      const trocar = d.modo !== 'juntar';
      if (trocar && !(await entregar(`prumo-antes-de-restaurar-${hoje()}.json`, JSON.stringify(retrato())))) throw new ErroDeCampo({ modo: 'A cópia do que está aqui não foi guardada, então nada foi apagado nem restaurado.' });
      if (trocar) await acoes.pararSincronia(); // o que ela estivesse trazendo voltaria por cima
      const m = trocar ? await incorporar(d.modo === 'todos' ? voltarAo(estado, j) : j, 'substituir') : await juntarPerguntando(j); if (m == null) return false;
      if (d.modo === 'aqui') await gravarMercado({ meta: { sincronia: undefined } });
      aviso(d.modo === 'todos' ? 'Backup restaurado. O outro aparelho recebe a troca na próxima sincronização.' : d.modo === 'aqui' ? 'Backup restaurado só neste aparelho, e a sincronização foi desligada aqui.' : m ? 'Backup restaurado.' : 'Nada mudou: os dados já estavam aqui.'); atualizar({ manual: true }).catch(() => {});
    } });
};
/** Com lançamentos iguais aqui e no backup, pergunta antes. Devolve null se a pessoa desistir. */
async function juntarPerguntando(j) {
  try { return await juntar(j); } catch (e) { if (!(e instanceof HaRepetidos)) throw e; const respostas = await perguntarRepetidos(e.pares, 'no backup'); return respostas && juntar(j, respostas); }
}
acoes.exportar = ({ qual }) => {
  const a = r => mapa('ativo').get(r.ativoId), porData = c => (x, y) => x[c].localeCompare(y[c]); let t;
  if (qual === 'operacoes') t = csv(lista('operacao').sort(porData('data')).map(o => [o.tipo, a(o).mercado, a(o).ticker, f.data(o.data), o.quantidade, o.preco, o.taxas || 0, a(o).moeda, o.cambio ?? '', o.conta, '', o.nota]));
  else if (qual === 'proventos') t = csv(lista('provento').filter(p => p.status !== 'estimado').sort(porData('dataPagamento')).map(p => [p.tipo, a(p).mercado, a(p).ticker, f.data(p.dataPagamento), 1, p.valorBruto, p.imposto || 0, a(p).moeda, p.cambio ?? '', p.conta, p.status, 'preco é o valor bruto total']));
  else { const n = x => (x == null ? '' : String(+x.toPrecision(12)).replace('.', ',')); t = '\ufeffativo;nome;quantidade;preco medio;cotacao;data da cotacao;fonte;moeda;custo em reais;valor em reais;ganho em reais\r\n' + visao({}).posicoes.map(p => [p.ativo.ticker, `"${(p.ativo.nome ?? '').replace(/"/g, '""')}"`, n(p.q), n(p.pm), n(p.preco), p.cot ? f.data(p.cot.referencia) : '', FONTES[p.cot?.fonte] ?? '', p.ativo.moeda, n(p.custoBRL), n(p.valorBRL), n(p.ganhoBRL)].join(';')).join('\r\n') + '\r\n'; }
  return entregar(`prumo-${qual}-${hoje()}.csv`, t, 'text/csv');
};

function sincronia() {
  const c = estado.meta.sincronia;
  return html`<div class="pilha">${nota(html`<p>Importe cada extrato em <b>um aparelho só</b> e deixe o outro receber. Se o mesmo negócio estiver registrado nos dois, o Prumo pergunta antes de juntar.</p>`)}${avisoDeRepetidos()}
    <section class="cartao"><header><h2>Jeito simples: por arquivo</h2></header><div class="texto"><ol><li>No notebook, <b>Backup e exportação › Fazer backup</b>.</li><li>Mande o arquivo ao iPhone por AirDrop ou iCloud Drive.</li><li>No iPhone, <b>Restaurar backup › Juntar</b>. Vence a alteração mais recente de cada lançamento.</li></ol></div></section>
    <section class="cartao"><header><h2>Automático: pelo seu GitHub</h2>${c ? html`<span class="selo ${c.erro ? 'erro' : c.repetidos ? 'atencao' : 'ok'}">${c.erro ? 'com erro' : c.repetidos ? 'em espera' : 'ligado'}</span>` : ''}</header>
      ${c ? html`<p>Repositório <b>${c.repo}</b>. ${c.em ? `Última sincronização em ${f.dataHora(c.em)}.` : ''}</p>${c.erro ? nota(html`<p>${c.erro}</p>`, 'erro') : ''}<div class="linha" style="margin-top:14px"><button class="botao primario" data-acao="sincronizarAgora">Sincronizar agora</button><button class="botao" data-acao="configurarSincronia">Alterar</button><button class="link" data-acao="desligarSincronia">Desligar neste aparelho</button></div>` : html`<div class="texto"><p>O Prumo grava um arquivo <b>cifrado</b> em um repositório privado seu. A cifra é feita no aparelho: sem a sua frase-senha, nem o GitHub consegue ler. Cada versão fica guardada, então serve também de backup.</p>
        <ol><li>No GitHub, crie um repositório <b>privado</b> e vazio, por exemplo <code>carteira-dados</code>.</li><li>Em <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">criar token de acesso fino</a>, escolha <b>Only select repositories</b> com esse repositório e, em Permissions, <b>Contents: Read and write</b>. Nada além disso.</li><li>Cole o token aqui e invente uma frase-senha. Repita os mesmos dados no outro aparelho.</li></ol><p><b>Se você esquecer a frase-senha, não há como recuperá-la.</b> Os dados continuam nos aparelhos.</p></div><button class="botao primario" style="margin-top:14px" data-acao="configurarSincronia">Configurar</button>`}</section></div>`;
}
acoes.configurarSincronia = () => {
  if (demo()) return aviso('Saia da demonstração para sincronizar.');
  const c = estado.meta.sincronia ?? {};
  folha({ titulo: 'Sincronização pelo GitHub', salvar: 'Testar e ligar', corpo: html`${campo('Repositório privado', 'repo', { valor: c.repo ?? '', atributos: 'placeholder="usuario/carteira-dados" autocapitalize="off" spellcheck="false"' })}${campo('Token de acesso fino', 'token', { tipo: 'password', dica: c.token ? 'Em branco, mantém o atual.' : 'Só com acesso a esse repositório.' })}${campo('Frase-senha', 'senha', { tipo: 'password', dica: c.senha ? 'Em branco, mantém a atual.' : 'Pelo menos 12 caracteres. A mesma nos dois aparelhos.' })}<p class="mini suave">O token e a frase-senha ficam só neste aparelho.</p>`,
    async aoSalvar(d) {
      const n = { repo: d.repo.trim(), token: d.token.trim() || c.token, senha: d.senha || c.senha };
      if (!n.token) throw new Error('Informe o token.'); if (!(n.senha?.length >= 12)) throw new Error('A frase-senha precisa ter pelo menos 12 caracteres.');
      await testar(n); await acoes.pararSincronia(); await gravarMercado({ meta: { sincronia: n } }); await acoes.sincronizarAgora();
    } });
};
acoes.desligarSincronia = async () => { await acoes.pararSincronia(); await gravarMercado({ meta: { sincronia: undefined } }); aviso('Sincronização desligada neste aparelho. O arquivo cifrado continua no seu GitHub.'); };

/** Estado da busca no banco, com o que ela trouxe da última vez. */
function painelDoBanco() {
  const b = situacaoDoBanco(); if (!b) return '';
  const p = b.posicoes, c = b.conexoes[0], linha = (n, t) => html`<dt>${n}</dt><dd>${t}</dd>`;
  return html`<section class="cartao"><header><h2>${b.conta ? `Dados do ${b.conta}` : 'Dados do banco'}</h2><span class="selo ${b.erro ? 'erro' : b.parado ? 'atencao' : 'ok'}">${b.erro ? 'com erro' : b.parado ? 'parado' : 'recebidos'}</span></header>
    ${b.erro ? nota(html`<p>${f.dataHora(b.erroEm)}: ${b.erro}</p>`, 'erro') : ''}
    ${b.em ? html`<p>Trazidos em ${f.dataHora(b.em)}${c?.atualizadoEm ? `, com a posição do banco de ${f.dataHora(c.atualizadoEm)}` : ''}.${c?.autorizadoAte && c.autorizadoAte < '2100' ? ` Autorização até ${f.data(c.autorizadoAte.slice(0, 10))}.` : ''}</p>
    <p style="margin-top:10px"><b>${p.iguais} de ${p.total}</b> quantidades batem com a sua carteira.</p>
    ${p.diferentes.length ? html`<div class="rolagem"><table><thead><tr><th scope="col">Ativo</th><th scope="col" class="d">No banco</th><th scope="col" class="d">Na carteira</th></tr></thead><tbody>${p.diferentes.map(d => html`<tr><td>${d.ticker}</td><td class="d">${f.quantidade(d.banco)}</td><td class="d">${f.quantidade(d.carteira)}</td></tr>`)}</tbody></table></div>` : ''}
    ${p.semCodigo.length ? html`<p class="mini suave">Sem código reconhecido: ${p.semCodigo.join(', ')}.</p>` : ''}
    <div class="linha" style="margin-top:14px">${b.novas.length ? html`<button class="botao primario" data-acao="verDoBanco" data-v="novas">Conferir ${b.novas.length} ${b.novas.length === 1 ? 'novo' : 'novos'}</button>` : html`<span class="mini suave">Nenhum lançamento novo.</span>`}${b.fora.length ? html`<button class="link" data-acao="verDoBanco" data-v="fora">Ver ${b.fora.length} que ${b.fora.length === 1 ? 'ficou' : 'ficaram'} de fora</button>` : ''}</div>` : ''}</section>`;
}
function conexoes() {
  return html`<div class="pilha">${nota(html`<p>O Prumo nunca pede senha de banco, da B3 ou código de autenticação. Abaixo está o que verificamos em 30/12/2026.</p>`)}${painelDoBanco()}
    <section class="cartao"><header><h2>Banco Inter, pelo Open Finance</h2><span class="selo ${estado.meta.banco?.transacoes ? 'ok' : 'info'}">${estado.meta.banco?.transacoes ? 'funcionando' : 'precisa de você'}</span></header><div class="texto"><p>O caminho autorizado é o <b>Pluggy Passport</b>, gratuito para ler os seus próprios dados. Ele cobre ações, FIIs, ETFs, BDRs e Tesouro do Inter. O Prumo não fala com a Pluggy pelo navegador: quem busca é uma ferramenta no seu Mac.</p>
      <h3>Quem vê o quê</h3><ul><li><b>A Pluggy</b> recebe e guarda os dados que você autorizar no Inter. A autorização do Open Finance costuma incluir também conta, cartão, empréstimos e cadastro, e a chave gerada dá acesso de leitura a tudo isso.</li><li><b>A ferramenta do Prumo</b> só consulta investimentos. As chaves ficam nas Chaves do seu Mac.</li><li><b>O GitHub</b>, se você ligar a busca automática, guarda um arquivo cifrado que ele não consegue ler.</li></ul><p>É só leitura: ninguém compra, vende ou transfere por aí. Você cancela quando quiser no app do Inter ou no Passport.</p>
      <h3>Limites</h3><ul><li>Os dados são atualizados cerca de uma vez por dia.</li><li>A chave vence a cada 180 dias, e é preciso gerar outra.</li><li>Desdobramentos, bonificações e trocas de código não vêm. O Prumo compara as quantidades e avisa quando algo não bate.</li><li>O Inter manda só os últimos 12 meses. O que veio antes continua vindo do extrato da B3.</li><li>Os proventos chegam pelo valor líquido, às vezes sem dizer se foi dividendo ou JCP.</li></ul><p>Conferido com uma conta real do Inter em 30/12/2026: quantidades, compras, vendas e proventos bateram com o extrato da B3.</p>
      <h3>1. Ligar o Inter</h3><ol><li>Em <a href="https://passport.pluggy.ai" target="_blank" rel="noopener noreferrer">passport.pluggy.ai</a>, crie sua conta e conecte o Inter na Carteira. A autorização é feita no app do Inter.</li><li>Em <b>Acesso via API</b>, selecione o Inter e toque em <b>Criar acesso</b>. O Client Secret só aparece uma vez.</li><li>No Terminal, na pasta do Prumo, rode <code>node ferramentas/pluggy.mjs configurar</code> e cole os três dados.</li><li>Rode <code>node ferramentas/pluggy.mjs</code> e abra em <a href="#/importar">Importar</a> o arquivo gerado.</li></ol>
      <h3>2. Deixar automático</h3><ol><li>Ligue a sincronização em <a href="#/ajustes/sincronia">Notebook e iPhone</a>.</li><li>No Terminal, rode <code>node ferramentas/pluggy.mjs automatico</code>, com os mesmos dados. O Mac passa a buscar todo dia, e as novidades aparecem no Painel, para você conferir.</li></ol></div></section>
    <section class="cartao"><header><h2>B3 · Área do Investidor</h2><span class="selo atencao">só empresas licenciadas</span></header><div class="texto"><p>A API oficial existe, mas é contratada por fintechs e instituições. A partir de janeiro de 2027, a B3 cobra um piso de R$ 500 por mês. Não compensa para uma pessoa.</p><p><b>Em vez disso:</b> baixe os extratos em Excel e importe. <a href="#/importar">Ver passo a passo</a></p><p class="mini"><a href="https://b3.com.br/pt_br/produtos-e-servicos/central-depositaria/canal-com-investidores/integracoes-da-area-do-investidor-apis/" target="_blank" rel="noopener noreferrer">Página da B3</a></p></div></section></div>`;
}
function instalar() {
  const jaE = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return html`<div class="pilha">${jaE ? nota(html`<p>O Prumo já está instalado neste aparelho.</p>`) : ''}<section class="cartao"><header><h2>No iPhone</h2></header><div class="texto"><ol><li>Abra este endereço no <b>Safari</b>.</li><li>Toque no menu ao lado do endereço (ou nos três pontos) e em <b>Compartilhar</b>. Em versões antigas do iOS, o botão Compartilhar já fica na barra.</li><li>Role a lista ou toque em <b>Ver Mais</b>, escolha <b>Adicionar à Tela de Início</b> e deixe <b>Abrir como app web</b> ligado.</li><li>Toque em <b>Adicionar</b>.</li><li>Abra o Prumo pelo ícone novo.</li></ol><p>Os dados do app instalado são separados dos do Safari. Instale primeiro e só depois importe ou sincronize.</p></div></section>
    <section class="cartao"><header><h2>No notebook</h2></header><div class="texto"><p>No Safari: <b>Arquivo › Adicionar ao Dock</b>. No Chrome: ícone de instalar, na barra de endereço.</p></div></section></div>`;
}
