import { useState } from "react";

/** Período, data inicial e final escolhidos no filtro do topo. */
export function useFiltroDePeriodo(periodoInicial) {
  const [periodo, setPeriodo] = useState(periodoInicial);
  const [ini, setIni] = useState("");
  const [fim, setFim] = useState("");
  return { periodo, setPeriodo, ini, setIni, fim, setFim };
}
