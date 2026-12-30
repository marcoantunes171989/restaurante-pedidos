// Admin de TESTE (só para e2e/entregadores-canais.mjs): as telas REAIS "Entregadores" e
// "Relatórios → Canais" com pedidos de exemplo, sem banco nem login.
//   ?tela=entregadores  (padrão)  |  ?tela=canais  |  &motorista=1 (usuário logado é entregador)
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import EntregadoresAdmin from "../../src/pages/admin/EntregadoresAdmin.jsx";
import RelatorioControleCanais from "../../src/pages/admin/relatorios/RelatorioControleCanais.jsx";
import CardapioAcompanharLink from "../../src/pages/cardapio/CardapioAcompanharLink.jsx";
import CardapioRastreioEntregador from "../../src/pages/cardapio/CardapioRastreioEntregador.jsx";
import "../../src/styles/cardapio-premium.css";
import "../../src/styles/conforto.css";

const params = new URLSearchParams(location.search);
const agora = Date.now();
const min = (m) => new Date(agora - m * 60000).toISOString();
const dia = (d, h = 20) => { const x = new Date(agora - d * 864e5); x.setHours(h, 0, 0, 0); return x.toISOString(); };
const itens = {
  combo: [{ name: "X-Burger da casa", quantity: 2, price: 32.9, observation: "Sem cebola" }, { name: "Batata frita média", quantity: 1, price: 18 }, { name: "Refri lata", quantity: 2, price: 7 }],
  duplo: [{ name: "X-Bacon duplo", quantity: 1, price: 41.9 }, { name: "Milk-shake 400 ml", quantity: 1, price: 22 }],
  salada: [{ name: "Salada Caesar", quantity: 1, price: 34.9, removedIngredients: ["Croutons"] }, { name: "Suco natural 500 ml", quantity: 1, price: 12 }],
  pizza: [{ name: "Pizza calabresa G", quantity: 1, price: 69.9 }, { name: "Refri 2 L", quantity: 1, price: 14 }],
};
let seq = 100;
function pedido({ mesa = "Externo · Entrega", origem = null, criado, saiu = null, entregue = null, entregador = null, kit = "combo", status = "ready", pago = false, taxa = 6, cliente = "Cliente" }) {
  seq += 1;
  const [id, nome] = entregador || [null, null];
  return {
    id: `HAM-${seq}`, numero: seq, table: mesa, origem, command: `HAM-${String(seq).padStart(6, "0")}`, customer: cliente,
    status, paymentStatus: pago ? "paid" : "open", createdAtISO: criado, items: itens[kit],
    entregadorId: id, entregadorNome: nome, saiuEntregaEmISO: saiu, entregueClienteEmISO: entregue, taxaEntrega: mesa.includes("Entrega") ? taxa : 0,
    pagamentoForma: pago ? "Pix" : "Dinheiro",
  };
}
const CARLOS = [1, "Carlos Moto"], DUDA = [2, "Duda Bike"];
const orders = [
  // Na rua agora
  pedido({ criado: min(38), saiu: min(22), entregador: CARLOS, kit: "combo", cliente: "Mariana Alves" }),
  pedido({ criado: min(70), saiu: min(52), entregador: CARLOS, kit: "duplo", cliente: "João Pereira", pago: true }),
  pedido({ criado: min(25), saiu: min(8), entregador: DUDA, kit: "pizza", cliente: "Ana Souza", origem: "whatsapp" }),
];
// Histórico dos últimos 14 dias: entregas confirmadas e vendas de todos os canais.
for (let d = 0; d < 14; d += 1) {
  const n = d < 7 ? 3 : 2;
  for (let k = 0; k < n; k += 1) {
    const criado = new Date(new Date(dia(d, 19 + k)).getTime()).toISOString();
    const saiu = new Date(new Date(criado).getTime() + (16 + k * 3) * 60000).toISOString();
    const entregue = (d + k) % 5 === 4 ? null : new Date(new Date(saiu).getTime() + (18 + ((d * 7 + k * 5) % 15)) * 60000).toISOString();
    pedido({});
    orders.push(pedido({ criado, saiu, entregue, entregador: k % 2 ? DUDA : CARLOS, kit: ["combo", "duplo", "salada", "pizza"][(d + k) % 4], status: "delivered", pago: true, cliente: `Cliente ${d}-${k}` }));
  }
  const canais = [["Balcão", null], ["Mesa 04", null], ["Mesa 11", null], ["Externo · Retirada", null], ["Externo · Consumo no local", null], ["Externo · Entrega", "whatsapp"]];
  canais.forEach(([mesa, origem], i) => {
    if ((d + i) % (d < 7 ? 2 : 3) === 0) orders.push(pedido({ mesa, origem, criado: dia(d, 12 + i), kit: ["combo", "duplo", "salada", "pizza"][i % 4], status: "delivered", pago: true }));
  });
  if (d % 4 === 1) orders.push(pedido({ mesa: "Balcão", criado: dia(d, 15), status: "cancelled" }));
}
if (params.get("motorista")) {
  window.__minhasEntregas = [{ id: "HAM-101", numero: 101, cliente: "Mariana Alves", clienteTelefone: "(11) 98888-1234", itens: itens.combo, statusPagamento: "aberto", pagamentoForma: "Dinheiro", pagamentoTrocoPara: 100, taxaEntrega: 6, endereco: { rua: "Rua das Flores", numero: "120", bairro: "Centro" }, saiuEntregaEm: min(22), tentativasRestantes: 5 }];
}
const usuarios = [{ id: 7, name: "Carlos", email: "carlos@burger.test", lojaId: 9, active: true, accessIds: ["op_entregas"] }, { id: 8, name: "Duda", email: "duda@burger.test", lojaId: 9, active: true, accessIds: [] }];

const tela = params.get("tela") || "entregadores";
createRoot(document.getElementById("root")).render(
  <div className="pp-admin-module" data-theme="light" style={{ padding: 16, background: "#F3F5F7", minHeight: "100vh" }}>
    {tela === "link" ? <CardapioAcompanharLink /> : tela === "cliente"
      ? <div className="cx" style={{ maxWidth: 420, margin: "0 auto" }}><CardapioRastreioEntregador lojaId={9} telefone="11988881234" pedidoId="HAM-101" /></div>
      : tela === "canais"
      ? <RelatorioControleCanais orders={orders} filtrados={orders.filter((o) => new Date(o.createdAtISO) >= new Date(dia(6, 0)))} periodo="7" ini="" fim="" lojaInfo={{ id: 9, nome: "Burger Station" }} rotuloPeriodo="Últimos 7 dias" />
      : <EntregadoresAdmin lojaInfo={{ id: 9, nome: "Burger Station" }} orders={orders} usuarios={usuarios} definirAcessos={async () => {}} />}
  </div>,
);
