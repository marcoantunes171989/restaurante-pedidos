import { useEffect } from "react";
import { fetchMesas } from "../lib/supabase";
import { mensagemErroMesa } from "./acoesCadastrosBasicos.js";

// Mesas (migration 122): vêm por RPC escopada por loja, então a leitura é
// refeita sempre que a loja em foco muda ou quando o bootstrap termina.
// `aplicarErro` separa a falha REAL de carregamento (RPC/rede) de "zero mesas
// cadastradas": ela nunca some num catch silencioso.
export function useMesasDaLoja({ dbReady, lojaAtual, notify, aplicarMesas, aplicarErro }) {
  useEffect(() => {
    if (!dbReady) return undefined;
    let obsoleto = false;
    const atualizar = (lista, erro) => {
      if (obsoleto) return;
      aplicarMesas(lista);
      aplicarErro(erro);
    };
    (async () => {
      if (lojaAtual == null) {
        atualizar([], "");
        return;
      }
      try {
        atualizar(await fetchMesas(lojaAtual), "");
      } catch (falha) {
        if (obsoleto) return;
        const textoErro = mensagemErroMesa(falha, "Erro ao carregar mesas: ");
        atualizar([], textoErro);
        notify("error", textoErro);
      }
    })();
    return () => {
      obsoleto = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refaz só quando a loja ou o bootstrap mudam
  }, [dbReady, lojaAtual]);
}
