// Fallback leve para envolver um <Suspense> na hora, sem passar pelo wrapper
// de componente de preguicoso.jsx — usado nos vários React.lazy() soltos do
// App.jsx que, sem Suspense PRÓPRIO, bolhavam para o Suspense raiz (main.jsx)
// e apagavam a tela inteira (cabeçalho, menu, tudo) em vez de só o painel
// sendo trocado.
export default function FallbackPainel({ rotulo = "Carregando…" }) {
  return (
    <div role="status" aria-label={rotulo} className="flex min-h-[8rem] w-full items-center justify-center gap-2.5 p-6 text-sm text-[#667085]">
      <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-[#012E46]/15 border-t-[#012E46]" />
      {rotulo}
    </div>
  );
}
