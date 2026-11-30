import { Suspense, lazy } from "react";

// Tela ou janela baixada só quando é usada (abertura do sistema mais leve). Leva o próprio aviso de espera,
// para não trocar a tela inteira enquanto o código chega.
//
// `tela` = true: a parte carregada é uma tela cheia que cobre tudo (ex.: CashierPdv,
// "fixed inset-0"). Nesse caso o fallback também cobre a tela inteira com o MESMO
// fundo branco do tema do caixa (.pdv-tema --pp-surface), em vez do spinner pequeno
// "flutuando" sobre a tela anterior por trás — sem isso, no primeiro acesso (chunk
// ainda não baixado) dava pra ver um flash: tela de trás + spinner pequeno,
// substituído de repente pela tela cheia do caixa.
export default function preguicoso(carregar, rotulo = "Abrindo…", { tela = false } = {}) {
  const Parte = lazy(carregar);
  return function Preguicoso(props) {
    return (
      <Suspense fallback={tela ? (
        <div role="status" aria-label={rotulo} className="fixed inset-0 z-50 flex items-center justify-center gap-2.5 bg-white p-6 text-sm text-[#667085]">
          <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-[#012E46]/15 border-t-[#012E46]" />
          {rotulo}
        </div>
      ) : (
        <div role="status" aria-label={rotulo} className="flex min-h-[8rem] w-full items-center justify-center gap-2.5 p-6 text-sm text-[#667085]">
          <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-[#012E46]/15 border-t-[#012E46]" />
          {rotulo}
        </div>
      )}>
        <Parte {...props} />
      </Suspense>
    );
  };
}
