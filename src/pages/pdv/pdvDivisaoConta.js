// Cálculos da tela "dividir a conta" (PdvReceberDividido), sem estado nem React.

const arredondar2 = (n) => Math.round(n * 100) / 100;

/** Cota por pessoa arredondada para BAIXO em centavos; o resto vai para a última parte. */
export function cotaParaBaixo(total, pessoas) {
  const centavos = Math.round((Number(total) || 0) * 100);
  const n = Math.floor(Number(pessoas) || 0);
  if (centavos <= 0 || n <= 0) return 0;
  return Math.floor(centavos / n) / 100;
}

/** Cada produto com o que já foi pago dele (`qtdAberta` vem da conta; sem ela, tudo está em aberto). */
export function produtosComSaldo(itens) {
  return itens.map((item) => {
    const quantidade = Number(item.quantity) || 0;
    const aberta = Math.min(Number(item.qtdAberta ?? quantidade), quantidade);
    const pagaBruta = quantidade - aberta;
    const quitado = aberta < 0.005;
    const nadaPago = pagaBruta < 0.005;
    const valorLinha = Number(item.total) || 0;
    let totalAberto = 0;
    if (!quitado) totalAberto = nadaPago ? valorLinha : arredondar2((valorLinha * aberta) / quantidade);
    return { ...item, aberta, paga: nadaPago ? 0 : pagaBruta, quitado, totalAberto };
  });
}

/** Partes iguais: a última parte absorve o centavo que sobra da divisão. */
export function partesIguaisDaConta({ pessoas, total, pagamentos }) {
  const cota = cotaParaBaixo(total, pessoas);
  const partes = [];
  let acumulado = 0;
  for (let numero = 1; numero <= pessoas; numero++) {
    const valor = numero === pessoas ? arredondar2(total - acumulado) : arredondar2(cota);
    acumulado += valor;
    const doNumero = pagamentos.filter((pagamento) => pagamento.parte === numero);
    const jaPago = doNumero.reduce((soma, pagamento) => soma + (Number(pagamento.valor) || 0), 0);
    partes.push({ numero, valor, quitada: jaPago >= valor - 0.009, forma: doNumero[0]?.forma || null });
  }
  return partes;
}

/** Cota de cada item compartilhado: sobre o produto inteiro, limitada ao que ainda falta dele. */
export function valorDoItemCompartilhado(selecionados, pessoas) {
  if (!(pessoas > 0)) return 0;
  const soma = selecionados.reduce(
    (acumulado, item) => acumulado + Math.min((Number(item.total) || 0) / pessoas, item.totalAberto),
    0,
  );
  return arredondar2(soma);
}

/** Texto que acompanha o pagamento da parte (nome de quem pagou + descrição do modo). */
export function rotuloDoModo({ modo, parteAtual, pessoas, percentual }) {
  if (modo === "partesIguais") return `Parte ${parteAtual.numero} de ${pessoas}`;
  if (modo === "porPercentual") return `${percentual}% da conta`;
  if (modo === "itemCompartilhado") return `1 de ${pessoas} pessoas`;
  return null;
}
