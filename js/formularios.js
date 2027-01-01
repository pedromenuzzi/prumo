import { html, folha, campo, acoes, aviso, nota, ErroDeCampo, confirmar, icone as iconeDe } from './ui.js';
import { estado, mapa, lista, aplicar, salvar, excluir, gravarMercado, preferencias, demo } from './estado.js';
import { hoje, dataValida, somarDias } from './datas.js';
import * as f from './formato.js';
import { visao, contas } from './visao.js';
import { calcular, situacaoEm } from './motor/posicoes.js';
import { CLASSES, MERCADOS } from './motor/alocacao.js';
import { codigoNoMercado } from './importar/reconhecer.js';
import { ativoDoTesouro, lerTitulo } from './motor/tesouro.js';
import { buscarAtivos } from './fontes/twelvedata.js';
import { MOEDAS } from './fontes/bcb.js';
import { resolver } from './fontes/brapi.js';
import { cambioDoDia, aliquotaJcp, atualizar, listaDoTesouro } from './atualizar.js';

export const TIPOS_PROVENTO = { dividendo: 'Dividendo', jcp: 'JCP', rendimento: 'Rendimento de fundo', juros: 'Juros do Tesouro', amortizacao: 'Amortização', aluguel: 'Aluguel de ações', outro: 'Outro' };
export const TIPOS_EVENTO = { desdobramento: 'Desdobramento', grupamento: 'Grupamento', bonificacao: 'Bonificação', troca: 'Troca de código ou incorporação', descoberto: 'Venda a descoberto' };
export const TIPOS_CAIXA = { saldo: 'Saldo informado', aporte: 'Aporte', retirada: 'Retirada', rendimento: 'Rendimento do caixa', tarifa: 'Tarifa', cambio: 'Conversão de moeda' };

const pt = v => (v == null || !Number.isFinite(v) ? '' : String(+v.toPrecision(15)).replace('.', ','));
const catalogo = () => (demo() ? [] : estado.meta.catalogo?.itens ?? []);
export const noCatalogo = (mercado, ticker) => mercado === 'TD' ? (estado.meta.tesouro ? (estado.meta.tesouro.titulos.includes(ticker) ? { ticker } : null) : undefined) : (mercado !== 'B3' || !catalogo().length ? undefined : catalogo().find(x => x.ticker === ticker) ?? null);

const doCat = x => ({ id: `B3:${x.ticker}`, ticker: x.ticker, nome: x.nome, mercado: 'B3', classe: x.classe, moeda: 'BRL', setor: x.setor ?? undefined, pais: x.pais ?? undefined, isin: x.isin ?? undefined });
/** Cadastro de um ativo novo: dados do catálogo ou, sem ele, um palpite marcado para completar depois. */
export function novoAtivo(mercado, ticker, moeda) {
  if (mercado === 'TD') return ativoDoTesouro(lerTitulo(ticker));
  const c = noCatalogo(mercado, ticker);
  if (c) return doCat(c);
  const classe = mercado !== 'B3' ? 'acao_ext' : /11$/.test(ticker) ? 'fii' : /^[A-Z][A-Z0-9]{3}3[1-59]$/.test(ticker) ? 'bdr' : 'acao';
  return { id: `${mercado}:${ticker}`, ticker, nome: ticker, mercado, classe, moeda: moeda || (mercado === 'B3' ? 'BRL' : 'USD'), pais: mercado === 'EUA' ? 'Estados Unidos' : undefined, incompleto: true };
}

/** Lê e valida campos numéricos e datas de um formulário, juntando todos os erros de uma vez. */
function leitor(d) {
  const erros = {};
  return {
    erros,
    num(nome, { min = 0, zero = false, opcional = false, rotulo = 'Valor' } = {}) {
      const bruto = String(d[nome] ?? '').trim();
      if (!bruto) { if (!opcional) erros[nome] = `Preencha: ${rotulo.toLowerCase()}.`; return opcional ? undefined : null; }
      const v = f.lerNumero(bruto);
      if (v == null) erros[nome] = 'Digite um número, como 1.234,56.';
      else if (zero ? v < min : v <= min) erros[nome] = zero ? 'Não pode ser negativo.' : 'Precisa ser maior que zero.';
      return v;
    },
    data(nome, { futuro = false, opcional = false } = {}) {
      const v = d[nome];
      if (!v && opcional) return undefined;
      if (!dataValida(v)) erros[nome] = 'Escolha uma data válida.';
      else if (v < '1990-01-01') erros[nome] = 'Data antiga demais. Confira o ano.';
      else if (!futuro && v > hoje()) erros[nome] = 'A data está no futuro.';
      return v;
    },
    fim() { if (Object.keys(erros).length) throw new ErroDeCampo(erros); }
  };
}

