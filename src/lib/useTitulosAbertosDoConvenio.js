import { useEffect, useState } from "react";
import { fetchTitulosAbertosDoConvenio } from "./supabase";

/**
 * Títulos que consomem o limite da empresa conveniada. Relê a cada empresa ou conta (`chave`).
 * Devolve null enquanto não sabe (sem empresa, carregando ou falha): sem aviso, o banco ainda recusa.
 */
export function useTitulosAbertosDoConvenio(empresaId, chave) {
  const [lido, setLido] = useState(null);
  useEffect(() => {
    if (!empresaId) return undefined;
    let vivo = true;
    const ler = async () => {
      const titulos = await fetchTitulosAbertosDoConvenio(empresaId);
      if (vivo) setLido({ empresaId, titulos });
    };
    ler().catch(() => { if (vivo) setLido(null); });
    return () => { vivo = false; };
  }, [empresaId, chave]);
  return lido && lido.empresaId === empresaId ? lido.titulos : null;
}
