// Movimento da interface. Três regras: cada entrada roda uma vez por visita à tela e só quando dá para ver;
// uma atualização de cotações no meio não recomeça nada; quem pede menos movimento não vê nenhum.
const SAIDA = 'cubic-bezier(.22,.8,.24,1)';

/* ---------- Escolha de cada aparelho ---------- */
const sistema = matchMedia('(prefers-reduced-motion: reduce)'), ONDE = 'prumo-movimento';
export const escolhaDeMovimento = () => localStorage.getItem(ONDE); // 'sim', 'nao' ou nada: seguir o sistema
export const sistemaReduz = () => sistema.matches;
export const parado = () => { const e = escolhaDeMovimento(); return e === 'nao' || (e !== 'sim' && sistema.matches); };
const aplicar = () => document.documentElement.classList.toggle('parado', parado());
export function escolherMovimento(v) { if (v) localStorage.setItem(ONDE, v); else localStorage.removeItem(ONDE); aplicar(); }
sistema.addEventListener('change', aplicar); aplicar();

/* ---------- Entradas (gráficos, barras, faíscas) ---------- */
const inicio = new Map(), pendentes = new WeakMap(), PARADA = 1100; // chave → quando começou
let olheiro = null, quieto = 0; const esperando = new Set();
/** A faixa da tela que se enxerga: sem o título, em cima, nem a barra de abas, embaixo. */
function faixa() {
  const t = document.getElementById('topo')?.offsetHeight ?? 0, abas = document.getElementById('abas'); return { de: t, ate: innerHeight - (abas?.offsetHeight ?? 0) };
}
/** Quanto do elemento está à vista, de 0 a 1, contra o máximo que caberia. */
function aVista(el) { if (el.checkVisibility && !el.checkVisibility()) return 0; const r = el.getBoundingClientRect(), f = faixa(); return Math.max(0, Math.min(r.bottom, f.ate) - Math.max(r.top, f.de)) / Math.max(1, Math.min(r.height, f.ate - f.de)); }
const comecar = el => { esperando.delete(el); olheiro?.unobserve(el); pendentes.get(el)?.(); };
function observar(el) {
  if (!olheiro) { const f = faixa(); olheiro = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && aVista(e.target) >= 0.6) comecar(e.target); aquietar(); }, { rootMargin: `-${f.de}px 0px -${innerHeight - f.ate}px 0px`, threshold: [0.05, 0.2, 0.35, 0.5, 0.6, 0.75, 0.9, 1] }); }
  esperando.add(el); olheiro.observe(el);
}
/** Com a página parada, o que já aparece em boa parte não fica esperando para sempre. */
function aquietar() { clearTimeout(quieto); quieto = setTimeout(() => { for (const el of [...esperando]) if (!el.isConnected) esperando.delete(el); else if (aVista(el) >= 0.33) comecar(el); }, PARADA); }
addEventListener('scroll', () => { if (esperando.size) aquietar(); }, { passive: true });
addEventListener('resize', () => { if (!olheiro) return; olheiro.disconnect(); olheiro = null; [...esperando].forEach(observar); });

const situacao = (chave, dura) => { const t = inicio.get(chave); return t == null ? 'nova' : performance.now() - t < dura ? 'correndo' : 'feita'; };
/** Quais destas chaves ainda têm animação a mostrar. */
export const porAnimar = (chaves, dura) => (parado() ? [] : chaves.filter(c => situacao(c, dura) !== 'feita'));
/** Prepara a entrada: o CSS esconde em [data-anim=espera] e anima em [data-anim=vai]. */
export function animar(el, chaves, dura) {
  const faltam = porAnimar(chaves, dura); if (!faltam.length) return;
  // Olha-se o desenho, não a legenda. A faísca espera recortada até largura zero, então quem se observa é o cartão dela.
  const visto = el.querySelector('.disco') ?? (el.classList.contains('miuda') ? el.parentElement : el);
  const esperar = () => { el.dataset.anim = 'espera'; pendentes.set(visto, () => ir(0)); observar(visto); };
  const ir = passou => {
    for (const c of faltam) if (!inicio.has(c)) inicio.set(c, performance.now() - passou);
    el.style.setProperty('--ja', `${-Math.round(passou)}ms`); el.dataset.anim = 'vai';
    setTimeout(() => {
      if (!el.isConnected) return;
      // Passou voando pela tela em uma rolagem rápida: não conta como visto, e anima quando você voltar.
      if (aVista(visto) < 0.12) { faltam.forEach(c => inicio.delete(c)); return esperar(); }
      delete el.dataset.anim;
    }, dura - passou + 60);
  };
  const correndo = faltam.filter(c => inicio.has(c));
  if (correndo.length) ir(performance.now() - Math.min(...correndo.map(c => inicio.get(c)))); else esperar();
}
export function novaVisita() { inicio.clear(); esperando.clear(); olheiro?.disconnect(); olheiro = null; }
/** Esquece chaves que saíram de cena, para animarem de novo quando voltarem. */
export const esquecer = (prefixo, manter) => { for (const c of inicio.keys()) if (c.startsWith(prefixo) && !manter.has(c)) inicio.delete(c); };