// ——— Escolha de ativo ———
/** Busca sem escolher o mercado: primeiro o que você já tem, depois a lista da B3. `recado` explica quando a lista não pode ajudar. */
export function procurarAtivos(texto, limite = 12) {
  const q = f.semAcento(texto.trim()).toUpperCase(), bate = (t, nome) => t.startsWith(q) || (q.length > 2 && f.semAcento(nome ?? '').toUpperCase().includes(q)), antes = (a, b) => b.ticker.startsWith(q) - a.ticker.startsWith(q) || a.ticker.localeCompare(b.ticker);
  const meus = lista('ativo').filter(a => bate(a.ticker, a.nome)).sort(antes), daB3 = catalogo().filter(x => !mapa('ativo').has(`B3:${x.ticker}`) && bate(x.ticker, x.nome)).sort(antes).slice(0, limite).map(doCat);
  const achados = [...meus, ...daB3].slice(0, limite), codigo = /^[A-Z][A-Z0-9]{3}\d{1,2}$/.test(q), semLista = !catalogo().length && !demo();
  // Com o código inteiro dá para seguir mesmo sem a lista.
  if (!achados.length && codigo && semLista) return { achados: [novoAtivo('B3', q)], recado: 'A lista da B3 ainda não chegou a este aparelho. O nome e o preço vêm na próxima atualização.' };
  return { achados, recado: achados.length ? '' : demo() ? 'Na demonstração, a busca mostra só os ativos fictícios.' : semLista ? 'A lista da B3 ainda não chegou a este aparelho. Conecte-se à internet ou digite o código inteiro.' : 'Nada encontrado na B3. Confira o código ou o nome.' };
}
export const procurarFora = async texto => { const vistos = new Set(); return (await buscarAtivos(texto)).map(x => ({ ...x, id: `${x.mercado}:${x.ticker}` })).filter(x => !vistos.has(x.id) && vistos.add(x.id)).slice(0, 10); };
const seletorDeAtivo = (ativo, rotulo = 'Ativo') => html`
  <div class="par"><label class="campo"><span>Mercado</span><select name="mercado">${Object.entries(MERCADOS).map(([k, v]) => html`<option value="${k}" ${k === (ativo?.mercado ?? 'B3') ? html`selected` : ''}>${v}</option>`)}</select></label>
  <div class="campo busca"><label for="campo-ativo">${rotulo}</label><input id="campo-ativo" name="ativo" value="${ativo?.ticker ?? ''}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Código ou nome" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="sugestoes"><div class="sugestoes" id="sugestoes" role="listbox" hidden></div></div></div>
  <div data-ativo-info></div>`;

