// Movimento da interface. Três regras: cada entrada roda uma vez por visita à tela e só quando o elemento aparece;
// uma atualização de cotações no meio não recomeça nada; quem pede menos movimento no sistema não vê nenhum.
const calma = matchMedia('(prefers-reduced-motion: reduce)');
const SAIDA = 'cubic-bezier(.22,.8,.24,1)';

/* ---------- Entradas (gráficos, barras, faíscas) ---------- */
const inicio = new Map(), pendentes = new WeakMap(); // chave → quando começou
const olheiro = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { olheiro.unobserve(e.target); pendentes.get(e.target)?.(); } }, { threshold: 0.18 });

const situacao = (chave, dura) => { const t = inicio.get(chave); return t == null ? 'nova' : performance.now() - t < dura ? 'correndo' : 'feita'; };
/** Quais destas chaves ainda têm animação a mostrar. */
export const porAnimar = (chaves, dura) => (calma.matches ? [] : chaves.filter(c => situacao(c, dura) !== 'feita'));
/** Prepara a entrada: o CSS esconde em [data-anim=espera] e anima em [data-anim=vai]. */
export function animar(el, chaves, dura) {
  const faltam = porAnimar(chaves, dura); if (!faltam.length) return;
  const correndo = faltam.filter(c => inicio.has(c)), ir = passou => {
    for (const c of faltam) if (!inicio.has(c)) inicio.set(c, performance.now() - passou);
    el.style.setProperty('--ja', `${-Math.round(passou)}ms`); el.dataset.anim = 'vai'; setTimeout(() => { delete el.dataset.anim; }, dura - passou + 60);
  };
  if (correndo.length) return ir(performance.now() - Math.min(...correndo.map(c => inicio.get(c))));
  // A faísca espera recortada até largura zero, e o observador não enxerga o que está recortado: quem se observa é o cartão dela.
  const visto = el.classList.contains('miuda') ? el.parentElement : el;
  el.dataset.anim = 'espera'; pendentes.set(visto, () => ir(0)); olheiro.observe(visto);
}
export const novaVisita = () => { inicio.clear(); olheiro.disconnect(); };
/** Esquece chaves que saíram de cena, para animarem de novo quando voltarem. */
export const esquecer = (prefixo, manter) => { for (const c of inicio.keys()) if (c.startsWith(prefixo) && !manter.has(c)) inicio.delete(c); };

/* ---------- Números que contam ---------- */
const numeros = new Map(), DURA = 800;
/** Conta do valor que estava na tela até o novo. Na primeira vez, a partir de zero. */
export function contar(raiz, tela) {
  for (const el of raiz.querySelectorAll('.grande, .disco strong')) {
    const m = el.textContent.match(/^(\D*)(\d[\d.]*)(?:,(\d+))?(\D*)$/), nome = el.closest('article, section')?.querySelector('h2')?.firstChild?.textContent ?? '';
    if (!m) continue;
    const casas = m[3]?.length ?? 0, ate = Number(`${m[2].replaceAll('.', '')}.${m[3] ?? 0}`), chave = `${tela}|${nome}|${el.className}|${m[1]}`, agora = performance.now(), x = numeros.get(chave);
    const valorEm = (y, t) => { const p = Math.min(1, (t - y.t0) / DURA); return y.de + (y.ate - y.de) * (1 - (1 - p) ** 4); };
    if (x?.ate !== ate) numeros.set(chave, { de: x ? valorEm(x, agora) : 0, ate, t0: agora });
    const y = numeros.get(chave); if (calma.matches || agora - y.t0 >= DURA) continue;
    const final = el.textContent, nf = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
    const passo = t => { if (!el.isConnected || el.dataset.foco != null) return; if (t - y.t0 >= DURA) { el.textContent = final; return; } el.textContent = m[1] + nf.format(valorEm(y, Math.max(t, y.t0))) + m[4]; requestAnimationFrame(passo); };
    passo(agora);
  }
}

