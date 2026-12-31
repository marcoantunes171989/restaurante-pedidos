import { useEffect, useState } from "react";
import { ATENDIMENTO_COMPLETO, buscarAtendimentoCaixa } from "../lib/atendimentoCaixa";

/** Layout do caixa da empresa (migration 417). Sem resposta do banco: "completo". */
export function useAtendimentoCaixa(supabase, lojaId) {
  const [estado, setEstado] = useState({ lojaId: null, modo: ATENDIMENTO_COMPLETO });
  useEffect(() => {
    let ativo = true;
    buscarAtendimentoCaixa(supabase, lojaId)
      .then((modo) => { if (ativo) setEstado({ lojaId, modo: modo || ATENDIMENTO_COMPLETO }); })
      .catch(() => { if (ativo) setEstado({ lojaId, modo: ATENDIMENTO_COMPLETO }); });
    return () => { ativo = false; };
  }, [supabase, lojaId]);
  return estado.lojaId === lojaId ? estado.modo : ATENDIMENTO_COMPLETO;
}
