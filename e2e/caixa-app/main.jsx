// Caixa de TESTE (só para e2e/caixa-tela.mjs): a tela REAL do caixa (CashierPdv) com dados simulados e a
// balança simulada. Sem banco nem login: o Supabase aponta para teste.invalid. ?perfil=operador tira o admin.
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import "../../src/styles/contraste.css";
import "../../src/styles/conforto.css";
import CashierPdv from "../../src/pages/pdv/CashierPdv.jsx";
import { salvarConfigBalanca } from "../../src/lib/balanca/conexaoBalanca.js";

salvarConfigBalanca(9, { ativa: true, conexao: "simulada", autoLancar: false, taraKg: 0.35 });

const agora = new Date();
const haMinutos = (m) => new Date(agora.getTime() - m * 60000).toISOString();
const pedido = (id, numero, table, command, items, extra = {}) => ({
  id, numero, lojaId: 9, table, command, items, status: "delivered", paymentStatus: "open",
  createdAtISO: haMinutos(35), updatedAtISO: haMinutos(5), customer: "Cliente", ...extra,
});
const pedidos = [
  pedido("P1", 41, "Mesa 03", "HAM-000101", [
    { productId: 1, name: "X-Burger da casa com queijo cheddar e bacon", price: 34.9, quantity: 2, observation: "sem cebola", selectedOptions: [{ grupo: "Ponto da carne", nome: "Ao ponto", preco: 0 }] },
    { productId: 132, name: "Refeição por kg", price: 79.9, quantity: 0.642, unidade: "kg" },
    { productId: 7, name: "Refri lata", price: 7, quantity: 3 },
  ]),
  pedido("P2", 42, "Mesa 07", "HAM-000102", [{ productId: 8, name: "Suco natural 500 ml", price: 12, quantity: 2 }]),
  pedido("P3", 43, "Balcão", "HAM-000103", [{ productId: 7, name: "Refri lata", price: 7, quantity: 1 }]),
];
const produtos = [
  { id: 132, name: "Refeição por kg", price: 79.9, active: true, category: "Buffet", operacao: { vendaPorPeso: true } },
  { id: 1, name: "X-Burger da casa", price: 34.9, active: true, category: "Lanches" },
  { id: 7, name: "Refri lata", price: 7, active: true, category: "Bebidas" },
  { id: 8, name: "Suco natural 500 ml", price: 12, active: true, category: "Bebidas" },
];
const formas = ["Dinheiro", "PIX", "Cartão de crédito", "Cartão de débito", "Vale-refeição"]
  .map((nome, i) => ({ id: i + 1, nome, tipo: nome === "Dinheiro" ? "dinheiro" : "outro", active: true, permiteTroco: nome === "Dinheiro" }));
const movimentos = [
  { tipo: "venda", valor: 186.4, descricao: "Venda Dinheiro · Mesa 01", criadoEmISO: haMinutos(120) },
  { tipo: "venda", valor: 254.9, descricao: "Venda PIX · Mesa 02", criadoEmISO: haMinutos(90) },
  { tipo: "suprimento", valor: 80, descricao: "Reforço de troco", criadoEmISO: haMinutos(60) },
  { tipo: "sangria", valor: 100, descricao: "Recolhimento para o cofre", criadoEmISO: haMinutos(30) },
];
const mesas = Array.from({ length: 10 }, (_, i) => ({ id: i + 1, numero: i + 1, active: true, capacidade: 4 }));
const busca = new URLSearchParams(location.search);
const operador = busca.get("perfil") === "operador";
// ?banco=1: banco de mentira só com o pagamento parcial (migration 324), para a tela dele aparecer.
const bancoFalso = busca.get("banco") ? {
  rpc: async (nome) => (nome === "app_conta_parciais" ? { data: [], error: null } : { data: null, error: { code: "PGRST202", message: "could not find the function" } }),
} : undefined;

createRoot(document.getElementById("root")).render(
  <CashierPdv
    orders={pedidos} products={produtos} formasPagamento={formas} mesas={mesas}
    lojaInfo={{ id: 9, nome: "Burger Station", prefixo: "HAM" }}
    currentUser={operador ? { id: 2, name: "Maria Caixa", accessIds: ["cashier"] } : { id: 1, name: "Marco", role: "admin", accessIds: ["cashier", "admin"] }}
    caixaAberto={{ id: 19, valorAbertura: 200, abertoEmISO: haMinutos(300) }}
    fetchMovimentosCaixa={async () => movimentos} registrarMovimentoCaixa={async () => true} fecharCaixa={async () => null}
    comandasRegistradas={[101, 102, 103].map((n) => ({ codigo: `HAM-000${n}`, lojaId: 9, ativo: true }))}
    supabase={bancoFalso} baixarComandas={async () => ({ alertas: [] })}
    onSair={() => {}} onVoltarPainelAdmin={operador ? undefined : () => {}}
  />,
);
