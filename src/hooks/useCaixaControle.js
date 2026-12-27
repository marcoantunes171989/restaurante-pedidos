import { useCallback, useEffect, useState } from "react";
import { fetchCaixaPolitica, fetchPdvs } from "../lib/supabase";

// Política do caixa (Sim/Não) e PDVs da loja em foco (migration 360).
// politica = null enquanto carrega ou quando a loja ainda não definiu (comportamento de antes).
// O estado guarda a loja a que os dados pertencem: ao trocar de loja, os da anterior nunca aparecem.
const VAZIO = { lojaId: null, politica: null, pdvs: [] };

export function useCaixaControle(lojaAtual) {
  const [dados, setDados] = useState(VAZIO);
  const [lojaConsultada, setLojaConsultada] = useState(null); // já respondeu, com sucesso ou não
  useEffect(() => {
    let vivo = true;
    if (lojaAtual == null) return undefined;
    Promise.all([fetchCaixaPolitica(lojaAtual), fetchPdvs(lojaAtual)])
      .then(([politica, pdvs]) => { if (vivo) setDados({ lojaId: lojaAtual, politica, pdvs }); })
      .catch(() => {})
      .finally(() => { if (vivo) setLojaConsultada(lojaAtual); });
    return () => { vivo = false; };
  }, [lojaAtual]);

  const daLoja = dados.lojaId === lojaAtual;
  const setCaixaPolitica = useCallback((politica) => setDados((d) => ({ ...d, lojaId: lojaAtual, politica })), [lojaAtual]);
  const setPdvs = useCallback((pdvs) => setDados((d) => ({ ...d, lojaId: lojaAtual, pdvs })), [lojaAtual]);
  return { caixaPolitica: daLoja ? dados.politica : null, setCaixaPolitica, pdvs: daLoja ? dados.pdvs : VAZIO.pdvs, setPdvs, controleConsultado: lojaConsultada === lojaAtual };
}