/* ---------- Números que contam ---------- */
const numeros = new Map(), DURA = 800;
export const recontar = () => numeros.clear();
/** Conta do valor que estava na tela até o novo. Na primeira vez, a partir de zero. */
export function contar(raiz, tela) {
  for (const el of raiz.querySelectorAll('.grande, .disco strong')) {
    const m = el.textContent.match(/^(\D*)(\d[\d.]*)(?:,(\d+))?(\D*)$/), nome = el.closest('article, section')?.querySelector('h2')?.firstChild?.textContent ?? '';
    if (!m) continue;
    const casas = m[3]?.length ?? 0, ate = Number(`${m[2].replaceAll('.', '')}.${m[3] ?? 0}`), chave = `${tela}|${nome}|${el.className}|${m[1]}`, agora = performance.now(), x = numeros.get(chave);
    const valorEm = (y, t) => { const p = Math.min(1, (t - y.t0) / DURA); return y.de + (y.ate - y.de) * (1 - (1 - p) ** 4); };
    if (x?.ate !== ate) numeros.set(chave, { de: x ? valorEm(x, agora) : 0, ate, t0: agora });
    const y = numeros.get(chave); if (parado() || agora - y.t0 >= DURA) continue;
    const final = el.textContent, nf = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
    const passo = t => { if (!el.isConnected || el.dataset.foco != null) return; if (t - y.t0 >= DURA) { el.textContent = final; return; } el.textContent = m[1] + nf.format(valorEm(y, Math.max(t, y.t0))) + m[4]; requestAnimationFrame(passo); };
    passo(agora);
  }
}

/* ---------- Continuidade: o que muda de lugar desliza até ele ---------- */
const marcados = raiz => [...raiz.querySelectorAll('[data-chave]')].map(el => [el.dataset.chave, el]);
const grupos = raiz => [...raiz.querySelectorAll('.segmentos')].map((g, i) => [`${g.getAttribute('aria-label')}|${i}`, g.querySelector('[aria-pressed=true], [aria-current]')]).filter(x => x[1]);
export function fotografar(raiz) {
  if (parado()) return null;
  return { linhas: new Map(marcados(raiz).map(([k, el]) => [k, el.getBoundingClientRect().top + scrollY])), botoes: new Map(grupos(raiz).map(([k, b]) => [k, { x: b.offsetLeft, l: b.offsetWidth }])) };
}
export function fluir(raiz, antes) {
  if (!antes || parado()) return;
  for (const [k, el] of marcados(raiz)) { const y = antes.linhas.get(k); if (y == null) continue; const d = y - (el.getBoundingClientRect().top + scrollY); if (Math.abs(d) > 1 && Math.abs(d) < 1600) el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 380, easing: SAIDA }); }
  for (const [k, b] of grupos(raiz)) { const a = antes.botoes.get(k); if (a && b.offsetWidth && a.x !== b.offsetLeft) b.animate([{ transform: `translateX(${a.x - b.offsetLeft}px) scaleX(${a.l / b.offsetWidth})` }, { transform: 'none' }], { duration: 280, easing: SAIDA, pseudoElement: '::before' }); }
}
let limpar;
/** Entrada de uma tela: os blocos sobem em sequência, uma vez. */
export function entrar(conteudo) {
  clearTimeout(limpar); conteudo.classList.remove('entra'); if (parado()) return;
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
// No toque, a dica abre no botão de informação e nas pílulas de porcentagem. O resto da linha continua levando ao ativo.
let dedo = false; document.addEventListener('pointerdown', e => { dedo = e.pointerType !== 'mouse'; }, true);
document.addEventListener('click', e => {
  const b = e.target.closest?.(dedo ? '.ajuda, .pilula[data-dica], small[data-dica]' : '.ajuda'); if (!b) return esconderDica();
  e.preventDefault(); e.stopPropagation(); if (alvo === b && e.detail && dedo) return esconderDica();
  mostrar(b); if (dedo && !b.matches('.ajuda')) aprendeuToque();
}, true);
/** O convite "toque na porcentagem" some depois do primeiro uso. */
const TOQUE = 'prumo-toque'; export const sabeTocar = () => localStorage.getItem(TOQUE) === '1';
// Tirar o convite agora mexeria a página debaixo do dedo: ele some no próximo desenho da tela.
const aprendeuToque = () => localStorage.setItem(TOQUE, '1');
document.addEventListener('keydown', e => { if (e.key === 'Escape') esconderDica(); });
addEventListener('scroll', esconderDica, { passive: true, capture: true });
