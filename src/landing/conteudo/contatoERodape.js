// Contato (chamada final e formulário), rodapé e termos de SEO.
import { moldeCampo, moldeLinkInterno } from "./moldes";

const TEXTOS_DA_CHAMADA_FINAL = {
  titulo:
    "Pronto para transformar",
  tituloAccent:
    "a gestão do seu restaurante?",
  desc:
    "Conte como funciona sua operação e veja, em uma apresentação personalizada, como o Pedido Prime pode conectar atendimento, produção, caixa e gestão.",
  ctaPrimario:
    "Agendar uma apresentação",
  ctaSecundario:
    "Prefiro falar pelo WhatsApp",
};

export const CTA_FINAL = TEXTOS_DA_CHAMADA_FINAL;

const CAMPOS_DO_FORMULARIO = {
  nome: moldeCampo("Seu nome", "Como podemos te chamar?"),
  estabelecimento: moldeCampo("Nome do restaurante", "Nome do seu estabelecimento"),
  whatsapp: moldeCampo("WhatsApp", "(11) 98765-4321"),
  email: moldeCampo("E-mail (opcional)", "voce@exemplo.com"),
  mesas: moldeCampo("Número de mesas (opcional)", "Ex.: 12"),
};

const ERROS_DO_FORMULARIO = {
  nome: "Informe seu nome.",
  estabelecimento: "Informe o nome do seu restaurante.",
  whatsapp: "Informe um WhatsApp válido, com DDD.",
  email: "Informe um e-mail válido ou deixe em branco.",
};

export const LEAD_FORM = {
  gatilho: "Quero uma proposta",
  titulo: "Vamos profissionalizar seu atendimento",
  desc: "Preencha seus dados — um consultor entra em contato para entender sua operação e indicar o plano ideal.",
  campos: CAMPOS_DO_FORMULARIO,
  erros: ERROS_DO_FORMULARIO,
  aceite:
    "Quero receber mensagens do Pedido Prime no meu WhatsApp sobre o sistema, inclusive automáticas. Posso parar quando quiser respondendo PARAR.",
  cta: "Enviar meus dados",
  enviando: "Enviando...",
  sucessoTitulo: "Dados enviados com sucesso!",
  sucessoDesc: "Um consultor do Pedido Prime vai falar com você em breve.",
  erroGenerico: "Não foi possível enviar agora. Tente novamente em instantes.",
};

/* ------------------------------------------------------------------ */
/* Rodapé e SEO                                                        */
/* ------------------------------------------------------------------ */

// Coluna do rodapé: título e lista de links.
const montarColuna = (titulo, links) => ({ titulo, links });

const COLUNA_SOLUCOES = montarColuna("Soluções", [
  moldeLinkInterno("PDV", "solucoes"),
  moldeLinkInterno("Gestão de pedidos", "solucoes"),
  moldeLinkInterno("Estoque", "solucoes"),
  moldeLinkInterno("Clientes e fidelidade", "solucoes"),
  moldeLinkInterno("Relatórios", "solucoes"),
]);

const COLUNA_RECURSOS = montarColuna("Recursos", [
  moldeLinkInterno("Painel de cozinha", "dispositivos"),
  moldeLinkInterno("Cardápio digital", "dispositivos"),
  moldeLinkInterno("Nota fiscal (NFC-e e NF-e)", "nota-fiscal"),
  moldeLinkInterno("Financeiro", "recursos"),
  moldeLinkInterno("Copiloto de gestão", "recursos"),
]);

const COLUNA_EMPRESA = montarColuna("Empresa", [
  moldeLinkInterno("Sobre", "segmentos"),
  moldeLinkInterno("Soluções", "planos"),
  moldeLinkInterno("Contato", "contato"),
]);

// Links de suporte: um para um endereço fixo, outro que abre o WhatsApp.
const linkParaEndereco = (label, href) => ({ label, href });
const linkParaWhatsapp = (label) => ({ label, whatsapp: true });

const COLUNA_SUPORTE = montarColuna("Suporte", [
  linkParaEndereco("Central de ajuda", "/ajuda/"),
  linkParaWhatsapp("Fale com suporte"),
]);

export const FOOTER = {
  tagline: "Tecnologia que impulsiona restaurantes para o futuro.",
  colunas: [COLUNA_SOLUCOES, COLUNA_RECURSOS, COLUNA_EMPRESA, COLUNA_SUPORTE],
};

const TERMOS_DE_BUSCA = [
  "sistema para restaurante",
  "sistema gastronômico",
  "cardápio digital",
  "QR Code para restaurante",
  "gestão de restaurantes",
  "PDV para restaurante",
  "plataforma gastronômica",
  "automação para restaurantes",
];

export const SEO_TERMOS = TERMOS_DE_BUSCA;
