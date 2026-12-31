// Moldes dos textos da landing: só montam objetos.

// Cabeçalho em duas partes, com selo e descrição (janela de novidades).
export const moldeCabecalho = (badge, titulo, tituloAccent, desc) => ({ badge, titulo, tituloAccent, desc });

// Item com título e descrição; o ícone só é usado na janela de novidades.
export const moldeCartao = (icon, titulo, desc) => ({ icon, titulo, desc });
export const moldeItem = (titulo, desc) => ({ titulo, desc });

// Pergunta e resposta das dúvidas.
export const moldeDuvida = (pergunta, resposta) => ({ pergunta, resposta });

// Campo do formulário de contato.
export const moldeCampo = (label, placeholder) => ({ label, placeholder });
