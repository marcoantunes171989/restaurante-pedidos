import { useState } from "react";
import { rotuloPeriodoSelecionado } from "../../../lib/periodos.js";

/** O período de uma tela do WhatsApp. `sobre(datas, loja)`: a origem dos dados que vai no Excel e no PDF. */
export function usePeriodo() {
  const [periodo, setPeriodo] = useState("30");
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  const rotulo = rotuloPeriodoSelecionado(periodo, ini, fim);
  return {
    periodo, ini, fim, chave: `${periodo}:${ini}:${fim}`,
    filtro: { valor: periodo, onMudar: setPeriodo, ini, fim, onIni: setIni, onFim: setFim },
    sobre: (datas, loja) => (semPeriodo) => [["Empresa", loja || "Restaurante"], semPeriodo ? ["Situação", "de agora"] : ["Período", datas === rotulo ? rotulo : `${datas} (${rotulo.toLowerCase()})`]],
  };
}