/* ---------- Continuidade: o que muda de lugar desliza até ele ---------- */
const marcados = raiz => [...raiz.querySelectorAll('[data-chave]')].map(el => [el.dataset.chave, el]);
const grupos = raiz => [...raiz.querySelectorAll('.segmentos')].map((g, i) => [`${g.getAttribute('aria-label')}|${i}`, g.querySelector('[aria-pressed=true], [aria-current]')]).filter(x => x[1]);
export function fotografar(raiz) {
  if (calma.matches) return null;
  return { linhas: new Map(marcados(raiz).map(([k, el]) => [k, el.getBoundingClientRect().top + scrollY])), botoes: new Map(grupos(raiz).map(([k, b]) => [k, { x: b.offsetLeft, l: b.offsetWidth }])) };
}
export function fluir(raiz, antes) {
  if (!antes || calma.matches) return;
  for (const [k, el] of marcados(raiz)) { const y = antes.linhas.get(k); if (y == null) continue; const d = y - (el.getBoundingClientRect().top + scrollY); if (Math.abs(d) > 1 && Math.abs(d) < 1600) el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 380, easing: SAIDA }); }
  for (const [k, b] of grupos(raiz)) { const a = antes.botoes.get(k); if (a && b.offsetWidth && a.x !== b.offsetLeft) b.animate([{ transform: `translateX(${a.x - b.offsetLeft}px) scaleX(${a.l / b.offsetWidth})` }, { transform: 'none' }], { duration: 280, easing: SAIDA, pseudoElement: '::before' }); }
}
let limpar;
/** Entrada de uma tela: os blocos sobem em sequência, uma vez. */
export function entrar(conteudo) {
  clearTimeout(limpar); conteudo.classList.remove('entra'); if (calma.matches) return;
  void conteudo.offsetWidth; conteudo.classList.add('entra'); limpar = setTimeout(() => conteudo.classList.remove('entra'), 800);
}
export const parar = conteudo => { clearTimeout(limpar); conteudo.classList.remove('entra'); };

/* ---------- Dica: explica ou traduz um número ---------- */
// data-dica="Título|rótulo::valor::cor|texto". Só textContent: nada aqui vira marcação.
let caixa = null, alvo = null;
function montarDica(texto) {
  const [titulo, ...linhas] = texto.split('|'), el = (tag, t, c) => { const e = document.createElement(tag); if (t) e.textContent = t; if (c) e.className = c; return e; };
  const partes = titulo ? [el('b', titulo)] : [];
  for (const l of linhas) { const [r, v, c] = l.split('::'); if (v == null) partes.push(el('p', r)); else { const d = el('div'); d.append(el('span', r), el('strong', v, c)); partes.push(d); } }
  caixa.replaceChildren(...partes);
}
function mostrar(el) {
  if (alvo === el) return;
  caixa ??= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'dica', role: 'tooltip' }));
  alvo = el; montarDica(el.dataset.dica); caixa.classList.remove('vista'); el.setAttribute('aria-describedby', 'dica');
  const r = el.getBoundingClientRect(), l = caixa.offsetWidth, a = caixa.offsetHeight, cima = r.top - a - 10 > 8;
  caixa.style.left = `${Math.max(8, Math.min(innerWidth - l - 8, r.left + r.width / 2 - l / 2))}px`; caixa.style.top = `${cima ? r.top - a - 9 : r.bottom + 9}px`;
  caixa.dataset.lado = cima ? 'cima' : 'baixo'; caixa.classList.add('vista');
}
export function esconderDica() { if (!alvo) return; alvo.removeAttribute('aria-describedby'); alvo = null; caixa.classList.remove('vista'); }
const comDica = e => e.target.closest?.('[data-dica]');
document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const el = comDica(e); if (el) mostrar(el); else esconderDica(); });
document.addEventListener('focusin', e => { const el = comDica(e); if (el?.matches(':focus-visible')) mostrar(el); else if (!el) esconderDica(); });
document.addEventListener('focusout', esconderDica);
// No toque, só o botão de informação abre: tocar em um número da lista continua levando ao ativo.
document.addEventListener('click', e => { const b = e.target.closest?.('.ajuda'); if (!b) return esconderDica(); e.preventDefault(); e.stopPropagation(); if (alvo === b && e.detail && !matchMedia('(hover: hover)').matches) esconderDica(); else mostrar(b); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') esconderDica(); });
addEventListener('scroll', esconderDica, { passive: true, capture: true });
