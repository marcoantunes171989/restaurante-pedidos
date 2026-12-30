// Caixa de TESTE (só para e2e/novavenda-comanda.mjs): a tela REAL "Nova venda" (F4) com a balança
// simulada (emulador da Toledo Prix) — sem banco nem login. A venda criada fica em window.__vendaCriada.
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import "../../src/styles/conforto.css";
import PdvNovaVenda from "../../src/pages/pdv/PdvNovaVenda.jsx";
import { salvarConfigBalanca } from "../../src/lib/balanca/conexaoBalanca.js";

salvarConfigBalanca(9, { ativa: true, conexao: "simulada", autoLancar: true, taraKg: 0.3 });
const produtos = [
  { id: 132, name: "Refeição por kg", price: 79.9, active: true, category: "Buffet", operacao: { vendaPorPeso: true } },
  { id: 133, name: "Sobremesa por kg", price: 59.9, active: true, category: "Buffet", operacao: { vendaPorPeso: true } },
  { id: 7, name: "Refri lata", price: 7, active: true, category: "Bebidas" },
  { id: 8, name: "Suco natural 500 ml", price: 12, active: true, category: "Bebidas" },
];
const contaAberta = new URLSearchParams(location.search).get("aberta");

createRoot(document.getElementById("root")).render(
  <PdvNovaVenda products={produtos} prefixoLoja="HAM" lojaId={9} mesas={[{ id: 1, numero: 4, active: true }]} caixaNumero="19" operadorNome="Teste Operador"
    contaDaComanda={(cmd) => (cmd === contaAberta ? { titulo: "Balcão", total: 64.13, mesmaConta: true } : null)}
    onCriar={(venda) => { window.__vendaCriada = venda; }} onFechar={() => {}} />,
);
