// Gráficos em SVG desenhados na largura real do cartão, com leitura por toque, mouse e teclado.
import { fatiaEm } from './geometria.js';
import { html } from './ui.js';
import { animar, porAnimar, esquecer, parado } from './animacao.js';

const NS = 'http://www.w3.org/2000/svg', espera = new Map(); let n = 0;
const s = (tag, at = {}, ...filhos) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) if (v != null) e.setAttribute(k, v); e.append(...filhos.filter(x => x != null)); return e; };
const observador = new ResizeObserver(es => { for (const e of es) { const g = espera.get(e.target.dataset.g); if (g && Math.abs(g.largura - e.contentRect.width) > 1) desenhar(e.target, g); } });

/** Reserva o lugar do gráfico na tela; ligarGraficos() desenha depois que o HTML entra na página. */
export function grafico(spec) {
  const id = String(++n); espera.set(id, { ...spec, largura: 0 });
  const legenda = spec.series?.length > (spec.legendaFixa ? 0 : 1) ? html`<div class="legenda">${spec.series.map(x => html`<span><i class="${spec.tipo === 'linhas' ? '' : 'q'} ${x.vazado ? 'vazado' : ''}" style="${x.vazado ? 'border-color' : 'background'}:${x.cor}"></i>${x.nome}</span>`)}</div>` : '';
  return html`${legenda}<div class="grafico" data-g="${id}" tabindex="0" role="img" aria-label="${spec.rotulo}"></div>`;
}
const TRACO = 1300, escalas = new Map(); // a escala que cada gráfico usava, para a mudança ser contínua
export function ligarGraficos(raiz, novaTela) {
  observador.disconnect(); if (novaTela) { escalas.clear(); lembrado = null; }
  const vivos = new Set();
  for (const el of raiz.querySelectorAll('[data-g]')) {
    const g = espera.get(el.dataset.g); if (!g) continue;
    vivos.add(el.dataset.g); observador.observe(el);
    // Cada série entra uma vez. Ligar um índice desenha só a linha dele; trocar o período desenha tudo de novo.
    const nome = g.chave ?? g.rotulo, quadro = `${nome}|${g.eixo.length}|${(g.eixoCompleto ?? g.eixo)[0]}|`, chaves = g.series.map(x => quadro + x.nome);
    esquecer(`${nome}|`, new Set(chaves));
    const faltam = new Set(porAnimar(chaves, TRACO)); g.novas = new Set(g.series.filter((_, i) => faltam.has(chaves[i])).map(x => x.nome));
    const antes = escalas.get(nome); g.escalaAntes = antes?.quadro === quadro ? antes : null;
    desenhar(el, g); if (faltam.size) animar(el, chaves, TRACO);
    if (g.escala) escalas.set(nome, { quadro, ...g.escala }); g.novas = g.escalaAntes = null;
  }
  for (const k of espera.keys()) if (!vivos.has(k)) espera.delete(k);
  for (const el of raiz.querySelectorAll('[data-entra]')) animar(el, [`entra|${el.dataset.entra}`], 1200);
  raiz.querySelectorAll('.pizza').forEach(ligarPizza);
}
/** Curva suave que passa por todos os pontos sem inventar picos entre eles (cúbica monótona). */
function curvaSuave(p) {
  const n = p.length, c = x => x.toFixed(1); if (n < 3) return p.map(([x, y], i) => `${i ? 'L' : 'M'}${c(x)},${c(y)}`).join('');
  const h = [], m = [], t = []; for (let i = 0; i < n - 1; i++) { h.push(p[i + 1][0] - p[i][0]); m.push((p[i + 1][1] - p[i][1]) / h[i]); }
  t[0] = m[0]; t[n - 1] = m[n - 2]; for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / m[i - 1] + (h[i] + 2 * h[i - 1]) / m[i]);
  let d = `M${c(p[0][0])},${c(p[0][1])}`; for (let i = 0; i < n - 1; i++) d += `C${c(p[i][0] + h[i] / 3)},${c(p[i][1] + t[i] * h[i] / 3)} ${c(p[i + 1][0] - h[i] / 3)},${c(p[i + 1][1] - t[i + 1] * h[i] / 3)} ${c(p[i + 1][0])},${c(p[i + 1][1])}`;
  return d;
}