/** Liga o campo de ativo. Devolve uma função que resolve o ativo escolhido (existente ou novo) ou lança erro de campo. */
function ligarSeletor(form, inicial, aoMudar = () => {}) {
  let escolhido = inicial ?? null, temporizador, marcado = -1, opcoes = [];
  const entrada = form.elements.ativo, caixa = form.querySelector('.sugestoes'), info = form.querySelector('[data-ativo-info]'), mercado = form.elements.mercado;
  const abrir = sim => { caixa.hidden = !sim; entrada.setAttribute('aria-expanded', sim); entrada.removeAttribute('aria-activedescendant'); marcado = -1; };
  const mostrar = async () => {
    if (!escolhido) { info.replaceChildren(); return; }
    const novo = !mapa('ativo').has(escolhido.id);
    const alerta = novo && escolhido.desconhecido ? escolhido.mercado === 'TD' ? html`<p>${escolhido.nome} não está entre os títulos com preço hoje. Se já venceu, pode cadastrar assim mesmo.</p>` : html`<p>${escolhido.ticker} não está na lista atual de ativos da B3. Confira se digitou certo. Se ele mudou de código ou saiu da bolsa, dá para cadastrar assim mesmo.</p>` : '';
    info.innerHTML = novo ? html`${alerta ? nota(alerta, 'alerta') : ''}<div class="resumo"><b>${escolhido.ticker}</b> será cadastrado: ${escolhido.nome || 'sem nome'}<div class="par" style="margin-top:10px">${campo('Classe', 'novo_classe', { valor: escolhido.classe, opcoes: Object.entries(CLASSES) })}${campo('Moeda', 'novo_moeda', { valor: escolhido.moeda, opcoes: Object.entries(MOEDAS).map(([k, v]) => [k, `${k} · ${v}`]) })}</div></div>` : html`<p class="mini suave">${escolhido.nome} · ${CLASSES[escolhido.classe]}</p>`;
    form.elements.novo_moeda?.addEventListener('change', e => { escolhido.moeda = e.target.value; aoMudar(escolhido); });
    form.elements.novo_classe?.addEventListener('change', e => { escolhido.classe = e.target.value; });
    if (escolhido.desconhecido && mercado.value === 'B3' && navigator.onLine) {
      const alvo = escolhido; const r = await resolver(alvo.ticker).catch(() => null);
      if (r && escolhido === alvo) info.insertAdjacentHTML('beforeend', html`<p class="mini" style="margin-top:8px">A brapi informa que ${alvo.ticker} virou <b>${r.ticker}</b>${r.data ? ` em ${f.data(r.data)}` : ''}${r.proporcao ? `, na proporção de 1 para ${f.numero(r.proporcao, 6)}` : ''}. Cadastre a compra com o código antigo e depois registre o evento “Troca de código”.</p>`);
    }
  };
  const escolher = a => { escolhido = a; entrada.value = a.ticker; mercado.value = a.mercado; abrir(false); mostrar(); aoMudar(a); };
  const listar = l => { opcoes = l; caixa.innerHTML = l.length ? l.map((a, i) => html`<button type="button" role="option" id="sugestao-${i}" tabindex="-1" data-i="${i}"><b>${a.ticker}</b> <span class="mini suave">${a.bolsa ?? CLASSES[a.classe]}</span><small>${a.nome}</small></button>`).join('') : html`<p>Nada encontrado. Digite o código completo.</p>`; abrir(true); };
  const procurar = () => {
    const q = f.semAcento(entrada.value.trim()).toUpperCase(), m = mercado.value; if (!q) return abrir(false);
    const meus = lista('ativo').filter(a => a.mercado === m && (a.ticker.startsWith(q) || f.semAcento(a.nome ?? '').toUpperCase().includes(q)));
    if (m === 'B3') {
      const nomes = catalogo().filter(x => !mapa('ativo').has(`B3:${x.ticker}`) && (x.ticker.startsWith(q) || (q.length > 2 && f.semAcento(x.nome).toUpperCase().includes(q)))).sort((a, b) => b.ticker.startsWith(q) - a.ticker.startsWith(q) || a.ticker.localeCompare(b.ticker));
      listar([...meus, ...nomes.slice(0, 12).map(doCat)].slice(0, 12));
    } else if (m === 'TD') {
      const antes = entrada.value, mostrarTitulos = ts => listar(ts.map(lerTitulo).filter(t => f.semAcento(t.nome).toUpperCase().includes(q)).slice(0, 14).map(ativoDoTesouro));
      listaDoTesouro().then(ts => { if (entrada.value === antes && document.activeElement === entrada) mostrarTitulos(ts); }).catch(() => {});
    } else {
      listar(meus); clearTimeout(temporizador);
      if (q.length > 1 && !demo()) temporizador = setTimeout(async () => {
        const antes = entrada.value; let r = []; try { r = await buscarAtivos(q); } catch (e) { if (!meus.length) caixa.innerHTML = html`<p>${e.message} Digite o código e siga: você pode cadastrar à mão.</p>`; return; }
        if (entrada.value !== antes || document.activeElement !== entrada) return;
        const vistos = new Set(meus.map(a => a.ticker)); listar([...meus, ...r.filter(x => x.mercado === m && !vistos.has(x.ticker) && vistos.add(x.ticker)).map(x => ({ ...x, id: `${x.mercado}:${x.ticker}` }))].slice(0, 12));
      }, 350);
    }
  };
  const resolverTexto = () => {
    const m = mercado.value, t = codigoNoMercado(m, entrada.value);
    if (!t) { escolhido = null; return; }
    if (escolhido?.ticker === t && escolhido.mercado === m) return;
    escolhido = mapa('ativo').get(`${m}:${t}`) ?? { ...novoAtivo(m, t), desconhecido: noCatalogo(m, t) === null };
    entrada.value = t; mostrar(); aoMudar(escolhido);
  };
  entrada.addEventListener('input', () => { escolhido = null; info.replaceChildren(); procurar(); });
  entrada.addEventListener('blur', () => setTimeout(() => { if (!caixa.contains(document.activeElement)) { abrir(false); resolverTexto(); } }, 160));
  entrada.addEventListener('keydown', e => {
    if (caixa.hidden) return; const n = opcoes.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); marcado = (marcado + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; [...caixa.children].forEach((x, i) => x.setAttribute('aria-selected', i === marcado)); if (opcoes[marcado]) entrada.setAttribute('aria-activedescendant', `sugestao-${marcado}`); caixa.children[marcado]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter' && marcado >= 0) { e.preventDefault(); escolher(opcoes[marcado]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); abrir(false); }
    // Tab segue para o próximo campo: aceita a sugestão marcada, se houver, e o texto digitado é resolvido ao sair.
    else if (e.key === 'Tab') { const a = opcoes[marcado]; abrir(false); if (a) setTimeout(() => escolher(a)); }
  });
  caixa.addEventListener('pointerdown', e => e.preventDefault());
  caixa.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) escolher(opcoes[+b.dataset.i]); });
  mercado.addEventListener('change', () => { escolhido = null; entrada.value = ''; info.replaceChildren(); entrada.focus(); });
  if (escolhido) mostrar();
  return {
    atual: () => { resolverTexto(); return escolhido; },
    exigir(erros) {
      resolverTexto();
      if (!escolhido) { erros.ativo = mercado.value === 'TD' ? 'Escolha um título da lista, como Tesouro Selic 2031.' : 'Informe o código do ativo.'; return null; }
      if (escolhido.mercado === 'B3' && !/^[A-Z][A-Z0-9]{3}\d{1,2}$/.test(escolhido.ticker)) { erros.ativo = 'Código fora do padrão da B3, como PETR4 ou HGLG11.'; return null; }
      if (escolhido.mercado !== 'TD' && !/^[A-Z0-9.\-/]{1,12}$/.test(escolhido.ticker)) { erros.ativo = 'Código inválido.'; return null; }
      const { desconhecido, bolsa, tipo, ...a } = escolhido; return a;
    }
  };
}
const salvarAtivoSeNovo = a => (mapa('ativo').has(a.id) ? [] : [['ativo', a]]);
const listaDeContas = () => html`<datalist id="contas">${contas().map(c => html`<option value="${c}">`)}</datalist>`;
const campoConta = v => html`${campo('Corretora', 'conta', { valor: v ?? ultimaConta(), atributos: 'list="contas" placeholder="Ex.: Inter"' })}${listaDeContas()}`;
const ultimaConta = () => lista('operacao').sort((a, b) => (b.criadoEm ?? '').localeCompare(a.criadoEm ?? ''))[0]?.conta ?? '';
const depoisDeGravar = () => { if (!demo()) atualizar({ manual: true }).catch(() => {}); };

