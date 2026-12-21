import { useEffect, useState } from "react";
import { MODO_PERGUNTAR, buscarModoComprovante } from "../lib/comprovanteImpressaoParametro";

/** Modo de impressão do comprovante da empresa (migration 360). Sem resposta do banco: "perguntar". */
export function useModoComprovante(supabase, lojaId) {
  const [estado, setEstado] = useState({ lojaId: null, modo: MODO_PERGUNTAR });
  useEffect(() => {
    let ativo = true;
    buscarModoComprovante(supabase, lojaId)
      .then((modo) => { if (ativo) setEstado({ lojaId, modo: modo || MODO_PERGUNTAR }); })
      .catch(() => { if (ativo) setEstado({ lojaId, modo: MODO_PERGUNTAR }); });
    return () => { ativo = false; };
  }, [supabase, lojaId]);
  return estado.lojaId === lojaId ? estado.modo : MODO_PERGUNTAR;
}
