// Peças de interface. O modelo `html` escapa tudo por padrão: textos de planilhas e de APIs nunca viram marcação.
class Seguro { constructor(t) { this.t = t; } toString() { return this.t; } }
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const parte = v => (v == null || v === false || v === true ? '' : v instanceof Seguro ? v.t : Array.isArray(v) ? v.map(parte).join('') : esc(v));
export const html = (s, ...v) => new Seguro(s.reduce((t, x, i) => t + x + (i < v.length ? parte(v[i]) : ''), ''));

const P = {
  aportes: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 12h.01', lupa: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.300 15.300 20 20', mundo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', copiar: 'M9 9h10v11H9zM15 9V4H5v11h4',
  painel: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 4v3h6V4z', carteira: 'M4 7h16v12H4zM8 7V5h8v2M4 12h16', operacoes: 'M7 4v14m0 0-3-3m3 3 3-3M17 20V6m0 0-3 3m3-3 3 3', rentabilidade: 'M4 19h16M5 15l4-5 4 3 6-8M15 5h4v4',
  proventos: 'M12 3v18M16.5 7.5C16 6 14.300 5.500 12 5.500c-2.500 0-4.500 1-4.500 3s2 2.800 4.500 3.300 4.700 1.300 4.700 3.500-2.200 3.200-4.700 3.200-4.500-.8-5-2.500', mais: 'M4 7h16M4 12h16M4 17h16', importar: 'M12 4v11m0 0-4-4m4 4 4-4M5 20h14', ajustes: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4', metodos: 'M9.500 9a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .9-1 1.700M12 16.500h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  menu: 'M4 5h16v14H4zM9.500 5v14', filtro: 'M4 6h16M7 12h10M10 18h4', soma: 'M12 5v14M5 12h14', girar: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6', voltar: 'M15 5l-7 7 7 7', fechar: 'M6 6l12 12M18 6 6 18', info: 'M12 11v5M12 8h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', alerta: 'M12 9v4M12 16.500h.01M10.500 4.500 3 18a1.700 1.700 0 0 0 1.500 2.500h15A1.700 1.700 0 0 0 21 18L13.500 4.500a1.700 1.700 0 0 0-3 0z', seta: 'M9 5l7 7-7 7', nuvem: 'M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.500 1.500A3.300 3.300 0 0 1 17.500 18z', celular: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2', editar: 'M5 19h3L19 8l-3-3L5 16z', disco: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', tomada: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4'
};
export const icone = n => html`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;

/** Ações disparadas por data-acao="nome". Cada tela registra as suas. */
export const acoes = {};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-acao]');
  if (!el || el.disabled || el.matches('select, input')) return;
  e.preventDefault(); executar(el);
});
document.addEventListener('change', e => { if (e.target.matches('select[data-acao], input[data-acao]')) executar(e.target); });
async function executar(el) {
  try { await acoes[el.dataset.acao]?.(el.dataset, el); } catch (erro) { console.error(erro); falhar(erro, el.closest('dialog')); }
}
/** O aviso do rodapé fica atrás de uma folha aberta: o erro do que você fez nela aparece dentro dela. */
function falhar(erro, d) {
  const texto = erro.message || 'Algo deu errado.', lugar = d?.open && d.querySelector('.erro-da-folha');
  if (lugar) lugar.textContent = texto; else aviso(texto, { erro: true });
}

export function aviso(texto, { erro = false, acao, rotulo } = {}) {
  const el = document.createElement('div');
  el.className = `aviso${erro ? ' erro' : ''}`; el.append(Object.assign(document.createElement('span'), { textContent: texto }));
  if (acao) { const b = Object.assign(document.createElement('button'), { textContent: rotulo, onclick: () => { el.remove(); acao(); } }); el.append(b); }
  document.getElementById('avisos').append(el);
  setTimeout(() => el.remove(), acao || erro ? 9000 : 4500);
}

/** No celular, a folha fecha puxando o cabeçalho para baixo. `sair` devolve false quando ela precisa perguntar antes. */
function arrastarParaFechar(d, fechar, sair) {
  const cab = d.querySelector('header'); let y0 = null, dy = 0, t0 = 0;
  cab.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' || e.target.closest('button') || innerWidth >= 760) return; y0 = e.clientY; dy = 0; t0 = e.timeStamp; cab.setPointerCapture(e.pointerId); d.style.transition = 'none'; });
  cab.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); d.style.transform = `translateY(${dy}px)`; });
  const soltar = e => {
    if (y0 == null) return; const rapido = dy > 30 && dy / Math.max(1, e.timeStamp - t0) > 0.5; y0 = null; d.style.transition = 'transform .22s cubic-bezier(.22,.8,.24,1)';
    if (e.type !== 'pointercancel' && (dy > 110 || rapido) && sair()) { d.style.transform = 'translateY(100%)'; setTimeout(fechar, 190); } else d.style.transform = '';
  };
  cab.addEventListener('pointerup', soltar); cab.addEventListener('pointercancel', soltar);
}
// O teclado do iPhone cobre a página em vez de encolhê-la. Com ele aberto, a folha se prende à parte que continua visível:
// `offsetTop` é o quanto o iPhone empurrou a página, e o CSS mede o resto a partir do topo, que é o único lado confiável.
const visor = globalThis.visualViewport;
function medirTeclado() {
  const r = document.documentElement, campo = document.activeElement, aberto = visor.scale < 1.05 && r.clientHeight - visor.height > 150 && Boolean(campo?.closest('dialog .miolo'));
  r.style.setProperty('--visivel-topo', `${Math.max(0, visor.offsetTop)}px`); r.style.setProperty('--visivel-altura', `${visor.height}px`);
  r.classList.toggle('com-teclado', aberto); r.classList.toggle('pouca-altura', aberto && visor.height < 330 && visor.height >= 150); r.classList.toggle('so-o-campo', aberto && visor.height < 150);
  if (!aberto) return;
  // O campo em uso fica à vista; com pouca altura, sobe todo, para sobrar espaço às sugestões.
  const miolo = campo.closest('.miolo'), c = (campo.closest('.campo') ?? campo).getBoundingClientRect(), m = miolo.getBoundingClientRect();
  if (r.classList.contains('so-o-campo')) miolo.scrollTop += c.top - m.top; else if (r.classList.contains('pouca-altura') && campo.id === 'campo-ativo') miolo.scrollTop += campo.getBoundingClientRect().top - m.top - 4;
  else if (c.bottom > m.bottom - 6) miolo.scrollTop += c.bottom - m.bottom + 10; else if (c.top < m.top) miolo.scrollTop -= m.top - c.top + 6;
}
if (visor) { visor.addEventListener('resize', medirTeclado); visor.addEventListener('scroll', medirTeclado); document.addEventListener('focusin', () => requestAnimationFrame(medirTeclado)); document.addEventListener('focusout', () => requestAnimationFrame(medirTeclado)); }
/** Abre uma folha com formulário. aoSalvar(dados, form) pode lançar ErroDeCampo; devolver false mantém aberta. `voltar` é o texto de um segundo botão, que só fecha; `perguntar: false` deixa sair sem confirmar. */
export function folha({ titulo, corpo, salvar = 'Salvar', aoSalvar, excluir, voltar, perguntar = Boolean(aoSalvar), aoAbrir, aoExcluir }) {
  const d = document.createElement('dialog');
  d.innerHTML = html`<form novalidate aria-label="${titulo}"><header><h2>${titulo}</h2><button type="button" class="redondo" data-fechar aria-label="Fechar">${icone('fechar')}</button></header>
    <div class="miolo">${corpo}</div><p class="erro-da-folha" role="alert"></p>
    ${aoSalvar || excluir ? html`<footer>${excluir ? html`<button type="button" class="botao perigo" data-excluir>${excluir}</button>` : ''}${voltar ? html`<button type="button" class="botao" data-voltar>${voltar}</button>` : ''}${aoSalvar ? html`<button class="botao primario">${salvar}</button>` : ''}</footer>` : ''}</form>`;
  document.body.append(d);
  const form = d.querySelector('form'), fechar = () => d.close();
  d.addEventListener('close', () => d.remove());
  // Toque fora, Esc e arrasto saem sem querer: se algo foi preenchido, perguntam antes. O X fecha direto.
  const conteudo = () => JSON.stringify([...new FormData(form)]); let inicial = null, perguntando = false;
  const sair = () => {
    if (!perguntar || inicial == null || conteudo() === inicial) return true;
    if (!perguntando) { perguntando = true; confirmar({ titulo: 'Descartar o que você preencheu?', texto: 'O que está nesta folha ainda não foi salvo.', sim: 'Descartar', nao: 'Voltar' }).then(sim => { perguntando = false; if (sim) fechar(); }); }
    return false;
  };
  d.querySelector('[data-fechar]').onclick = fechar; if (voltar) d.querySelector('[data-voltar]').onclick = fechar;
  d.addEventListener('pointerdown', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if ((e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) && sair()) fechar(); } });
  d.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented && !sair()) e.preventDefault(); });
  d.addEventListener('cancel', e => { if (e.target === d && !sair()) e.preventDefault(); });
  if (excluir) d.querySelector('[data-excluir]').onclick = async () => { try { if (await aoExcluir() !== false) fechar(); } catch (erro) { console.error(erro); falhar(erro, d); } };
  form.addEventListener('submit', async e => {
    e.preventDefault(); limparErros(form);
    const b = form.querySelector('footer .primario'); if (!b || b.disabled) return;
    b.disabled = true;
    try { if (await aoSalvar(Object.fromEntries(new FormData(form)), form) !== false) fechar(); }
    catch (erro) { if (erro instanceof ErroDeCampo) mostrarErros(form, erro.campos); else { console.error(erro); falhar(erro, d); } }
    finally { b.disabled = false; }
  });
  arrastarParaFechar(d, fechar, sair); d.showModal(); aoAbrir?.(form, fechar); inicial = conteudo();
  return { fechar, form };
}
export class ErroDeCampo extends Error { constructor(campos) { super('Confira os campos destacados.'); this.campos = campos; } }
function limparErros(form) { form.querySelector('.erro-da-folha').textContent = ''; form.querySelectorAll('.erro-campo').forEach(x => x.remove()); form.querySelectorAll('[aria-invalid]').forEach(x => x.removeAttribute('aria-invalid')); }
function mostrarErros(form, campos) {
  let primeiro = null;
  for (const [nome, texto] of Object.entries(campos)) {
    const c = form.elements[nome], el = c?.length && !c.tagName ? c[0] : c;
    if (!el) { falhar({ message: texto }, form.closest('dialog')); continue; }
    el.setAttribute('aria-invalid', 'true'); primeiro ??= el;
    el.closest('.campo')?.append(Object.assign(document.createElement('span'), { className: 'erro-campo', textContent: texto }));
  }
  primeiro?.focus();
}
export function confirmar({ titulo, texto, sim = 'Confirmar', nao, perigo = true }) {
  return new Promise(ok => {
    let resposta = false;
    const { form } = folha({ titulo, corpo: html`<p>${texto}</p>`, salvar: sim, voltar: nao, aoSalvar: () => { resposta = true; } });
    if (perigo) form.querySelector('footer .primario').classList.add('perigo');
    form.closest('dialog').addEventListener('close', () => ok(resposta));
  });
}

export const campo = (rotulo, nome, { valor = '', tipo = 'text', dica, opcoes, atributos = '' } = {}) => html`<label class="campo"><span>${rotulo}</span>${opcoes
  ? html`<select name="${nome}">${opcoes.map(([v, t]) => html`<option value="${v}" ${v === valor ? new Seguro('selected') : ''}>${t}</option>`)}</select>`
  : tipo === 'decimal' ? html`<input name="${nome}" value="${valor}" inputmode="decimal" autocomplete="off" ${new Seguro(atributos)}>`
    : html`<input name="${nome}" type="${tipo}" value="${valor}" autocomplete="off" ${new Seguro(atributos)}>`}${dica ? html`<small>${dica}</small>` : ''}</label>`;
export const nota = (conteudo, tipo = '') => html`<div class="nota ${tipo}">${icone(tipo ? 'alerta' : 'info')}<div>${conteudo}</div></div>`;
export const cls = v => (v == null || Math.abs(v) < 1e-9 ? '' : v > 0 ? 'ganho' : 'perda');

export async function entregar(nome, conteudo, tipo = 'application/json') {
  const arquivo = new File([conteudo], nome, { type: tipo });
  // No iPhone, com o app na Tela de Início, a folha de compartilhamento é o caminho para salvar em Arquivos.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [arquivo] })) {
    try { await navigator.share({ files: [arquivo] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(arquivo), download: nome });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}
