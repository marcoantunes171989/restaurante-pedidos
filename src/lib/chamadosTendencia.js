const UM_DIA = 86400000;

/**
 * Começo do gráfico de tendência dos chamados. Em "Tudo" (ou "Datas" sem início) o período
 * começa em 1970: o gráfico parte então do primeiro chamado, com pelo menos um dia.
 */
export function inicioDaTendencia(inicioMs, fimMs, chamados = []) {
  if (inicioMs > 0) return inicioMs;
  return chamados.reduce((menor, c) => (c.criadoMs > 0 && c.criadoMs < menor ? c.criadoMs : menor), fimMs - UM_DIA);
}
