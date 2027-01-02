import { useEffect, useRef, useState } from "react";
import { usePreferenciasMenu } from "../lib/menuLateralPreferencias";

const SECOES_COM_FOCO_FISCAL = ["emissao-fiscal", "dados-fiscais-empresa"];
// Foco em texto: seção do cadastro. Foco com ids: as notas de um aviso, que só valem em Notas emitidas.
const focoValeNaSecao = (foco, secao) => (foco?.ids ? secao === "notas-fiscais" : SECOES_COM_FOCO_FISCAL.includes(secao));

// Menu lateral no celular (gaveta) mais as preferências de grupos fixos e
// recolhimento para ícones, salvas neste navegador. A gaveta fecha ao navegar.
export function useMenuDoAdmin(secao) {
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const botaoMenuRef = useRef(null);
  const prefMenu = usePreferenciasMenu();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- fecha a gaveta ao navegar
  useEffect(() => { setGavetaAberta(false); }, [secao]);
  return { menuMobileAberto: gavetaAberta, setMenuMobileAberto: setGavetaAberta, botaoMenuRef, prefMenu };
}

// Destaques que uma tela de destino recebe ao abrir e que somem quando o
// usuário sai dela: a aba da Configuração Fiscal, a aba "Atalhos do caixa"
// (que divide a tela com "Geral"), o foco do assistente "Ativar nota fiscal" e o
// fornecedor escolhido no Resumo, que abre Contas a Pagar filtrada:
// { lojaId, fornecedor, situacao, periodo }, com o período para quando voltar.
export function useDestaquesDaSecao(secaoAtual, { lojaId = null, notasDoAviso = null, limparNotasDoAviso = null } = {}) {
  const [fiscalAba, setFiscalAba] = useState(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- volta ao estado inicial quando a entrada muda; mover para a renderização mudaria a ordem das telas
  useEffect(() => { if (secaoAtual !== "config-fiscal") setFiscalAba(null); }, [secaoAtual]);
  const [abaAtalhos, setAbaAtalhos] = useState(false);
  if (abaAtalhos && secaoAtual !== "config") setAbaAtalhos(false);
  const [fiscalFoco, setFiscalFoco] = useState(notasDoAviso);
  useEffect(() => { limparNotasDoAviso?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- lido só ao abrir
  // Trocou a empresa em foco: as notas do aviso eram da anterior.
  const [lojaDoFoco, setLojaDoFoco] = useState(lojaId);
  if (lojaDoFoco !== lojaId) {
    setLojaDoFoco(lojaId);
    if (lojaDoFoco != null && fiscalFoco?.ids) setFiscalFoco(null);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- volta ao estado inicial quando a entrada muda; mover para a renderização mudaria a ordem das telas
    setFiscalFoco((foco) => (focoValeNaSecao(foco, secaoAtual) ? foco : null));
  }, [secaoAtual]);
  const [contasDe, setContasDe] = useState(null);
  // De volta a Fornecedores, só o filtro some: a tela reabre no Resumo, no mesmo período. Qualquer outro caminho limpa tudo.
  if (contasDe?.fornecedor && secaoAtual === "fornecedores") setContasDe({ ...contasDe, fornecedor: "" });
  else if (contasDe && secaoAtual !== "fornecedores" && !(contasDe.fornecedor && secaoAtual === "contas-pagar")) setContasDe(null);
  return { fiscalAba, setFiscalAba, abaAtalhos, setAbaAtalhos, fiscalFoco, setFiscalFoco, contasDe, setContasDe };
}

// Ctrl/Cmd + K alterna a paleta de comandos.
export function useAtalhoDaPaleta(alternar) {
  useEffect(() => {
    const aoTeclar = (evento) => {
      const teclaK = evento.key === "k" || evento.key === "K";
      if ((evento.ctrlKey || evento.metaKey) && teclaK) {
        evento.preventDefault();
        alternar();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- registra uma vez; `alternar` só usa o setter estável
  }, []);
}