// ——— Compra e venda ———
acoes.operacao = ({ id, ativo: ativoId, tipo, quantidade }) => {
  const op = id ? mapa('operacao').get(id) : null, ativo = mapa('ativo').get(op?.ativoId ?? ativoId);
  let sel, cambioTocado = Boolean(op?.cambio);
  folha({
    titulo: op ? 'Editar operação' : 'Nova operação', excluir: op && 'Excluir',
    corpo: html`<div class="segmentos" role="group" aria-label="Tipo">${[['compra', 'Compra'], ['venda', 'Venda']].map(([v, t]) => html`<button type="button" data-tipo="${v}" aria-pressed="${String(v === (op?.tipo ?? tipo ?? 'compra'))}">${t}</button>`)}</div><input type="hidden" name="tipo" value="${op?.tipo ?? tipo ?? 'compra'}">
      ${seletorDeAtivo(ativo)}
      <div class="par">${campo('Data do negócio', 'data', { tipo: 'date', valor: op?.data ?? hoje(), atributos: `max="${hoje()}"` })}${campo('Quantidade', 'quantidade', { tipo: 'decimal', valor: pt(op?.quantidade ?? quantidade) })}</div>
      <div class="par">${campo('Preço unitário', 'preco', { tipo: 'decimal', valor: pt(op?.preco) })}${campo('Taxas e corretagem', 'taxas', { tipo: 'decimal', valor: pt(op?.taxas || null), atributos: 'placeholder="0,00"' })}</div>
      <div data-cambio hidden>${campo('Câmbio da operação (R$)', 'cambio', { tipo: 'decimal', valor: pt(op?.cambio), dica: 'Use o câmbio que você pagou. Em branco, vale a PTAX de venda do Banco Central na data.' })}</div>
      ${campoConta(op?.conta)}${campo('Observação', 'nota', { valor: op?.nota ?? '' })}
      <p class="resumo" data-resumo aria-live="polite"></p>`,
    aoAbrir(form) {
      const resumir = () => {
        const a = sel.atualSemLer(), q = f.lerNumero(form.elements.quantidade.value), p = f.lerNumero(form.elements.preco.value), t = f.lerNumero(form.elements.taxas.value) ?? 0, cod = a?.moeda ?? 'BRL', compra = form.elements.tipo.value === 'compra';
        form.querySelector('[data-cambio]').hidden = cod === 'BRL';
        const partes = q > 0 && p > 0 ? [`${compra ? 'Custo total' : 'Valor líquido'}: ${f.moeda(q * p + (compra ? t : -t), cod)}.`] : ['Preencha quantidade e preço para ver o total.'];
        const e = a && visao({}).calc.get(a.id); if (e?.q > 0) partes.push(`Hoje você tem ${f.quantidade(e.q)} a ${f.preco(e.pm, cod)} de preço médio.`);
        form.querySelector('[data-resumo]').textContent = partes.join(' ');
      };
      const sugerirCambio = async () => {
        const a = sel.atualSemLer(), d = form.elements.data.value; if (!a || a.moeda === 'BRL' || cambioTocado || !dataValida(d)) return;
        const c = await cambioDoDia(a.moeda, d).catch(() => null);
        if (c && !cambioTocado) form.elements.cambio.placeholder = `${f.numero(c.valor, 4, 4)} (PTAX de ${f.data(c.data)})`;
      };
      sel = ligarSeletor(form, ativo, a => { ultimo = a; resumir(); sugerirCambio(); }); let ultimo = ativo ?? null; sel.atualSemLer = () => ultimo;
      form.elements.cambio.addEventListener('input', () => { cambioTocado = true; });
      form.elements.data.addEventListener('change', sugerirCambio);
      form.addEventListener('input', resumir);
      form.querySelectorAll('[data-tipo]').forEach(b => { b.onclick = () => { form.elements.tipo.value = b.dataset.tipo; form.querySelectorAll('[data-tipo]').forEach(x => x.setAttribute('aria-pressed', x === b)); resumir(); }; });
      resumir(); sugerirCambio(); if (!ativo) form.elements.ativo.focus();
    },
    async aoSalvar(d) {
      const l = leitor(d), a = sel.exigir(l.erros);
      const r = { ...op, tipo: d.tipo, data: l.data('data'), quantidade: l.num('quantidade', { rotulo: 'Quantidade' }), preco: l.num('preco', { rotulo: 'Preço', zero: d.tipo === 'compra' }), taxas: l.num('taxas', { opcional: true, zero: true }) ?? 0, cambio: a && a.moeda !== 'BRL' ? l.num('cambio', { opcional: true }) : undefined, conta: d.conta.trim(), nota: d.nota.trim() || undefined };
      l.fim(); r.ativoId = a.id;
      if (!op) r.origem = { tipo: 'manual' };
      const falta = faltaSaldo(r, op?.id);
      if (falta) throw new ErroDeCampo({ quantidade: falta });
      const igual = lista('operacao').find(o => o.id !== op?.id && o.ativoId === r.ativoId && o.tipo === r.tipo && o.data === r.data && Math.abs(o.quantidade - r.quantidade) < 1e-8 && Math.abs(o.preco - r.preco) < 1e-4);
      if (igual && !(await confirmar({ titulo: 'Operação repetida?', texto: `Já existe uma ${r.tipo} idêntica de ${a.ticker} em ${f.data(r.data)}. Se foram dois negócios iguais, pode gravar.`, sim: 'Gravar mesmo assim', perigo: false }))) return false;
      await aplicar({ salvar: [...salvarAtivoSeNovo(a), ['operacao', r]] });
      aviso(op ? 'Operação atualizada.' : `${r.tipo === 'compra' ? 'Compra' : 'Venda'} de ${a.ticker} registrada.`); depoisDeGravar();
    },
    aoExcluir: () => apagar('operacao', op, 'esta operação')
  });
};
/** Confere se a venda cabe na posição e se nenhuma venda posterior fica sem saldo. */
function faltaSaldo(r, idEditado) {
  const operacoes = [...lista('operacao').filter(o => o.id !== idEditado), { ...r, id: r.id ?? 'nova', criadoEm: '9' }], ativos = new Map(mapa('ativo'));
  if (!ativos.has(r.ativoId)) ativos.set(r.ativoId, { id: r.ativoId, moeda: 'BRL', ticker: '' });
  const alerta = ops => calcular({ ativos, operacoes: ops, eventos: lista('evento') }).get(r.ativoId)?.alertas.filter(x => x.tipo === 'venda') ?? [];
  const antes = new Set(alerta(lista('operacao')).map(x => x.id)), novos = alerta(operacoes).filter(x => !antes.has(x.id) || x.id === (r.id ?? 'nova'));
  if (!novos.length) return null;
  return novos.some(x => x.id === (r.id ?? 'nova')) ? novos.find(x => x.id === (r.id ?? 'nova')).texto.replace(' Falta registrar uma compra ou um evento anterior; o excedente ficou fora do cálculo.', ' Registre antes a compra que falta. Se foi venda a descoberto, registre o evento “Venda a descoberto” na mesma data.') : `Com esta mudança, uma venda posterior ficaria sem saldo. ${novos[0].texto}`;
}
async function apagar(tipo, r, nome) {
  if (!(await confirmar({ titulo: 'Excluir?', texto: `Excluir ${nome}? As posições e a rentabilidade serão recalculadas.`, sim: 'Excluir' }))) return false;
  await excluir(tipo, r.id);
  aviso('Excluído.', { rotulo: 'Desfazer', acao: () => salvar(tipo, r) });
}

