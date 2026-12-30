// Datas são sempre texto AAAA-MM-DD. As contas usam UTC para não sofrer com fuso ou horário de verão.
const DIA = 86400000;
const ms = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = t => new Date(t).toISOString().slice(0, 10);

/** O dia de hoje em São Paulo, que é o calendário da B3, mesmo com o aparelho em outro fuso. */
export const hoje = (agora = new Date()) => emSaoPaulo(agora).data;
export const somarDias = (d, n) => iso(ms(d) + n * DIA);
export const diasEntre = (a, b) => Math.round((ms(b) - ms(a)) / DIA);
export const diaDaSemana = d => new Date(ms(d)).getUTCDay();
export const inicioDoMes = d => d.slice(0, 8) + '01';
export const fimDoMes = d => iso(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0));
export const fimDoMesAnterior = d => somarDias(inicioDoMes(d), -1);
export const fimDoAnoAnterior = d => `${+d.slice(0, 4) - 1}-12-31`;
export function somarMeses(d, n) {
  const a = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n, dia = +d.slice(8, 10);
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return iso(Date.UTC(a, m, Math.min(dia, ultimo)));
}
export function dataValida(d) {
  return /^\d{4}-\d{2}-\d{2}$/.test(d ?? '') && !Number.isNaN(ms(d)) && iso(ms(d)) === d;
}
/** Meses AAAA-MM entre duas datas, inclusive. */
export function meses(de, ate) {
  const saida = [];
  for (let m = inicioDoMes(de); m <= ate; m = somarMeses(m, 1)) saida.push(m.slice(0, 7));
  return saida;
}
/** Data e hora no fuso de São Paulo, a partir de um instante ISO. */
export function emSaoPaulo(instante) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(instante)).map(x => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

/** Último dia útil antes desta data. */
export function diaUtilAntes(data, feriados = []) {
  let d = somarDias(data, -1);
  while (diaDaSemana(d) % 6 === 0 || feriados.includes(d)) d = somarDias(d, -1);
  return d;
}

/** Pregão a que pertence um preço consultado neste instante. `feriados` são datas sem pregão. */
export function pregao(instante, feriados = [], { abre = '10:00', fecha = '18:30' } = {}) {
  const { data, hora } = emSaoPaulo(instante), util = d => diaDaSemana(d) % 6 !== 0 && !feriados.includes(d);
  if (util(data) && hora >= abre) return { data, encerrado: hora >= fecha };
  return { data: diaUtilAntes(data, feriados), encerrado: true };
}
