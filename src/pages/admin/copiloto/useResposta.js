import { useMemo } from "react";
import { montarContexto } from "./contexto.js";
import { interpretar, naoEntendida } from "./motor.js";

/** A resposta de uma pergunta, calculada com os dados de agora. `dados`: { orders, products, pesquisas }. */
export function useResposta(mensagem, { orders, products, pesquisas }) {
  return useMemo(
    () => interpretar(mensagem.pergunta, montarContexto({ orders, products, pesquisas, mensagem })) || naoEntendida(),
    [mensagem, orders, products, pesquisas],
  );
}
