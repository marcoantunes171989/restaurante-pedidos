// Mantém o Dashboard em dia enquanto está aberto. Pedidos já chegam ao vivo pelo App; aqui cuidamos do
// que a tela busca sozinha (lançamentos, notas e meta), sem apagar os gráficos enquanto relê.
import { useEffect, useState } from "react";
import { ehDominioProducao } from "../../../lib/ehDominioProducao.js";
import { ambienteNfceDaLoja } from "../../../lib/fiscal/emissaoPdv.js";
import { NOTAS_POR_LEITURA, juntarNotas, lerNotasDesde, listarDocumentosFiscais } from "../../../lib/fiscal/notasFiscais.js";
import { fetchLojaFiscalEmitente } from "../../../lib/supabase.js";

export const CARREGANDO = { situacao: "carregando" };

/** Número que muda a cada `ms` com a aba visível, e quando a pessoa volta para ela. */
export function useRelogio(ms) {
  const [marca, setMarca] = useState(() => Date.now());
  useEffect(() => {
    const bater = () => { if (document.visibilityState === "visible") setMarca(Date.now()); };
    const relogio = setInterval(bater, ms);
    document.addEventListener("visibilitychange", bater);
    return () => { clearInterval(relogio); document.removeEventListener("visibilitychange", bater); };
  }, [ms]);
  return marca;
}

/** O valor, só depois de ficar `ms` sem mudar (várias vendas seguidas viram uma releitura). */
export function useDepoisDeParar(valor, ms) {
  const [parado, setParado] = useState(valor);
  useEffect(() => {
    const espera = setTimeout(() => setParado(valor), ms);
    return () => clearTimeout(espera);
  }, [valor, ms]);
  return parado;
}

/** Muda quando um lançamento da loja é criado, alterado ou excluído. */
export function useAvisoDeLancamentos(supabase, lojaId) {
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (!supabase?.channel || lojaId == null) return undefined;
    const canal = supabase.channel(`dashboard-lancamentos-${lojaId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tab_lancamentos" }, () => setVez((v) => v + 1))
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [supabase, lojaId]);
  return vez;
}

/**
 * Trocar de chave (loja ou período) mostra "carregando"; mudar só a versão relê por trás e mantém o que está
 * na tela. Uma releitura que falha também mantém o último dado bom.
 */
export function useBusca(chave, versao, buscar) {
  const [resposta, setResposta] = useState({ chave: null });
  useEffect(() => {
    if (!chave) return undefined;
    let vivo = true;
    const anterior = resposta.chave === chave && resposta.dado.situacao !== "erro" ? resposta.dado : null;
    buscar(anterior)
      .then((dado) => { if (vivo) setResposta({ chave, dado: { ...dado, em: Date.now() } }); })
      .catch(() => { if (vivo && !anterior) setResposta({ chave, dado: { situacao: "erro" } }); });
    return () => { vivo = false; };
    // Só a chave e a versão pedem nova leitura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, versao]);
  return resposta.chave === chave ? resposta.dado : CARREGANDO;
}

/** Primeira vez: o período todo. Depois: só as mais recentes, juntadas às já lidas (poupa tráfego). */
export async function buscarNotas(supabase, lojaId, desde, anterior) {
  if (anterior?.situacao === "ok") {
    const recentes = await listarDocumentosFiscais(supabase, lojaId, { limite: NOTAS_POR_LEITURA });
    return { ...anterior, notas: juntarNotas(recentes, anterior.notas) };
  }
  // Em homologação as notas de teste contam; na produção, só as que valem.
  const emitente = ehDominioProducao() ? null : await fetchLojaFiscalEmitente(lojaId);
  const ambiente = ambienteNfceDaLoja(emitente) === "homologacao" ? "homologacao" : "producao";
  const { notas, coberto } = await lerNotasDesde(supabase, lojaId, desde);
  return { situacao: coberto ? "ok" : "incompleto", notas, ambiente };
}
