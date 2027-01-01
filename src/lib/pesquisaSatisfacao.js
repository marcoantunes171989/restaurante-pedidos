// Pesquisa de satisfação do WhatsApp (migration 314): opções e prévia da mensagem. Os resultados ficam em Resultados › Satisfação.

export const ATRASOS = [15, 30, 60, 120];
export const MENSAGEM_PADRAO = "Oi{nome}! Como foi o seu pedido {pedido}? 😊\n\nResponda com uma nota de *1 a 5* (5 = excelente). Sua opinião ajuda a {loja} a melhorar!";


/** Mensagem de exemplo (mesmos marcadores do servidor). */
export function previaPesquisa({ nome = "Maria", pedido = "#42", loja = "sua loja", modelo = "" } = {}) {
  return (String(modelo || "").trim() || MENSAGEM_PADRAO)
    .replace(/\{nome\}/gi, nome ? `, ${nome}` : "").replace(/\{pedido\}/gi, pedido).replace(/\{loja\}/gi, loja);
}