// ——— Eventos corporativos ———
const doExtrato = ev => ev?.origem?.formato === 'B3 · Movimentação' && ['desdobramento', 'grupamento', 'bonificacao'].includes(ev.tipo);
/** Veio do extrato da B3 com o dia do crédito, e ninguém confirmou a data ex. */
export const semDataEx = ev => doExtrato(ev) && !ev.exConferida;
acoes.evento = ({ id, ativo: ativoId }) => {
  const ev = id ? mapa('evento').get(id) : null, meus = visao({}).estados.map(e => e.ativo).sort((a, b) => a.ticker.localeCompare(b.ticker));
  if (!meus.length) return aviso('Cadastre primeiro uma compra do ativo.', { erro: true });
  const t0 = ev?.tipo ?? 'desdobramento'; let sel;
  folha({
    titulo: ev ? 'Editar evento' : 'Novo evento corporativo', excluir: ev && 'Excluir',
    corpo: html`${campo('Ativo', 'origem', { valor: ev?.ativoId ?? ativoId, opcoes: meus.map(a => [a.id, a.ticker]) })}
      ${campo('Tipo', 'tipo', { valor: t0, opcoes: Object.entries(TIPOS_EVENTO) })}
      ${campo('Data ex', 'data', { tipo: 'date', valor: ev?.data ?? hoje(), dica: 'Primeiro dia em que o papel já negocia com a mudança.' })}
      <div data-de="proporcao" class="par">${campo('De', 'de', { tipo: 'decimal', valor: pt(ev?.de ?? 1) })}${campo('Para', 'para', { tipo: 'decimal', valor: pt(ev?.para ?? 2) })}</div>
      <div data-de="bonificacao" class="par">${campo('Percentual (%)', 'percentual', { tipo: 'decimal', valor: pt(ev?.percentual) })}${campo('Custo atribuído por ação', 'custoUnitario', { tipo: 'decimal', valor: pt(ev?.custoUnitario), dica: 'Está no aviso da empresa.' })}</div>
      <div data-de="troca">${seletorDeAtivo(mapa('ativo').get(ev?.destinoId), 'Novo código')}</div>
      <p class="resumo" data-resumo aria-live="polite"></p>`,
    aoAbrir(form) {
      sel = ligarSeletor(form, mapa('ativo').get(ev?.destinoId));
      const rever = () => {
        const t = form.elements.tipo.value, a = mapa('ativo').get(form.elements.origem.value), n = k => f.lerNumero(form.elements[k].value), e = visao({}).calc.get(a.id);
        form.querySelector('[data-de=proporcao]').hidden = t === 'bonificacao' || t === 'descoberto'; form.querySelector('[data-de=bonificacao]').hidden = t !== 'bonificacao'; form.querySelector('[data-de=troca]').hidden = t !== 'troca';
        if (t === 'descoberto') { form.querySelector('[data-resumo]').textContent = `A partir dessa data, você pode vender ${a.ticker} sem ter saldo. A posição fica negativa até a recompra.`; return; }
        const q = e && dataValida(form.elements.data.value) ? situacaoEm(e, somarDias(form.elements.data.value, -1)).q : 0, novo = t === 'bonificacao' ? q * (1 + (n('percentual') ?? 0) / 100) : q * n('para') / n('de');
        form.querySelector('[data-resumo]').textContent = !q ? `Você não tinha ${a.ticker} na véspera dessa data: o evento não terá efeito.` : Number.isFinite(novo) ? `${f.quantidade(q)} ${a.ticker} viram ${f.quantidade(novo)}.${novo % 1 && a.mercado === 'B3' ? ' A fração é vendida em leilão: registre depois uma venda com o valor recebido.' : ''}` : '';
      };
      form.addEventListener('input', rever); form.addEventListener('change', rever);
      form.elements.tipo.addEventListener('change', () => { if (!ev) { const [a, b] = form.elements.tipo.value === 'grupamento' ? ['10', '1'] : form.elements.tipo.value === 'troca' ? ['1', '1'] : ['1', '2']; form.elements.de.value = a; form.elements.para.value = b; rever(); } });
      rever();
    },
    async aoSalvar(d) {
      const l = leitor(d), r = { id: ev?.id, tipo: d.tipo, ativoId: d.origem, data: l.data('data'), origem: ev?.origem ?? { tipo: 'manual' }, externoId: ev?.externoId }; let novo = [];
      // Quem salva o formulário conferiu a data ex. O dia do crédito fica guardado para o mesmo extrato não entrar de novo.
      if (ev?.creditadoEm || doExtrato(ev)) Object.assign(r, { creditadoEm: ev.creditadoEm ?? ev.data, exConferida: true });
      if (d.tipo === 'bonificacao') Object.assign(r, { percentual: l.num('percentual', { rotulo: 'Percentual' }), custoUnitario: l.num('custoUnitario', { opcional: true, zero: true }) ?? 0 });
      else if (d.tipo !== 'descoberto') Object.assign(r, { de: l.num('de'), para: l.num('para') });
      if (d.tipo === 'desdobramento' && r.para <= r.de) l.erros.para = 'No desdobramento a quantidade aumenta. Para diminuir, use grupamento.';
      if (d.tipo === 'grupamento' && r.para >= r.de) l.erros.para = 'No grupamento a quantidade diminui. Para aumentar, use desdobramento.';
      if (d.tipo === 'troca') { const a = sel.exigir(l.erros); if (a?.id === d.origem) l.erros.ativo = 'Escolha um código diferente do atual.'; if (a) { r.destinoId = a.id; novo = salvarAtivoSeNovo(a); if (a.moeda !== mapa('ativo').get(d.origem).moeda) l.erros.ativo = 'A troca precisa ser entre ativos da mesma moeda.'; } }
      l.fim(); await aplicar({ salvar: [...novo, ['evento', r]] }); aviso('Evento gravado.'); depoisDeGravar();
    },
    aoExcluir: () => apagar('evento', ev, 'este evento')
  });
};

