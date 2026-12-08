import { useEffect } from "react";
import { useVersaoApp } from "./useVersaoApp.js";
import { useAtualizacaoAutomatica, registrarAvisoProprio } from "./atualizacaoAutomatica.js";
import { vendaEmAndamento, campoFocadoComTexto, janelaAbertaNaTela } from "../pages/pdv/pdvVendaEmAndamento.js";

/**
 * Tudo que uma tela de CAIXA precisa para se atualizar sozinha com segurança (CashierPdv e Venda PDV):
 * confere a versão, junta o estado da venda da tela com as redes de segurança da página (campo com texto,
 * janela aberta) e liga a atualização automática. Também esconde o aviso geral (a tela mostra o próprio).
 * @param {object} estadoVenda estado da tela, no formato de motivosVendaEmAndamento
 * @param {object} [opcoes] repassadas a useVersaoApp/useAtualizacaoAutomatica (tempos, só em testes)
 */
export function useAtualizacaoCaixa(estadoVenda, opcoes = {}) {
  const versaoApp = useVersaoApp(opcoes.intervaloMs ? { intervaloMs: opcoes.intervaloMs } : undefined);
  const emAndamento = vendaEmAndamento({
    ...estadoVenda,
    // As verificações da página só valem (e só custam) quando há versão nova.
    campoComTexto: versaoApp.desatualizada && campoFocadoComTexto(),
    janelaNaTela: versaoApp.desatualizada && janelaAbertaNaTela(),
  });
  const auto = useAtualizacaoAutomatica({
    desatualizada: versaoApp.desatualizada, publicada: versaoApp.publicada, emAndamento,
    ...(opcoes.ociosoMs ? { ociosoMs: opcoes.ociosoMs } : {}),
    ...(opcoes.contagemSeg ? { contagemSeg: opcoes.contagemSeg } : {}),
  });
  useEffect(() => registrarAvisoProprio(), []);
  return { versaoApp, auto, emAndamento };
}
