import { useState } from "react";
import FiltroPeriodo from "../../../components/FiltroPeriodo.jsx";
import AbaFinanceiro from "./AbaFinanceiro.jsx";
import AbaFiscal from "./AbaFiscal.jsx";
import AbaGeral from "./AbaGeral.jsx";
import AbaVendas from "./AbaVendas.jsx";
import "./dashboardPainel.css";

const ABAS = { geral: ["Resumo", AbaGeral], vendas: ["Vendas", AbaVendas], financeiro: ["Dinheiro", AbaFinanceiro], fiscal: ["Notas fiscais", AbaFiscal] };

/** Topo, abas e conteúdo do Dashboard. `filtro`: período e datas (useFiltroDePeriodo); `abas`: ids liberados para a loja. */
export default function DashboardPainel({ dados, filtro, abas = Object.keys(ABAS), abaInicial = "geral", abaixoDoTopo, carregando }) {
  const [escolhida, setAba] = useState(abaInicial);
  const aba = abas.includes(escolhida) ? escolhida : "geral";
  const Conteudo = ABAS[aba][1];
  return (
    <div className="dp">
      <div className="dp-pagina">
        <header className="dp-cabeca">
          <div>
            <h1>Dashboard</h1>
            <p className="dp-apoio">{dados.intervalo}, {dados.comparacao}.{dados.atualizado && ` ${dados.atualizado}.`}</p>
          </div>
          {filtro && <FiltroPeriodo valor={filtro.periodo} onMudar={filtro.setPeriodo} ini={filtro.ini} fim={filtro.fim} onIni={filtro.setIni} onFim={filtro.setFim} className="w-full lg:w-auto" />}
        </header>
        {abaixoDoTopo}
        <nav className="dp-abas" aria-label="Seções do Dashboard">
          {abas.map((id) => <button key={id} type="button" aria-current={id === aba ? "page" : undefined} onClick={() => setAba(id)}>{ABAS[id][0]}</button>)}
        </nav>
        {carregando || <Conteudo d={dados} abrirAba={setAba} />}
      </div>
    </div>
  );
}