// ——— Proventos ———
acoes.provento = ({ id, ativo: ativoId }) => {
  const p = id ? mapa('provento').get(id) : null, ativo = mapa('ativo').get(p?.ativoId ?? ativoId); let sel;
  folha({
    titulo: p ? 'Editar provento' : 'Novo provento', excluir: p && 'Excluir',
    corpo: html`${seletorDeAtivo(ativo)}
      <div class="par">${campo('Tipo', 'tipo', { valor: p?.tipo ?? (ativo?.classe === 'fii' ? 'rendimento' : 'dividendo'), opcoes: Object.entries(TIPOS_PROVENTO) })}${campo('Situação', 'status', { valor: p?.status ?? 'recebido', opcoes: [['recebido', 'Recebido'], ['anunciado', 'Anunciado pela empresa'], ['estimado', 'Estimativa minha']] })}</div>
      <div class="par">${campo('Data do pagamento', 'dataPagamento', { tipo: 'date', valor: p?.dataPagamento ?? hoje() })}${campo('Data-com (opcional)', 'dataCom', { tipo: 'date', valor: p?.dataCom ?? '' })}</div>
      <div class="par">${campo('Valor bruto total', 'valorBruto', { tipo: 'decimal', valor: pt(p?.valorBruto) })}${campo('Imposto retido', 'imposto', { tipo: 'decimal', valor: pt(p?.imposto || null), atributos: 'placeholder="0,00"' })}</div>
      <div data-cambio hidden>${campo('Câmbio do recebimento (R$)', 'cambio', { tipo: 'decimal', valor: pt(p?.cambio), dica: 'Em branco, vale a PTAX de venda da data.' })}</div>
      <div data-fonte hidden>${campo('De onde vem a estimativa', 'fonte', { valor: p?.fonte ?? '', dica: 'Obrigatório: a estimativa aparece sempre com esta origem.' })}</div>
      ${campoConta(p?.conta)}<p class="resumo" data-resumo aria-live="polite"></p>`,
    aoAbrir(form) {
      let atual = ativo; const v = k => form.elements[k].value;
      const rever = () => {
        const cod = atual?.moeda ?? 'BRL', b = f.lerNumero(v('valorBruto')), i = f.lerNumero(v('imposto')) ?? 0;
        form.querySelector('[data-cambio]').hidden = cod === 'BRL'; form.querySelector('[data-fonte]').hidden = v('status') !== 'estimado';
        const jcp = v('tipo') === 'jcp' && b > 0 && !v('imposto') ? ` Em JCP o IR na fonte é de ${f.pct(aliquotaJcp(v('dataPagamento')), { casas: 1 })}: seriam ${f.moeda(b * aliquotaJcp(v('dataPagamento')), cod)}.` : '';
        form.querySelector('[data-resumo]').textContent = b > 0 ? `Líquido: ${f.moeda(b - i, cod)}.${jcp}${v('tipo') === 'amortizacao' ? ' Amortização devolve capital: reduz o preço médio e não conta como renda.' : ''}` : 'Informe o valor bruto para ver o líquido.';
      };
      sel = ligarSeletor(form, ativo, a => { atual = a; rever(); });
      form.addEventListener('input', rever); form.addEventListener('change', rever); rever();
    },
    async aoSalvar(d) {
      const l = leitor(d), a = sel.exigir(l.erros), futuro = d.status !== 'recebido';
      const r = { ...p, tipo: d.tipo, status: d.status, dataPagamento: l.data('dataPagamento', { futuro }), dataCom: l.data('dataCom', { opcional: true, futuro }), valorBruto: l.num('valorBruto', { rotulo: 'Valor bruto' }), imposto: l.num('imposto', { opcional: true, zero: true }) ?? 0, cambio: a && a.moeda !== 'BRL' ? l.num('cambio', { opcional: true }) : undefined, fonte: d.status === 'estimado' ? d.fonte.trim() : p?.fonte, conta: d.conta.trim() };
      if (r.imposto >= r.valorBruto && r.valorBruto > 0) l.erros.imposto = 'O imposto não pode ser maior que o valor bruto.';
      if (d.status === 'estimado' && !r.fonte) l.erros.fonte = 'Diga de onde vem a estimativa.';
      if (r.dataCom > r.dataPagamento) l.erros.dataCom = 'A data-com vem antes do pagamento.';
      l.fim(); r.ativoId = a.id; r.origem ??= { tipo: 'manual' };
      await aplicar({ salvar: [...salvarAtivoSeNovo(a), ['provento', r]] }); aviso('Provento gravado.'); depoisDeGravar();
    },
    aoExcluir: () => apagar('provento', p, 'este provento')
  });
};
acoes.confirmarProvento = async ({ id }) => {
  const p = mapa('provento').get(id);
  if (p.dataPagamento > hoje()) return aviso(`O pagamento está previsto para ${f.data(p.dataPagamento)}.`, { erro: true });
  await salvar('provento', { ...p, status: 'recebido' });
  aviso('Marcado como recebido.', { rotulo: 'Desfazer', acao: () => salvar('provento', p) });
};

