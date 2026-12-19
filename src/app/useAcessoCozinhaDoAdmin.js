import { useEffect } from "react";
import { ACESSO_COZINHA, aoAcionarCozinhaAdmin, decidirAcessoCozinhaAdmin } from "../lib/adminCozinhaNav";
import { canAccess } from "./pedidoUtil";

// Entrada do painel da cozinha a partir do admin: devolve `irParaCozinha` e
// vigia a aba "kitchen" para expulsar quem perdeu a permissão ou o plano.
export function useAcessoCozinhaDoAdmin({
  usuario, planoCtx, abaAtiva, notificar, irParaFallbackSeguro,
  definirSetorInicial, definirBloqueadaPorPlano, definirAbaAtiva,
  // Entradas do plano que religam a vigilância (mesmos gatilhos de antes).
  assinaturaAtual, planoAtual, planoModulos, isSuperAdmin, liberacoesAtuais,
}) {
  function irParaCozinha(setorId) {
    const abrirPainel = () => {
      definirBloqueadaPorPlano(false);
      definirAbaAtiva("kitchen");
    };
    return aoAcionarCozinhaAdmin(usuario, planoCtx, {
      setorId: setorId ?? null,
      setSetor: definirSetorInicial,
      abrirPainel,
      onSemPermissao: () => notificar("error", "Sem permissão para acessar o painel da cozinha."),
      onBloqueadoPlano: () => {
        definirBloqueadaPorPlano(true);
        if (!canAccess(usuario, "admin")) definirAbaAtiva("kitchen");
      },
    });
  }

  useEffect(() => {
    if (!usuario || abaAtiva !== "kitchen") return;
    const { estado } = decidirAcessoCozinhaAdmin(usuario, planoCtx);
    if (estado === ACESSO_COZINHA.NEGADO_PERMISSAO) {
      irParaFallbackSeguro(usuario);
    } else if (estado === ACESSO_COZINHA.BLOQUEADO_PLANO) {
      definirBloqueadaPorPlano(true);
      if (canAccess(usuario, "admin")) definirAbaAtiva("admin");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mesmos gatilhos de antes
  }, [usuario, abaAtiva, assinaturaAtual, planoAtual, planoModulos, isSuperAdmin, liberacoesAtuais]);

  return { irParaCozinha };
}
