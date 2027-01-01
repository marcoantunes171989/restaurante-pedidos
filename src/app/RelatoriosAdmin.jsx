import React, { useState } from "react";
import { Carregando } from "../components/graficos/Graficos.jsx";
import { useDadosVendas } from "../components/graficos/contextoDados.js";
import { supabase } from "../lib/supabase";
import { ehIdRelatorioValido, relatorioVisivelNaLoja } from "../lib/relatoriosNav";
import { useFiltroDePeriodo } from "../pages/admin/useFiltroDePeriodo.js";
import { RELATORIOS_SUBMENU_ITENS } from "./relatoriosMenu.js";

// Resultados (docs/dev/resultados.md): as dez telas têm o mesmo desenho e a aba vem do App, ligada à URL.
const Resultados = React.lazy(() => import("../pages/admin/resultados/Resultados.jsx"));

/** `irPara(tela)`, `mudarDeTela(aba)` e `telaLiberada(tela)` são do menu. */
export function RelatoriosAdmin({ orders, products, pesquisas = [], pdvs = [], lojaInfo, aba: abaProp = "geral", vendePorPeso = false, mudarDeTela, irPara, telaLiberada = () => false }) {
  const dasVendas = useFiltroDePeriodo("30");
  const dasPesquisas = useFiltroDePeriodo("tudo"); // são poucas respostas: em 30 dias a maioria ficava escondida
  const dados = useDadosVendas();
  // Aviso que abre uma lista já filtrada ("14 clientes sumiram"). `vez` recria a tela; menu lateral não traz filtro.
  const [salto, setSalto] = useState({ vez: 0, aba: null, filtro: null });
  const visivel = (id) => relatorioVisivelNaLoja(id, { vendePorPeso });
  const aba = ehIdRelatorioValido(abaProp) && relatorioVisivelNaLoja(abaProp, { vendePorPeso }) ? abaProp : "geral";
  const filtro = aba === "satisfacao" ? dasPesquisas : dasVendas;

  function abrir({ tela, aba: outra, filtro: filtroDaLista }) {
    if (tela) { irPara(tela); return; }
    setSalto((s) => ({ vez: s.vez + 1, aba: outra, filtro: filtroDaLista || null }));
    if (outra !== aba) mudarDeTela(outra);
  }

  return (
    <React.Suspense fallback={<Carregando rotulo="Abrindo a tela…" />}>
      <Resultados key={`${aba}:${salto.vez}`} aba={aba} telas={RELATORIOS_SUBMENU_ITENS.filter((t) => visivel(t.id))} mudarDeTela={mudarDeTela} filtroDaTela={filtro}
        filtroInicial={salto.aba === aba ? salto.filtro : null} abrir={abrir} podeAbrir={(destino) => (destino.tela ? telaLiberada(destino.tela) : visivel(destino.aba))}
        orders={orders} products={products} pesquisas={pesquisas} pdvs={pdvs} lojaInfo={lojaInfo} supabase={supabase} dados={dados} />
    </React.Suspense>
  );
}