// ——— Caixa ———
acoes.caixa = ({ id }) => {
  const c = id ? mapa('caixa').get(id) : null, controlado = preferencias().modoCaixa === 'controlado';
  const tipos = Object.entries(TIPOS_CAIXA).filter(([t]) => (c ? true : controlado ? t !== 'saldo' : t === 'saldo'));
  const moedas = Object.keys(MOEDAS).map(k => [k, k]);
  folha({
    titulo: c ? 'Editar caixa' : controlado ? 'Movimento de caixa' : 'Informar saldo em caixa', excluir: c && 'Excluir',
    corpo: html`${tipos.length > 1 ? campo('Tipo', 'tipo', { valor: c?.tipo ?? tipos[0][0], opcoes: tipos }) : html`<input type="hidden" name="tipo" value="${tipos[0][0]}">`}
      <div class="par">${campo('Data', 'data', { tipo: 'date', valor: c?.data ?? hoje() })}${campo('Moeda', 'moeda', { valor: c?.moeda ?? 'BRL', opcoes: moedas })}</div>
      ${campo('Valor', 'valor', { tipo: 'decimal', valor: pt(c?.valor) })}
      <div class="par" data-destino hidden>${campo('Moeda recebida', 'moedaDestino', { valor: c?.moedaDestino ?? 'USD', opcoes: moedas })}${campo('Valor recebido', 'valorDestino', { tipo: 'decimal', valor: pt(c?.valorDestino) })}</div>
      ${campoConta(c?.conta)}${controlado ? '' : html`<p class="mini suave">O saldo informado entra no patrimônio e na alocação, mas não na rentabilidade.</p>`}`,
    aoAbrir(form) { const ver = () => { form.querySelector('[data-destino]').hidden = form.elements.tipo.value !== 'cambio'; }; form.addEventListener('change', ver); ver(); },
    async aoSalvar(d) {
      const l = leitor(d), r = { ...c, tipo: d.tipo, data: l.data('data'), moeda: d.moeda, valor: l.num('valor', { zero: d.tipo === 'saldo' }), conta: d.conta.trim(), moedaDestino: undefined, valorDestino: undefined };
      if (d.tipo === 'cambio') { r.moedaDestino = d.moedaDestino; r.valorDestino = l.num('valorDestino'); if (d.moeda === d.moedaDestino) l.erros.moedaDestino = 'Escolha moedas diferentes.'; }
      l.fim(); await salvar('caixa', r); aviso('Caixa atualizado.'); depoisDeGravar();
    },
    aoExcluir: () => apagar('caixa', c, 'este lançamento de caixa')
  });
};

