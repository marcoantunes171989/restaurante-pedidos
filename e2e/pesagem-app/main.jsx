// Caixa de TESTE (só para e2e/pesagem-comanda.mjs): a tela REAL "Pesagem por comanda" com a balança
// simulada (emulador da Toledo Prix) — sem banco nem login. Lançamentos ficam em window.__lancamentos.
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import "../../src/styles/conforto.css";
import PdvPesagemComanda from "../../src/pages/pdv/PdvPesagemComanda.jsx";
import CadastroComandasManual from "../../src/components/CadastroComandasManual.jsx";
import { salvarConfigBalanca } from "../../src/lib/balanca/conexaoBalanca.js";

salvarConfigBalanca(9, { ativa: true, conexao: "simulada", autoLancar: true, taraKg: 0.3 });
const produtos = [
  { id: 132, name: "Refeição por kg", price: 79.9, active: true, category: "Buffet", operacao: { vendaPorPeso: true } },
  { id: 133, name: "Sobremesa por kg", price: 59.9, active: true, category: "Buffet", operacao: { vendaPorPeso: true } },
  { id: 7, name: "Refri lata", price: 7, active: true, category: "Bebidas" },
  { id: 8, name: "Suco natural 500 ml", price: 12, active: true, category: "Bebidas" },
  { id: 9, name: "Água sem gás", price: 4.5, active: true, category: "Bebidas" },
  { id: 10, name: "Pudim (pote)", price: 9.9, active: true, category: "Sobremesas" },
];
window.__lancamentos = [];
window.__recebidos = [];
const cadastro = [1, 2, 3, 17].map((n) => ({ codigo: `HAM-${String(n).padStart(6, "0")}`, lojaId: 9, ativo: true }));
// ?tela=cadastro: a tela de cadastro manual de comandas (Administrativo → Comandas).
if (new URLSearchParams(location.search).get("tela") === "cadastro") {
  window.__cadastradas = [];
  createRoot(document.getElementById("root")).render(
    <div data-theme="light" style={{ padding: 16, background: "#F3F5F7", minHeight: "100vh" }}>
      <CadastroComandasManual prefixoLoja="HAM" comandasRegistradas={cadastro} onCadastrar={async (c) => { window.__cadastradas.push(...c); }} />
    </div>,
  );
} else createRoot(document.getElementById("root")).render(
  <PdvPesagemComanda products={produtos} lojaId={9} prefixoLoja="HAM"
    comandasRegistradas={new URLSearchParams(location.search).get("cadastro") ? cadastro : []}
    contaDaComanda={(cmd) => (cmd === "HAM-555555" ? { titulo: "Balcão", total: 64.13, mesmaConta: true } : null)}
    onLancarNaComanda={async (v) => { window.__lancamentos.push(v); return true; }}
    onReceberAgora={(v) => { window.__recebidos.push(v); }} onFechar={() => {}} />,
);
