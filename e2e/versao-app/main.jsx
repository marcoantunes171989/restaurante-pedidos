/* eslint-disable react-refresh/only-export-components -- arquivo de entrada do caixa de teste, não é módulo de componentes */
// Caixa de TESTE (só para e2e/atualizacao-versao.mjs): usa os módulos REAIS de detecção de versão,
// decisão de "venda em andamento" e atualização automática (o mesmo gancho dos dois caixas de verdade),
// com tempos curtos vindos da URL.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import { useAtualizacaoCaixa } from "../../src/lib/useAtualizacaoCaixa.js";
import AvisoVersaoNova, { AvisoVersaoNovaCaixa, AvisoAtualizado } from "../../src/components/AvisoVersaoNova.jsx";

const q = new URLSearchParams(location.search);
const num = (k, d) => Number(q.get(k) || d);
try { sessionStorage.setItem("e2e_cargas", String(Number(sessionStorage.getItem("e2e_cargas") || 0) + 1)); } catch { /* teste */ }

function Caixa() {
  const [pagamentosPorConta, setPagamentos] = useState({});
  const [busca, setBusca] = useState("");
  const [janela, setJanela] = useState(false);
  const { versaoApp, auto, emAndamento } = useAtualizacaoCaixa(
    { pagamentosPorConta, busca },
    { intervaloMs: num("intervalo", 1000), ociosoMs: num("ocioso", 3000), contagemSeg: num("contagem", 3) },
  );
  return (
    <div>
      {versaoApp.desatualizada && <AvisoVersaoNovaCaixa rodando={versaoApp.rodando} publicada={versaoApp.publicada} auto={auto} emAndamento={emAndamento} />}
      <p data-testid="versao-rodando">{versaoApp.rodando}</p>
      <p data-testid="em-andamento">{emAndamento ? "sim" : "nao"}</p>
      <button data-testid="pagar-parcial" onClick={() => setPagamentos({ c1: [{ forma: "dinheiro", valor: 10 }] })}>Receber R$ 10 (parcial)</button>
      <button data-testid="finalizar" onClick={() => setPagamentos({})}>Finalizar venda</button>
      <input data-testid="busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar produto" />
      <button data-testid="abrir-janela" onClick={() => setJanela(true)}>Abrir fechamento de conta</button>
      {janela && (
        <div role="dialog" aria-modal="true" data-testid="janela">
          Fechamento de conta (janela de outro componente, sem estado no caixa)
          <button data-testid="fechar-janela" onClick={() => setJanela(false)}>Fechar</button>
        </div>
      )}
    </div>
  );
}

function Outra() {
  return <p data-testid="outra-tela">Outra tela do sistema</p>;
}

function Raiz() {
  const tela = q.get("tela") || "caixa";
  return (
    <>
      {tela === "caixa" ? <Caixa /> : <Outra />}
      <AvisoVersaoNova intervaloMs={num("intervalo", 1000)} />
      <AvisoAtualizado />
    </>
  );
}

createRoot(document.getElementById("root")).render(<Raiz />);