// ——— Cadastro do ativo e preço informado ———
acoes.editarAtivo = ({ id }) => {
  const a = mapa('ativo').get(id), usos = t => [...new Set(lista('ativo').map(x => x[t]).filter(Boolean))].sort();
  folha({
    titulo: `Editar ${a.ticker}`,
    corpo: html`${campo('Nome', 'nome', { valor: a.nome })}<div class="par">${campo('Classe', 'classe', { valor: a.classe, opcoes: Object.entries(CLASSES) })}${campo('Moeda', 'moeda', { valor: a.moeda, opcoes: Object.keys(MOEDAS).map(k => [k, k]) })}</div>
      <div class="par">${campo('Setor', 'setor', { valor: a.setor ?? '', atributos: 'list="setores"' })}${campo('País', 'pais', { valor: a.pais ?? '', atributos: 'list="paises"', dica: 'Onde o dinheiro está de fato exposto.' })}</div>
      <datalist id="setores">${usos('setor').map(x => html`<option value="${x}">`)}</datalist><datalist id="paises">${['Brasil', 'Estados Unidos', ...usos('pais')].map(x => html`<option value="${x}">`)}</datalist>`,
    async aoSalvar(d) {
      if (d.moeda !== a.moeda && lista('operacao').some(o => o.ativoId === id) && !(await confirmar({ titulo: 'Trocar a moeda?', texto: `Os preços já registrados de ${a.ticker} passarão a ser lidos em ${d.moeda}.`, sim: 'Trocar' }))) return false;
      await salvar('ativo', { ...a, nome: d.nome.trim() || a.ticker, classe: d.classe, moeda: d.moeda, setor: d.setor.trim() || undefined, pais: d.pais.trim() || undefined, incompleto: undefined }); aviso('Cadastro atualizado.');
    }
  });
};
acoes.informarPreco = ({ id }) => {
  const a = mapa('ativo').get(id);
  folha({
    titulo: `Informar preço de ${a.ticker}`,
    corpo: html`<p class="suave mini">Fica marcado como “informada por você” e vale como fechamento da data escolhida.</p><div class="par">${campo('Data', 'data', { tipo: 'date', valor: hoje() })}${campo(`Preço em ${a.moeda}`, 'preco', { tipo: 'decimal' })}</div>`,
    async aoSalvar(d) { const l = leitor(d), data = l.data('data'), preco = l.num('preco', { rotulo: 'Preço' }); l.fim(); await gravarMercado({ series: { [id]: { [data]: [preco, 'manual', 0] } } }); aviso('Preço gravado.'); }
  });
};
acoes.novo = () => {
  const itens = [['operacao', 'Compra ou venda', 'operacoes'], ['provento', 'Provento', 'proventos'], ['evento', 'Desdobramento, bonificação ou troca', 'girar'], ['caixa', preferencias().modoCaixa === 'controlado' ? 'Aporte, retirada ou outro caixa' : 'Saldo em caixa', 'carteira']];
  const { fechar, form } = folha({ titulo: 'Registrar', corpo: html`<div class="lista-nav">${itens.map(([k, t, i]) => html`<a href="#" data-abrir="${k}">${iconeDe(i)}<span class="cresce">${t}</span></a>`)}<a href="#/importar">${iconeDe('importar')}<span class="cresce">Importar planilha</span></a></div>` });
  form.addEventListener('click', e => { const el = e.target.closest('a'); if (!el) return; fechar(); if (el.dataset.abrir) { e.preventDefault(); acoes[el.dataset.abrir]({}); } });
};
