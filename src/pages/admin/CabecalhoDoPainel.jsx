import FiltroPeriodo from "../../components/FiltroPeriodo.jsx";
import { SituacaoDados } from "../../components/graficos/Graficos.jsx";

/** Faixa de abertura: título, nome da loja e filtro de período. */
export default function CabecalhoDoPainel({ titulo, lojaNome, filtro, dados }) {
  const { periodo, setPeriodo, ini, setIni, fim, setFim } = filtro;
  const classesDoCabecalho = "flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between";
  return (
    <header className={classesDoCabecalho}>
      <div className="min-w-0">
        <h1 className="page-title text-xl font-semibold tracking-tight text-[#012E46]">{titulo}</h1>
        <p className="text-xs text-[var(--pp-text-muted)]">{lojaNome || "Loja selecionada"}</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
        <FiltroPeriodo valor={periodo} onMudar={setPeriodo} ini={ini} fim={fim} onIni={setIni} onFim={setFim} />
        <SituacaoDados dados={dados} />
      </div>
    </header>
  );
}
