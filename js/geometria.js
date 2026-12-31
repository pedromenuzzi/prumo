// Contas de desenho que não dependem do navegador.
/** Qual fatia está no ângulo `a` (radianos, a partir do topo). As muito finas ganham `folga` radianos de cada lado, para caber o dedo. */
export function fatiaEm(partes, a, folga = 0) {
  const total = partes.reduce((t, x) => t + x, 0), volta = 2 * Math.PI; let de = 0, melhor = null, perto = Infinity;
  partes.forEach((v, i) => {
    const largura = v / total * volta, meio = de + largura / 2; de += largura;
    const longe = Math.abs(((a - meio + Math.PI) % volta + volta) % volta - Math.PI) / Math.max(largura / 2, folga);
    if (longe < perto) { perto = longe; melhor = i; }
  });
  return melhor;
}
