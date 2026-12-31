// Ações dos botões e links da landing.
import { linkWhatsappConsultor } from "../config/contato.js";
import { LINK_EM_NOVA_ABA } from "./atributosDeLink.js";
import { NOME_SISTEMA } from "./content.js";
import { goTo } from "./utils.js";

// Link que rola até a seção sem mudar o endereço da página.
export const linkParaSecao = (id) => ({
  href: `#${id}`,
  onClick: (evento) => {
    evento.preventDefault();
    goTo(id);
  },
});

export const linkDoWhatsapp = (texto = `Olá! Tenho interesse no ${NOME_SISTEMA} e gostaria de uma demonstração.`) => ({
  href: linkWhatsappConsultor(texto),
  ...LINK_EM_NOVA_ABA,
});

// Entra pela rota da SPA; com Ctrl ou botão do meio, o navegador abre em outra aba.
export const linkParaLogin = (navigate) => ({
  href: "/login",
  onClick: (evento) => {
    if (!navigate || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    evento.preventDefault();
    navigate("/login");
  },
});
