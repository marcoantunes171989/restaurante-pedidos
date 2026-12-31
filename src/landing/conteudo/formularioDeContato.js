// Textos do formulário de contato (LeadForm.jsx).
import { moldeCampo } from "./moldes";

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
