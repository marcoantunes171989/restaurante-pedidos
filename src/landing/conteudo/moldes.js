// Moldes reaproveitados pelos blocos de conteúdo da landing: só montam objetos,
// não alteram nenhum texto.

// Cabeçalho de seção: selo, título em duas partes e descrição opcional.
export const moldeCabecalho = (badge, titulo, tituloAccent, desc) => ({ badge, titulo, tituloAccent, desc });

// Cartão simples (ícone, título e descrição).
export const moldeCartao = (icon, titulo, desc) => ({ icon, titulo, desc });

// Etapa numerada do fluxo do produto.
export const moldeEtapa = (numero, icon, titulo, desc) => ({ numero, icon, titulo, desc });

// Pergunta e resposta do FAQ.
export const moldeDuvida = (pergunta, resposta) => ({ pergunta, resposta });

// Imagem de tela real: caminho e texto alternativo.
export const moldeTela = (arquivo, alt) => ({ src: `/img/landing/telas/${arquivo}`, alt });

// Campo do formulário de contato.
export const moldeCampo = (label, placeholder) => ({ label, placeholder });

// Link do rodapé que aponta para uma seção da página.
export const moldeLinkInterno = (label, id) => ({ label, id });
