import { useState } from "react";
import AbaFinanceiro from "./AbaFinanceiro.jsx";
import AbaFiscal from "./AbaFiscal.jsx";
import AbaGeral from "./AbaGeral.jsx";
import AbaVendas from "./AbaVendas.jsx";
import "./dashboardPainel.css";

const ABAS = { geral: ["Visão geral", AbaGeral], vendas: ["Vendas", AbaVendas], financeiro: ["Financeiro", AbaFinanceiro], fiscal: ["Fiscal", AbaFiscal] };

/** Topo, abas e conteúdo do Dashboard. `periodos`: [{ rotulo, ativo, escolher }]; `abas`: ids liberados para a loja. */
export default function DashboardPainel({ dados, periodos, abas = Object.keys(ABAS), abaInicial = "geral", abaixoDoTopo, carregando }) {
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
          <div className="dp-periodos" role="group" aria-label="Período">
            {periodos.map((p) => <button key={p.rotulo} type="button" aria-pressed={p.ativo} onClick={p.escolher}>{p.rotulo}</button>)}
          </div>
        </header>
        {abaixoDoTopo}
        <nav className="dp-abas" aria-label="Seções do Dashboard">
          {abas.map((id) => <button key={id} type="button" aria-current={id === aba ? "page" : undefined} onClick={() => setAba(id)}>{ABAS[id][0]}</button>)}
        </nav>
        {carregando || <Conteudo d={dados} abrirAba={setAba} />}
        <p className="dp-apoio dp-rodape">Faturamento conta somente pedidos pagos.</p>
      </div>
    </div>
  );
}
