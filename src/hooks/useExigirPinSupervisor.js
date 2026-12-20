import { useEffect, useState } from "react";
import { buscarConfigPinSupervisor } from "../lib/pinSupervisorParametro";

/**
 * A empresa exige PIN de supervisor? (migration 357; padrão desmarcado)
 * Enquanto não responde, ou se o banco não tem a 357 / a consulta falha, vale o comportamento
 * antigo (exige) — nunca libera uma ação sem PIN por engano.
 */
export function useExigirPinSupervisor(supabase, lojaId) {
  const [estado, setEstado] = useState({ lojaId: null, exigir: true });
  useEffect(() => {
    let ativo = true;
    buscarConfigPinSupervisor(supabase, lojaId)
      .then((c) => { if (ativo) setEstado({ lojaId, exigir: c ? c.exigir : true }); })
      .catch(() => { if (ativo) setEstado({ lojaId, exigir: true }); });
    return () => { ativo = false; };
  }, [supabase, lojaId]);
  return estado.lojaId === lojaId ? estado.exigir : true;
}
