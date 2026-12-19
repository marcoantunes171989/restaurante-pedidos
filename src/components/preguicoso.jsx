import { Suspense, lazy } from "react";

// Aviso de espera mostrado enquanto o código da tela/janela é baixado.
function avisoDeCarregamento(rotulo, cobrirTela) {
  const posicao = cobrirTela
    ? "fixed inset-0 z-50 flex items-center justify-center gap-2.5 bg-white p-6 text-sm text-[#667085]"
    : "flex min-h-[8rem] w-full items-center justify-center gap-2.5 p-6 text-sm text-[#667085]";
  return (
    <div role="status" aria-label={rotulo} className={posicao}>
      <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-[#012E46]/15 border-t-[#012E46]" />
      {rotulo}
    </div>
  );
}

/**
 * Carrega uma tela ou janela só quando ela é usada (abertura do sistema mais
 * leve), levando o próprio aviso de espera para não trocar a tela inteira
 * enquanto o código chega.
 *
 * `tela = true`: a parte carregada é uma tela cheia que cobre tudo (ex.:
 * CashierPdv, "fixed inset-0"). O aviso também cobre a tela inteira, com o
 * mesmo fundo branco do tema do caixa (.pdv-tema --pp-surface); sem isso, no
 * primeiro acesso dava para ver a tela anterior com um spinner pequeno
 * "flutuando", trocado de repente pela tela cheia.
 */
export default function preguicoso(carregar, rotulo = "Abrindo…", { tela = false } = {}) {
  const Parte = lazy(carregar);
  return function Preguicoso(props) {
    return (
      <Suspense fallback={avisoDeCarregamento(rotulo, tela)}>
        <Parte {...props} />
      </Suspense>
    );
  };
}
