import { useCallback, useEffect, useMemo, useState } from "react";
import { caixaDoComputador, caixasAbertosDaLoja, lembrarCaixa, lerCaixaLembrado } from "../lib/caixaDoComputador.js";

// Caixa em uso neste computador. `noPdv`: só as telas de venda fixam o caixa; olhar o painel não fixa nada.
export function useCaixaDoComputador({ caixas, lojaId, noPdv }) {
  const abertos = useMemo(() => caixasAbertosDaLoja(caixas, lojaId), [caixas, lojaId]);
  const [uso, setUso] = useState({ lojaId: null, id: null });
  const emUsoId = uso.lojaId === lojaId ? uso.id : null;
  const situacao = caixaDoComputador({ abertos, emUsoId, lembradoId: abertos.length > 1 ? lerCaixaLembrado(lojaId) : null });
  const { caixa } = situacao;

  // Ajuste durante a renderização: fixa o caixa resolvido no PDV e esquece quando a loja não tem mais nenhum aberto.
  if (caixa && noPdv && emUsoId !== caixa.id) setUso({ lojaId, id: caixa.id });
  if (!abertos.length && emUsoId != null) setUso({ lojaId, id: null });

  const fixado = emUsoId != null && caixa?.id === emUsoId ? emUsoId : null;
  useEffect(() => { if (fixado != null) lembrarCaixa(lojaId, fixado); }, [lojaId, fixado]);

  const usarCaixa = useCallback((id) => { lembrarCaixa(lojaId, id); setUso({ lojaId, id }); }, [lojaId]);
  return { abertos, usarCaixa, ...situacao };
}
