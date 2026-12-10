// Notas internas por conversa — validação PURA (sem rede). Usada pelas ações
// "nota_salvar" e "nota_remover" da Edge Function whatsapp-evolution.

export const NOTA_MAX = 1000;
export const NOTAS_POR_CONVERSA_MAX = 200;

/** Valida uma nota nova. Retorna { erro } ou { conversaId, texto, autor }. */
export function validarNota(body = {}) {
  const conversaId = Number(body.conversa_id);
  if (!Number.isInteger(conversaId) || conversaId <= 0) return { erro: "Conversa inválida." };
  const texto = String(body.texto ?? "").replace(/\r\n/g, "\n").trim().slice(0, NOTA_MAX);
  if (!texto) return { erro: "Escreva a nota." };
  const autor = String(body.autor ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || null;
  return { conversaId, texto, autor };
}

/** Valida o pedido de remoção. Retorna { erro } ou { id }. */
export function validarRemocaoNota(body = {}) {
  const id = Number(body.id);
  if (!Number.isInteger(id) || id <= 0) return { erro: "Nota inválida." };
  return { id };
}
