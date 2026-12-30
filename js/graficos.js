// Gráficos em SVG desenhados na largura real do cartão, com leitura por toque, mouse e teclado.
import { html } from './ui.js';

const NS = 'http://www.w3.org/2000/svg', espera = new Map(); let n = 0;
const s = (tag, at = {}, ...filhos) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) if (v != null) e.setAttribute(k, v); e.append(...filhos.filter(x => x != null)); return e; };
const observador = new ResizeObserver(es => { for (const e of es) { const g = espera.get(e.target.dataset.g); if (g && Math.abs(g.largura - e.contentRect.width) > 1) desenhar(e.target, g); } });

/** Reserva o lugar do gráfico na tela; ligarGraficos() desenha depois que o HTML entra na página. */
export function grafico(spec) {
  const id = String(++n); espera.set(id, { ...spec, largura: 0 });
  const legenda = spec.series?.length > 1 ? html`<div class="legenda">${spec.series.map(x => html`<span><i class="${spec.tipo === 'linhas' ? '' : 'q'} ${x.vazado ? 'vazado' : ''}" style="${x.vazado ? 'border-color' : 'background'}:${x.cor}"></i>${x.nome}</span>`)}</div>` : '';
  return html`${legenda}<div class="grafico" data-g="${id}" tabindex="0" role="img" aria-label="${spec.rotulo}"></div>`;
}
export function ligarGraficos(raiz) {
  observador.disconnect();
  const vivos = new Set();
  for (const el of raiz.querySelectorAll('[data-g]')) { vivos.add(el.dataset.g); observador.observe(el); desenhar(el, espera.get(el.dataset.g)); }
  for (const k of espera.keys()) if (!vivos.has(k)) espera.delete(k);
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
  const { a, b, t } = escala(min, max), y = v => 10 + (base - 10) * (1 - (v - a) / (b - a));
  const rotulos = t.map(v => g.formatoEixo(v)), esq = Math.max(...rotulos.map(r => r.length)) * 6.8 + 10, larg = L - esq - 8;
  for (const [i, v] of t.entries()) svg.append(s('line', { x1: esq, x2: L, y1: y(v), y2: y(v), stroke: v === 0 && !linhas ? 'var(--linha2)' : 'var(--linha)' }), s('text', { x: esq - 8, y: y(v) + 4, 'text-anchor': 'end' }, rotulos[i]));
  const x = linhas ? i => esq + 5 + (k > 1 ? i / (k - 1) : 0.5) * (larg - 5) : i => esq + (i + 0.5) * (larg / k);
  const cada = Math.ceil(k / Math.max(2, Math.floor(larg / (g.larguraRotulo ?? 62))));
  let anteriorR = null;
  g.eixo.forEach((r, i) => { if ((k - 1 - i) % cada === 0 && r !== anteriorR) { anteriorR = r; const px = x(i); svg.append(s('text', { x: Math.min(px, L - 2), y: H - 5, 'text-anchor': px > L - 26 ? 'end' : 'middle' }, r)); } });

  if (linhas) {
    if (g.ref) svg.append(s('line', { x1: esq, x2: L, y1: y(g.ref.valor), y2: y(g.ref.valor), stroke: 'var(--tinta2)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }), s('text', { x: esq + 6, y: y(g.ref.valor) + (y(g.ref.valor) < 28 ? 16 : -7), class: 'forte' }, g.ref.nome));
    for (const serie of g.series) {
      let d = '', caneta = false, ultimo = null;
      serie.valores.forEach((v, i) => { if (v == null) { caneta = false; return; } d += `${caneta ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; caneta = true; ultimo = i; });
      if (serie.area && ultimo != null && !serie.valores.includes(null)) svg.append(s('path', { d: `${d}L${x(ultimo)},${y(Math.max(a, 0))}L${x(0)},${y(Math.max(a, 0))}z`, fill: serie.cor, opacity: 0.1 }));
      svg.append(s('path', { d, fill: 'none', stroke: serie.cor, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      if (ultimo != null) svg.append(s('circle', { cx: x(ultimo), cy: y(serie.valores[ultimo]), r: 4, fill: serie.cor, stroke: 'var(--cartao)', 'stroke-width': 2 }));
    }
  } else {
    const l = Math.min(g.larguraBarra ?? 40, larg / k * 0.68);
    g.eixo.forEach((_, i) => {
      let cima = 0, baixo = 0; const px = x(i) - l / 2, pos = g.series.filter(z => z.valores[i] > 0), neg = g.series.filter(z => z.valores[i] < 0);
      pos.forEach((z, j) => { const y0 = y(cima), y1 = y(cima += z.valores[i]), vao = j ? 2 : 0, h = y0 - y1 - vao; if (h > 0.3 && z.vazado) svg.append(s('path', { d: topoArredondado(px + 0.75, y1, l - 1.5, h, 4), fill: 'none', stroke: z.cor, 'stroke-width': 1.5, 'stroke-dasharray': '3 3' })); else if (h > 0.3) svg.append(s('path', { d: j === pos.length - 1 ? topoArredondado(px, y1, l, h, 4) : `M${px},${y1}h${l}v${h}h${-l}z`, fill: z.corPositiva ?? z.cor })); });
      neg.forEach(z => { const y0 = y(baixo), y1 = y(baixo += z.valores[i]); if (y1 - y0 > 0.3) svg.append(s('path', { d: baseArredondada(px, y0, l, y1 - y0, 4), fill: z.corNegativa ?? z.cor })); });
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
    dica.replaceChildren(cab, ...itens); dica.hidden = false;
    const w = dica.offsetWidth; dica.style.left = `${Math.max(0, Math.min(L - w, px > L / 2 ? px - w - 12 : px + 12))}px`;
  };
  const doPonteiro = e => { const px = e.clientX - svg.getBoundingClientRect().left; mostrar(Math.max(0, Math.min(k - 1, linhas ? Math.round((px - esq - 5) / (larg - 5) * (k - 1)) : Math.floor((px - esq) / (larg / k))))); };
  el.onpointermove = el.onpointerdown = doPonteiro;
  if (g.aoEscolher) { el.style.cursor = 'pointer'; el.onclick = () => { if (atual != null) g.aoEscolher(atual); }; }
  el.onpointerleave = e => { if (e.pointerType === 'mouse') mostrar(null); };
  el.onblur = () => mostrar(null);
  el.onkeydown = e => { const passo = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (passo) { e.preventDefault(); mostrar(Math.max(0, Math.min(k - 1, (atual ?? (passo > 0 ? -1 : k)) + passo))); } else if (e.key === 'Escape') mostrar(null); else if ((e.key === 'Enter' || e.key === ' ') && g.aoEscolher && atual != null) { e.preventDefault(); g.aoEscolher(atual); } };
}
/** Pizza vazada. Cada fatia tem o nome e a parte na legenda ao lado, então a cor nunca é a única pista. */
export function pizza(itens, { centro, sub, rotulo, formato }) {
  const total = itens.reduce((t, x) => t + x.valor, 0), R = 50, r = 33, p = (a, raio) => `${(60 + raio * Math.sin(a)).toFixed(3)},${(60 - raio * Math.cos(a)).toFixed(3)}`; let a = 0;
  const fatias = itens.map(x => {
    const de = a, ate = a += x.valor / total * 2 * Math.PI, longa = ate - de > Math.PI ? 1 : 0, meio = (de + ate) / 2;
    const d = itens.length === 1 ? `M${p(0, R)}A${R},${R} 0 1 1 ${p(Math.PI, R)}A${R},${R} 0 1 1 ${p(0, R)}M${p(0, r)}A${r},${r} 0 1 0 ${p(Math.PI, r)}A${r},${r} 0 1 0 ${p(0, r)}z` : `M${p(de, R)}A${R},${R} 0 ${longa} 1 ${p(ate, R)}L${p(ate, r)}A${r},${r} 0 ${longa} 0 ${p(de, r)}z`;
    return html`<path d="${d}" fill="${x.cor}" stroke="var(--cartao)" stroke-width="${itens.length === 1 ? 0 : 1.2}" style="--dx:${(Math.sin(meio) * 2).toFixed(2)}px;--dy:${(-Math.cos(meio) * 2).toFixed(2)}px"><title>${x.nome}: ${formato(x)}</title></path>`;
  });
  return html`<div class="pizza"><div class="disco"><svg viewBox="6 6 108 108" role="img" aria-label="${rotulo}">${fatias}</svg><p><strong>${centro}</strong>${sub ? html`<span>${sub}</span>` : ''}</p></div>
    <ul>${itens.map(x => html`<li><i style="background:${x.cor}"></i><span>${x.nome}</span><b>${formato(x)}</b></li>`)}</ul></div>`;
}
/** Linha miúda, sem eixos: só mostra o formato. O número vai escrito ao lado. */
export function faisca(valores, cor) {
  const v = valores.filter(x => x != null); if (v.length < 2) return '';
  const min = Math.min(...v), max = Math.max(...v), vao = max - min || 1, x = i => 2 + i / (v.length - 1) * 96, y = n => 26 - (n - min) / vao * 22, d = v.map((n, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(n).toFixed(1)}`).join('');
  return html`<svg class="faisca" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="${d}L98,30L2,30z" fill="${cor}" opacity=".13"/><path d="${d}" fill="none" stroke="${cor}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
/** Versão em tabela de qualquer gráfico. */
export const tabelaDoGrafico = (cabecalho, linhas) => html`<details><summary>Ver em tabela</summary><div class="rolagem"><table><thead><tr>${cabecalho.map((c, i) => html`<th class="${i ? 'd' : ''}" scope="col">${c}</th>`)}</tr></thead><tbody>${linhas.map(l => html`<tr>${l.map((c, i) => html`<td class="${i ? 'd' : ''}">${c}</td>`)}</tr>`)}</tbody></table></div></details>`;
