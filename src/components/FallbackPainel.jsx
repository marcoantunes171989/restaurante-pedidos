import { CarregandoTexto } from "./Estados.jsx";

// Fallback leve para envolver um <Suspense> na hora, sem passar pelo wrapper
// de componente de preguicoso.jsx — usado nos vários React.lazy() soltos do
// App.jsx que, sem Suspense PRÓPRIO, bolhavam para o Suspense raiz (main.jsx)
// e apagavam a tela inteira (cabeçalho, menu, tudo) em vez de só o painel
// sendo trocado.
export default function FallbackPainel({ rotulo = "Carregando…" }) {
  return <CarregandoTexto rotulo={rotulo} className="min-h-[8rem]" />;
}
