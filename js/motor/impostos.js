/** IR na fonte sobre JCP: 15% até 2025; 17,5% desde 1º/01/2026 (Lei Complementar 224/2025). */
export const aliquotaJcp = dataPagamento => (dataPagamento >= '2026-01-01' ? 0.175 : 0.15);
