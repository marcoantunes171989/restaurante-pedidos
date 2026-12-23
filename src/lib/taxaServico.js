// Taxa de serviço (10%) só vale para consumo com atendimento de salão. Ficam de
// fora a venda balcão e o pedido externo de retirada ou entrega: o cliente
// confirma no cardápio o valor sem a taxa, e o caixa cobra esse mesmo valor.
// Rótulos: "Balcão" (PDV) e, de CardapioPublico.enviar(), "Externo · Retirada" / "Externo · Entrega".
// A mesma regra está no banco (migration 363) — mudar nos dois lugares.
const SEM_TAXA = /^(Externo · (Retirada|Entrega)\b|Balc[aã]o$)/i;

export function cobraTaxaServico(mesa) {
  return !SEM_TAXA.test(String(mesa ?? "").trim());
}
