// Moldes dos textos da landing: só montam objetos.

// Item com título e descrição.
export const moldeItem = (titulo, desc) => ({ titulo, desc });

// Pergunta e resposta das dúvidas.
export const moldeDuvida = (pergunta, resposta) => ({ pergunta, resposta });

// Campo do formulário de contato.
export const moldeCampo = (label, placeholder) => ({ label, placeholder });
