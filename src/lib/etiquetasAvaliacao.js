// Etiquetas da avaliação do pedido ("O que você mais gostou?"). As chaves são as
// mesmas aceitas pela função pub_pesquisa_satisfacao (migration 286).
export const ETIQUETAS_AVALIACAO = Object.freeze([
  { key: "sabor", label: "Sabor" },
  { key: "tempo", label: "Tempo de entrega" },
  { key: "embalagem", label: "Embalagem" },
  { key: "atendimento", label: "Atendimento" },
  { key: "preco", label: "Preço" },
]);

/** Rótulos legíveis das etiquetas gravadas (ignora chave desconhecida). */
export function rotulosDasEtiquetas(chaves) {
  return (Array.isArray(chaves) ? chaves : []).map((k) => ETIQUETAS_AVALIACAO.find((e) => e.key === k)?.label).filter(Boolean);
}
