// Pontos de fidelidade no caixa: a forma virtual "Pontos" e o saldo de cada cliente da base.

/** Acrescenta a forma virtual "Pontos" às formas do caixa; só existe com fidelidade ligada, cliente identificado e saldo para usar. */
export function formasComFormaPontos(formas, { fidelidadeLigada, telefone, saldoEmReais }) {
  const semSaldoParaUsar = !fidelidadeLigada || !telefone || saldoEmReais <= 0;
  if (semSaldoParaUsar) return formas;
  return [...formas, { id: "__pontos", nome: "Pontos", tipo: "pontos", pontos: true, maxValor: saldoEmReais }];
}

/** Cada cliente do cadastro com o saldo de pontos da fidelidade (null quando não há saldo registrado). */
export function clientesComSaldoDePontos(clientes, saldoPorTelefone) {
  return clientes.map((cliente) => ({ ...cliente, pontos: saldoPorTelefone?.[cliente.telefone] ?? null }));
}