function escala(min, max, alvo = 4) {
  if (min === max) { max = max ? max * 1.1 : 1; min = Math.min(0, min); }
  const bruto = (max - min) / alvo, p = 10 ** Math.floor(Math.log10(bruto)), passo = [1, 2, 2.5, 5, 10].map(k => k * p).find(x => x >= bruto - 1e-12);
  const a = Math.floor(min / passo + 1e-9) * passo, b = Math.ceil(max / passo - 1e-9) * passo, t = [];
  for (let v = a; v <= b + passo / 1e6; v += passo) t.push(Math.abs(v) < passo / 1e6 ? 0 : v);
  return { a, b, t };
}
const topoArredondado = (x, y, l, h, r) => { r = Math.min(r, l / 2, h); return `M${x},${y + h}V${y + r}q0,${-r} ${r},${-r}h${l - 2 * r}q${r},0 ${r},${r}V${y + h}z`; };
const baseArredondada = (x, y, l, h, r) => { r = Math.min(r, l / 2, h); return `M${x},${y}V${y + h - r}q0,${r} ${r},${r}h${l - 2 * r}q${r},0 ${r},${-r}V${y}z`; };

function desenhar(el, g) {
  const L = Math.floor(el.clientWidth); if (!L || !g) return;
  g.largura = L; el.replaceChildren();
  const H = g.altura ?? 220, base = H - 24, svg = s('svg', { viewBox: `0 0 ${L} ${H}`, height: H });
  const linhas = g.tipo === 'linhas', k = g.eixo.length;
  const totais = g.eixo.map((_, i) => (linhas ? g.series.map(x => x.valores[i]) : [g.series.reduce((t, x) => t + Math.max(0, x.valores[i] ?? 0), 0), g.series.reduce((t, x) => t + Math.min(0, x.valores[i] ?? 0), 0)])).flat().filter(v => v != null);
  if (g.ref) totais.push(g.ref.valor);
  let min = Math.min(...totais), max = Math.max(...totais);
  if (!linhas || g.zero) { min = Math.min(0, min); max = Math.max(0, max); }
  const { a, b, t } = escala(min, max); g.escala = { a, b, base };
  const y = v => 10 + (base - 10) * (1 - (v - a) / (b - a));
  const rotulos = t.map(v => g.formatoEixo(v)), esq = Math.max(...rotulos.map(r => r.length)) * 6.8 + 10, larg = L - esq - 8;
  for (const [i, v] of t.entries()) svg.append(s('line', { x1: esq, x2: L, y1: y(v), y2: y(v), stroke: v === 0 && !linhas ? 'var(--linha2)' : 'var(--linha)' }), s('text', { x: esq - 8, y: y(v) + 4, 'text-anchor': 'end' }, rotulos[i]));
  const x = linhas ? i => esq + 5 + (k > 1 ? i / (k - 1) : 0.5) * (larg - 5) : i => esq + (i + 0.5) * (larg / k);
  const cada = Math.ceil(k / Math.max(2, Math.floor(larg / (g.larguraRotulo ?? 62))));
  // Da direita para a esquerda, para o mais recente nunca faltar; quem encostaria no vizinho fica de fora.
  for (let i = k - 1, livre = L; i >= 0; i -= cada) {
    const r = g.eixo[i], meia = r.length * 3.2; if (i >= cada && r === g.eixo[i - cada]) continue;
    const px = Math.min(x(i), L - 1 - meia); if (px + meia > livre) continue;
    livre = px - meia - 9; svg.append(s('text', { x: px, y: H - 5, 'text-anchor': 'middle' }, r));
  }

  if (linhas) {
    if (g.ref) svg.append(s('line', { x1: esq, x2: L, y1: y(g.ref.valor), y2: y(g.ref.valor), stroke: 'var(--tinta2)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }));
    for (const [n, serie] of g.series.entries()) {
      const trechos = [[]]; let ultimo = null;
      serie.valores.forEach((v, i) => { if (v == null) { if (trechos.at(-1).length) trechos.push([]); return; } trechos.at(-1).push([x(i), y(v)]); ultimo = i; });
      const d = trechos.filter(q => q.length).map(curvaSuave).join(''), nova = g.novas?.has(serie.nome) ? ' nova' : '', grupo = s('g', { class: `serie${nova}` }), chao = y(Math.max(a, 0));
      if (serie.area && ultimo != null && !serie.valores.includes(null)) {
        const id = `area-${el.dataset.g}-${n}`; svg.append(s('defs', {}, s('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 }, s('stop', { offset: 0, 'stop-color': serie.cor, 'stop-opacity': 0.26 }), s('stop', { offset: 1, 'stop-color': serie.cor, 'stop-opacity': 0.02 }))));
        grupo.append(s('path', { class: 'area', d: `${d}L${x(ultimo)},${chao}L${x(0)},${chao}z`, fill: `url(#${id})` }));
      }
      grupo.append(s('path', { class: 'traco', pathLength: 1, d, fill: 'none', stroke: serie.cor, 'stroke-width': 2.25, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...(nova ? {} : { 'vector-effect': 'non-scaling-stroke' }) }));
      svg.append(grupo);
      // A escala mudou com a entrada ou a saída de outra série: a linha que já estava desliza até o novo lugar.
      const e = g.escalaAntes; if (!nova && e && (e.a !== a || e.b !== b) && !parado()) { const f = (b - a) / (e.b - e.a), y0 = 10 + (base - 10) * (1 - (a - e.a) / (e.b - e.a)); grupo.animate([{ transform: `translateY(${(y0 - base * f).toFixed(2)}px) scaleY(${f.toFixed(4)})` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.22,.8,.24,1)' }); }
      if (ultimo != null) svg.append(s('circle', { class: `ponta${nova}`, cx: x(ultimo), cy: y(serie.valores[ultimo]), r: 4, fill: serie.cor, stroke: 'var(--cartao)', 'stroke-width': 2 }));
    }
    for (const m of g.marcas ?? []) { const v = g.series[0].valores[m.i]; if (v != null) svg.append(s('circle', { class: `ponta marca${g.novas?.size ? ' nova' : ''}`, cx: x(m.i), cy: y(v), r: 4, fill: 'var(--cartao)', stroke: m.cor, 'stroke-width': 2 })); }
  } else {
    const l = Math.min(g.larguraBarra ?? 40, larg / k * 0.68);
    g.eixo.forEach((_, i) => {
      const barra = s('g', { class: `barra-v${g.novas?.size ? ' nova' : ''}`, style: `--at:${Math.round(i * Math.min(38, 420 / k))}ms;transform-origin:0 ${y(0).toFixed(1)}px` }); svg.append(barra);
      let cima = 0, baixo = 0; const px = x(i) - l / 2, pos = g.series.filter(z => z.valores[i] > 0), neg = g.series.filter(z => z.valores[i] < 0);
      pos.forEach((z, j) => { const y0 = y(cima), y1 = y(cima += z.valores[i]), vao = j ? 2 : 0, h = y0 - y1 - vao; if (h > 0.3 && z.vazado) barra.append(s('path', { d: topoArredondado(px + 0.75, y1, l - 1.5, h, 4), fill: 'none', stroke: z.cor, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' })); else if (h > 0.3) barra.append(s('path', { d: j === pos.length - 1 ? topoArredondado(px, y1, l, h, 4) : `M${px},${y1}h${l}v${h}h${-l}z`, fill: z.corPositiva ?? z.cor })); });
      neg.forEach(z => { const y0 = y(baixo), y1 = y(baixo += z.valores[i]); if (y1 - y0 > 0.3) barra.append(s('path', { d: baseArredondada(px, y0, l, y1 - y0, 4), fill: z.corNegativa ?? z.cor })); });
    });
  }
  if (g.escolhido != null && !linhas) svg.prepend(s('rect', { x: x(g.escolhido) - larg / k / 2, y: 6, width: larg / k, height: base - 6, fill: 'var(--acento)', opacity: 0.14, rx: 4 }));
  const mira = s('g', { visibility: 'hidden', 'pointer-events': 'none' }); svg.append(mira); el.append(svg);
  const dica = Object.assign(document.createElement('div'), { className: 'dica', hidden: true }); el.append(dica);
  let atual = null;
  const mostrar = i => {
    if (i == null) { atual = null; mira.setAttribute('visibility', 'hidden'); dica.hidden = true; return; }
    atual = i; const px = x(i);
    mira.replaceChildren(linhas ? s('line', { x1: px, x2: px, y1: 6, y2: base, stroke: 'var(--linha2)' }) : s('rect', { x: px - larg / k / 2, y: 6, width: larg / k, height: base - 6, fill: 'var(--tinta)', opacity: 0.06, rx: 4 }),
      ...(linhas ? g.series.filter(z => z.valores[i] != null).map(z => s('circle', { cx: px, cy: y(z.valores[i]), r: 4, fill: z.cor, stroke: 'var(--cartao)', 'stroke-width': 2 })) : []));
    mira.setAttribute('visibility', 'visible');
    const itens = (g.detalhe ? g.detalhe(i).map(x => ({ nome: x[1], cor: x[0], valores: { [i]: x[2] } })) : g.series.filter(z => linhas || z.valores[i])).map(z => { const d = document.createElement('div'), c = document.createElement('i'), v = document.createElement('strong'), r = document.createElement('span'); c.style.background = z.valores[i] < 0 && z.corNegativa ? z.corNegativa : z.corPositiva ?? z.cor; v.textContent = g.formato(z.valores[i]); r.textContent = z.nome; d.append(c, v, r); return d; });
    const cab = document.createElement('b'); cab.textContent = (g.eixoCompleto ?? g.eixo)[i];
    if (!itens.length) itens.push(Object.assign(document.createElement('span'), { textContent: g.vazio ?? 'Sem valor' }));
    for (const m of (g.marcas ?? []).filter(m => m.i === i)) { const d = document.createElement('div'), c = document.createElement('i'), r = document.createElement('span'); c.style.background = m.cor; r.textContent = m.texto; d.append(c, r); itens.push(d); }
    dica.replaceChildren(cab, ...itens); dica.hidden = false;
    const w = dica.offsetWidth; dica.style.left = `${Math.max(0, Math.min(L - w, px > L / 2 ? px - w - 12 : px + 12))}px`;
  };
  const doPonteiro = e => { const px = e.clientX - svg.getBoundingClientRect().left; mostrar(Math.max(0, Math.min(k - 1, linhas ? Math.round((px - esq - 5) / (larg - 5) * (k - 1)) : Math.floor((px - esq) / (larg / k))))); };
  // No toque: um toque ou um arraste para o lado mostra o valor; rolar a página não acende nada.
  let em = null;
  el.onpointerdown = e => { if (e.pointerType === 'mouse') doPonteiro(e); else em = { x: e.clientX, y: e.clientY, i: atual }; };
  el.onpointermove = e => { if (e.pointerType === 'mouse' || (em && Math.abs(e.clientX - em.x) > 5)) { doPonteiro(e); if (em) em.arrastou = true; } };
  el.onpointerup = e => { if (e.pointerType === 'mouse' || !em) return; if (!em.arrastou) { doPonteiro(e); if (atual === em.i && !g.aoEscolher) mostrar(null); } em = null; };
  el.onpointercancel = () => { em = null; mostrar(null); };
  if (g.aoEscolher) { el.style.cursor = 'pointer'; el.onclick = () => { if (atual != null) g.aoEscolher(atual); }; }
  el.apagar = () => { if (atual != null) mostrar(null); };
  el.onpointerleave = e => { if (e.pointerType === 'mouse') mostrar(null); };
  el.onblur = () => mostrar(null);
  el.onkeydown = e => { const passo = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (passo) { e.preventDefault(); mostrar(Math.max(0, Math.min(k - 1, (atual ?? (passo > 0 ? -1 : k)) + passo))); } else if (e.key === 'Escape') mostrar(null); else if ((e.key === 'Enter' || e.key === ' ') && g.aoEscolher && atual != null) { e.preventDefault(); g.aoEscolher(atual); } };
}
/** Pizza vazada. Cada fatia tem o nome e a parte na legenda ao lado, então a cor nunca é a única pista. */
export function pizza(itens, { centro, sub, rotulo, formato, valor, chave = rotulo }) {
  const total = itens.reduce((t, x) => t + x.valor, 0), R = 50, r = 34, id = `p${++n}`, p = (a, raio) => `${(60 + raio * Math.sin(a)).toFixed(3)},${(60 - raio * Math.cos(a)).toFixed(3)}`; let a = 0;
  const fatias = itens.map((x, i) => {
    const de = a, ate = a += x.valor / total * 2 * Math.PI, longa = ate - de > Math.PI ? 1 : 0;
    const d = itens.length === 1 ? `M${p(0, R)}A${R},${R} 0 1 1 ${p(Math.PI, R)}A${R},${R} 0 1 1 ${p(0, R)}M${p(0, r)}A${r},${r} 0 1 0 ${p(Math.PI, r)}A${r},${r} 0 1 0 ${p(0, r)}z` : `M${p(de, R)}A${R},${R} 0 ${longa} 1 ${p(ate, R)}L${p(ate, r)}A${r},${r} 0 ${longa} 0 ${p(de, r)}z`;
    return html`<path data-i="${i}" data-peso="${x.valor}" d="${d}" fill="${x.cor}" stroke="var(--cartao)" stroke-width="${itens.length === 1 ? 0 : 1.2}"/>`;
  });
  // A máscara é um arco que se fecha: na entrada, ele revela as fatias girando a partir do topo.
  return html`<div class="pizza" data-entra="${chave}"><div class="disco" style="--n:${Math.max(centro.length, ...itens.map(x => (valor ? valor(x) : formato(x)).length))}"><svg viewBox="4 4 112 112" role="img" aria-label="${rotulo}"><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120"><circle class="varre" cx="60" cy="60" r="42" fill="none" stroke="#fff" stroke-width="26" pathLength="1" transform="rotate(-90 60 60)"/></mask><g mask="url(#${id})"><g class="gira">${fatias}</g></g></svg><p><strong data-final="${centro}">${centro}</strong>${sub ? html`<span data-final="${sub}">${sub}</span>` : ''}</p></div>
    <ul>${itens.map((x, i) => html`<li data-i="${i}" data-valor="${valor ? valor(x) : formato(x)}" data-nome="${x.nome}" data-parte="${formato(x)}" style="--i:${i}"><i style="background:${x.cor}"></i><span>${x.nome}</span><b>${formato(x)}</b></li>`)}</ul></div>`;
}
let lembrado = null; // fatia escolhida com o dedo: continua acesa se a tela se redesenha por baixo
/** Destaca uma fatia e mostra o valor dela no centro. Mouse: ao passar. Dedo: ao tocar, ou segurando e deslizando em volta. */
function ligarPizza(el) {
  const forte = el.querySelector('.disco strong'), texto = el.querySelector('.disco p span'), svg = el.querySelector('svg'), itens = [...el.querySelectorAll('li')], partes = [...el.querySelectorAll('path[data-i]')].map(x => +x.dataset.peso);
  const focar = i => {
    if (i == null) { if (el.dataset.foco == null) return; delete el.dataset.foco; delete forte.dataset.foco; forte.textContent = forte.dataset.final; if (texto) texto.textContent = texto.dataset.final; }
    else { if (el.dataset.foco === String(i)) return; const x = itens[i]; el.dataset.foco = i; forte.dataset.foco = ''; forte.textContent = x.dataset.valor; if (texto) texto.textContent = x.dataset.valor === x.dataset.parte ? x.dataset.nome : `${x.dataset.nome} · ${x.dataset.parte}`; }
    el.querySelectorAll('[data-i]').forEach(x => x.classList.toggle('foco', i != null && x.dataset.i === String(i)));
  };
  el.onpointerover = e => { if (e.pointerType === 'mouse') focar(e.target.closest('[data-i]')?.dataset.i ?? null); };
  el.onpointerleave = e => { if (e.pointerType === 'mouse') focar(null); };
  // Dedo. O "click" não serve: no Safari do iPhone ele diz que veio de um mouse.
  const noDedo = (x, y, solto) => {
    const li = document.elementFromPoint(x, y)?.closest('li[data-i]'); if (li && el.contains(li)) return +li.dataset.i;
    const q = svg.getBoundingClientRect(), dx = x - q.left - q.width / 2, dy = y - q.top - q.height / 2, raio = Math.hypot(dx, dy) / q.width * 112;
    return raio < (solto ? 6 : 27) || raio > (solto ? 90 : 60) ? null : fatiaEm(partes, (Math.atan2(dx, -dy) + 2 * Math.PI) % (2 * Math.PI), 11 / (q.width / 2));
  };
  let t = null; const escolher = i => { focar(i); lembrado = i == null ? null : { grafico: el.dataset.entra, nome: itens[i].dataset.nome }; }, antes = () => (el.dataset.foco == null ? null : +el.dataset.foco);
  const largar = () => { clearTimeout(t?.acende); clearTimeout(t?.prende); t = null; };
  el.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return; largar(); const i = noDedo(e.clientX, e.clientY);
    t = { x: e.clientX, y: e.clientY, i, antes: antes(), preso: false };
    if (i != null) { t.acende = setTimeout(() => focar(i), 90); t.prende = setTimeout(() => { t.preso = true; }, 260); }
  });
  el.addEventListener('pointermove', e => {
    if (!t || t.i == null || e.pointerType === 'mouse') return; const dx = Math.abs(e.clientX - t.x), dy = Math.abs(e.clientY - t.y);
    if (!t.preso && dx > 8 && dx > dy) t.preso = true;
    if (t.preso && (t.andou ||= dx + dy > 6)) focar(noDedo(e.clientX, e.clientY, true) ?? antes());
  });
  el.addEventListener('pointerup', e => {
    if (!t || e.pointerType === 'mouse') return; const { i, antes: era, andou } = t; largar();
    escolher(andou ? antes() : i == null || i === era ? null : i);
  });
  el.addEventListener('pointercancel', () => { if (!t) return; const era = t.antes; largar(); focar(era); }); // era rolagem da página
  el.addEventListener('touchmove', e => { if (t?.preso && e.cancelable) e.preventDefault(); }, { passive: false });
  el.addEventListener('contextmenu', e => { if (t) e.preventDefault(); });
  el.apagar = () => escolher(null);
  if (lembrado?.grafico === el.dataset.entra) { const i = itens.findIndex(x => x.dataset.nome === lembrado.nome); if (i >= 0) focar(i); }
}
// Tocar fora apaga o destaque, como tirar o mouse de cima.
document.addEventListener('click', e => { document.querySelectorAll('.pizza[data-foco], .grafico').forEach(x => { if (!x.contains(e.target)) x.apagar?.(); }); });
/** Linha miúda, sem eixos: só mostra o formato. O número vai escrito ao lado. */
export function faisca(valores, cor, chave = '') {
  const v = valores.filter(x => x != null); if (v.length < 2) return '';
  const min = Math.min(...v), max = Math.max(...v), vao = max - min || 1, d = curvaSuave(v.map((y, i) => [2 + i / (v.length - 1) * 96, 26 - (y - min) / vao * 22])), id = `f${++n}`;
  return html`<svg class="faisca miuda" ${chave ? html`data-entra="${chave}"` : ''} viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${cor}" stop-opacity=".28"/><stop offset="1" stop-color="${cor}" stop-opacity="0"/></linearGradient></defs><path d="${d}L98,30L2,30z" fill="url(#${id})"/><path d="${d}" fill="none" stroke="${cor}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
/** Colunas miúdas, sem eixos, para valores por mês. */
export function colunasMiudas(valores, cor, chave = '') {
  const max = Math.max(...valores); if (!(max > 0)) return ''; const l = 100 / valores.length;
  return html`<svg class="faisca" ${chave ? html`data-entra="${chave}"` : ''} viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">${valores.map((v, i) => { const h = Math.max(0.8, v / max * 28); return html`<rect class="barra-v nova" style="--at:${i * 28}ms;transform-origin:0 30px" x="${(i * l + l * 0.17).toFixed(2)}" y="${(30 - h).toFixed(2)}" width="${(l * 0.66).toFixed(2)}" height="${h.toFixed(2)}" fill="${cor}" opacity="${i === valores.length - 1 ? 1 : 0.62}"/>`; })}</svg>`;
}
/** Versão em tabela de qualquer gráfico. */
export const tabelaDoGrafico = (cabecalho, linhas) => html`<details><summary>Ver em tabela</summary><div class="rolagem"><table><thead><tr>${cabecalho.map((c, i) => html`<th class="${i ? 'd' : ''}" scope="col">${c}</th>`)}</tr></thead><tbody>${linhas.map(l => html`<tr>${l.map((c, i) => html`<td class="${i ? 'd' : ''}">${c}</td>`)}</tr>`)}</tbody></table></div></details>`;
