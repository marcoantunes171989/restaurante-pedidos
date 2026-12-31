// Textos da janela "Em breve" (PopupNovidades.jsx). Desde 31/12/2026 ela não abre na página:
// a seção Novidades ficou no lugar. Para voltar, inclua <PopupNovidades /> em LandingPage.jsx.
import { moldeCabecalho, moldeCartao } from "./moldes";

// Acrescenta campos extras ao final de um objeto-base.
const acrescentar = (base, extras) => ({ ...base, ...extras });

const PONTOS_DO_ATENDENTE_IA = /** @type {string[]} */ ([
  `Pedido montado a partir do cardápio da loja`,
  `Preço, horário e opções conferidos pelo sistema`,
  `Avisos do andamento do pedido para o cliente`,
  "Funciona com o número de WhatsApp da própria loja",
]);

const ITENS_EM_BREVE = [
  moldeCartao("bike", "Integração com iFood", "Os pedidos do iFood integrados à operação do Pedido Prime."),
  acrescentar(
    moldeCartao(
      "messageCircle",
      "Atendente com IA no WhatsApp",
      "O cliente faz o pedido conversando com a IA no WhatsApp do estabelecimento. Ela tira dúvidas sobre o cardápio, monta o pedido e o envia para a operação. Atendimento mais rápido, sem fila no telefone.",
    ),
    { pontos: PONTOS_DO_ATENDENTE_IA },
  ),
];

// Anúncio de recursos futuros, pedido pelo responsável em 29 e 30/11/2026 e
// limitado ao iFood por ele em 03/12/2026. O WhatsApp com IA segue em
// desenvolvimento (worktree pp-whatsapp-evolution, migration 239); o texto
// descreve só o que está sendo construído: a IA monta o pedido a partir do
// cardápio, o sistema confere preço, horário e opções, o cliente recebe
// avisos do andamento e cada loja usa o próprio número.
export const EM_BREVE = { selo: "Em breve", itens: ITENS_EM_BREVE };

// A chave de cada resumo é o título do item correspondente em EM_BREVE.itens.
const RESUMOS_DO_POPUP = {
  "Integração com iFood":
    "Os pedidos do iFood entram direto na operação do Pedido Prime.",
  "Atendente com IA no WhatsApp":
    "O cliente conversa com a IA no WhatsApp da loja, tira dúvidas sobre o cardápio e faz o pedido, que é conferido pelo sistema e enviado para a operação.",
};

// Pop-up de novidades (pedido do responsável em 30/11 e 01/12/2026): abre 2 s
// após o carregamento da página inicial (URL "/"), uma vez por carregamento
// ou atualização. Em outros endereços que também exibem a landing (por
// exemplo, um link digitado errado) ele não abre.
const { badge: seloDoPopup, titulo: tituloDoPopup, tituloAccent: destaqueDoPopup, desc: descDoPopup } = moldeCabecalho(
  "Em breve no Pedido Prime",
  "Novidades chegando",
  "para o seu restaurante.",
  "Estamos preparando duas novidades para deixar o atendimento ainda mais rápido.",
);
const BOTOES_DO_POPUP = { cta: "Quero saber mais", fechar: "Agora não" };

const TEXTOS_DO_POPUP = {
  atrasoMs: 2_000,
  selo: seloDoPopup,
  titulo: tituloDoPopup,
  tituloAccent: destaqueDoPopup,
  desc: descDoPopup,
  resumos: RESUMOS_DO_POPUP,
  ...BOTOES_DO_POPUP,
};

export const POPUP_NOVIDADES = TEXTOS_DO_POPUP;
