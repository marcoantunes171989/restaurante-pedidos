import PdvDesconto from "./PdvDesconto";
import PdvAcrescimo from "./PdvAcrescimo";
import PdvCupom from "./PdvCupom";

/** Janela de ajuste aberta: desconto (F5), acréscimo (F6) ou cupom (F7). Os três recebem o mesmo contexto da conta. */
export default function PdvJanelasDeAjuste({ aberto, desconto, acrescimo, cupom }) {
  if (aberto === "desconto") return <PdvDesconto {...desconto} />;
  if (aberto === "acrescimo") return <PdvAcrescimo {...acrescimo} />;
  if (aberto === "cupom") return <PdvCupom {...cupom} />;
  return null;
}
