/* eslint-disable react-refresh/only-export-components -- arquivo de entrada do caixa de teste, não é módulo de componentes */
// Caixa de TESTE (só para e2e/balanca-porta.mjs): a janela REAL "Configurar balança" do caixa,
// já na conexão "Navegador (Chrome/Edge)", sem banco nem login.
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import "../../src/styles/conforto.css";
import PdvPesarPrato from "../../src/pages/pdv/PdvPesarPrato.jsx";
import { salvarConfigBalanca } from "../../src/lib/balanca/conexaoBalanca.js";

salvarConfigBalanca(1, { ativa: true, conexao: "webserial", autoLancar: true });
const produtos = [{ id: 90, name: "Refeição por kg", price: 79.9, active: true, operacao: { vendaPorPeso: true } }];

function Caixa() {
  return (
    <div data-theme="light" style={{ minHeight: "100vh", background: "#F3F5F7" }}>
      <PdvPesarPrato products={produtos} lojaId={1} contaTitulo="Comanda 42" onLancar={() => true} onFechar={() => {}} />
    </div>
  );
}

createRoot(document.getElementById("root")).render(<Caixa />);
