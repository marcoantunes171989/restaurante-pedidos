/* eslint-disable react-refresh/only-export-components */
// Painel administrativo REAL com dados de exemplo, sem banco e sem login (só para
// e2e/conforto-dispositivos.mjs). A tela vem na URL: ?tela=users | ?tela=relatorios&sub=vendas
import { useState } from "react";
import { createRoot } from "react-dom/client";
import "../../src/index.css";
import "../../src/styles/tipografia.css";
import "../../src/styles/contraste.css";
import "../../src/styles/conforto.css";
import { AdminView } from "../../src/App.jsx";
import TabletCliente from "../../src/app/TabletCliente.jsx";
import CozinhaKds from "../../src/app/CozinhaKds.jsx";
import PainelPedidos from "../../src/app/PainelPedidos.jsx";
import CardapioPublico from "../../src/CardapioPublico.jsx";
import { supabase } from "../../src/lib/supabase.js";
import * as gestao from "../gestao-exemplo.mjs";
import * as operacao from "../operacao-exemplo.js";

const params = new URLSearchParams(location.search);
const haDias = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();
const lojas = [
  { id: 9, nome: "Hamburgueria Modelo do Centro", prefixo: "HAM", documento: "11222333000181", modoUso: "ambos", active: true },
  { id: 10, nome: "Pizzaria Exemplo", prefixo: "PIZ", active: false },
  { id: 11, nome: "Café Teste", prefixo: "CAF", active: true, licencaBloqueada: true },
];
const users = [
  { id: 1, name: "Administrador Geral", usuario: "admin", email: "admin@exemplo.test", role: "Gestor", lojaId: null, superAdmin: true, active: true, accessIds: ["admin"] },
  { id: 2, name: "Carla Souza de Oliveira", usuario: "carla", email: "carla@exemplo.test", role: "Caixa", cargoId: 1, lojaId: 9, active: true, accessIds: ["cashier"] },
  { id: 3, name: "Bruno Lima", usuario: "bruno", email: "bruno@exemplo.test", role: "Entregador", cargoId: 2, lojaId: 9, active: false, accessIds: [] },
];
const cargos = [{ id: 1, nome: "Caixa", descricao: "Recebe pagamentos", active: true }, { id: 2, nome: "Entregador", descricao: "", active: false }];
const accesses = [
  { id: "cashier", label: "Caixa", desc: "Fechar contas", type: "Operacional", active: true },
  { id: "admin", label: "Administrativo", desc: "Painel completo", type: "Administrativo", active: true },
  { id: "tablet", label: "Tablet", desc: "Pedido na mesa", type: "Operacional", active: false },
];
const categoriasDb = [{ id: 1, nome: "Lanches", active: true, lojaId: 9 }, { id: 2, nome: "Bebidas", active: true, lojaId: 9 }];
const setores = [{ id: 1, nome: "Cozinha", ativo: true, lojaId: 9 }, { id: 2, nome: "Bar", ativo: true, lojaId: 9, impressoraId: 2 }];
const products = [
  { id: 1, name: "X-Burger da casa com bacon e queijo", category: "Lanches", categoriaId: 1, price: 32.9, cost: 14, active: true, lojaId: 9, setorId: 1, ingredients: [] },
  { id: 2, name: "Suco natural 500 ml", category: "Bebidas", categoriaId: 2, price: 12, cost: 4, active: true, lojaId: 9, setorId: 2, ingredients: [] },
  { id: 3, name: "Batata frita média", category: "Lanches", categoriaId: 1, price: 18, cost: 6, active: false, lojaId: 9, ingredients: [] },
];
const SITUACOES = ["received", "preparing", "ready", "delivered", "delivered", "cancelled"];
const orders = Array.from({ length: 48 }, (_, i) => ({
  id: `HAM-${100 + i}`, numero: 100 + i, lojaId: 9, table: ["Mesa 01", "Balcão", "Externo · Entrega", "Mesa 02"][i % 4], command: `HAM-${String(i + 1).padStart(6, "0")}`,
  customer: ["Mariana Alves", "João Pereira", "Ana Souza"][i % 3], clienteTelefone: `1899999000${(i % 3) + 1}`, ...(i % 3 === 0 && { origem: "whatsapp" }), status: SITUACOES[i % 6], paymentStatus: i % 6 > 2 ? "paid" : "pending", pagamentoForma: ["Pix", "Dinheiro", "Crédito"][i % 3],
  createdAtISO: haDias(i % 12, i % 7), taxaEntrega: i % 4 === 2 ? 6 : 0, items: [{ id: 1, name: products[0].name, quantity: 1 + (i % 2), price: 32.9 }, { id: 2, name: products[1].name, quantity: 1, price: 12 }],
}));
const mesas = [{ id: 1, numero: 1, nome: "Varanda", capacidade: 4, active: true, lojaId: 9 }, { id: 2, numero: 2, nome: "", active: true, lojaId: 9 }, { id: 3, numero: 3, nome: "VIP", localizacao: "2º andar", active: false, lojaId: 9 }];
const promocoes = [{ id: 1, nome: "Terça em dobro", tipo: "percentual", descontoPercent: 10, ativo: true, mostrarCardapio: true, lojaId: 9 }, { id: 2, nome: "Combo antigo", tipo: "combo", descontoValor: 40, ativo: false, lojaId: 9 }];
const cupons = [{ id: 1, codigo: "BEMVINDO10", tipo: "percentual", valor: 10, ativo: true, lojaId: 9 }];
const clientes = [{ id: 1, nome: "Mariana Alves", telefone: "18999990001", lojaId: 9 }, { id: 2, nome: "João Pereira", telefone: "18999990002", lojaId: 9 }];
const chamados = [{ id: 1, mesa: "Mesa 01", tipo: "conta", status: "aberto", criadoEmISO: haDias(0), atendidoPor: null, lojaId: 9 }];
const auditoria = [{ id: 1, acao: "login", usuarioNome: "Carla Souza", usuarioPerfil: "Caixa", criadoEmISO: haDias(0, 1), ipOrigem: "192.0.2.1" }, { id: 2, acao: "alterar_plano", usuarioNome: "Ana", entidade: "assinatura", entidadeId: 9, dadosAnteriores: { plano: "Start" }, dadosNovos: { plano: "Prime" }, criadoEmISO: haDias(0, 2) }];
const formasPagamento = ["Dinheiro", "Pix", "Crédito", "Débito"].map((nome, i) => ({ id: i + 1, nome, ativo: true, active: true, lojaId: 9 }));
const pdvsCaixa = [{ id: 1, numero: 1, codigo: "01", nome: "Caixa principal", ativo: true, lojaId: 9, padrao: true }, { id: 2, numero: 2, codigo: "02", nome: "Balcão", ativo: true, lojaId: 9 }];
const caixasLoja = [{ id: 20, status: "fechado", lojaId: 9, valorAbertura: 200, valorEsperado: 510, valorFechamento: 500, diferenca: -10, tesourariaStatus: "pendente", abertoEmISO: haDias(1), fechadoEmISO: haDias(1) }].concat(Array.from({ length: 6 }, (_, i) => ({ id: i + 1, status: "fechado", lojaId: 9, valorEsperado: 510, valorFechamento: 500, diferenca: -10, tesourariaStatus: i < 2 ? "pendente" : "conferido", abertoEmISO: haDias(i + 1), fechadoEmISO: haDias(i, 12) })));
const comandasRegistradas = Array.from({ length: 12 }, (_, i) => ({ codigo: `HAM-${String(i + 1).padStart(6, "0")}`, ativo: true, lojaId: 9 }));

const naOperacao = ["mesas", "comandas-gestao", "comandas", "chamados", "setores", "setor-impressoras", "impressoes"].includes(params.get("tela"));
const daOperacao = naOperacao ? { orders: [...operacao.orders, ...orders.filter((o) => o.paymentStatus === "paid" || o.status === "cancelled")], mesas: operacao.mesas, chamados: operacao.chamados, impressoras: operacao.impressoras, impressoesCozinha: operacao.impressoes, categoriasDb: categoriasDb.map((c) => ({ ...c, impressoraId: operacao.categoriasComImpressora[c.id] ?? null })) } : {};
const NA_GESTAO = ["products", "categorias", "promocoes", "cupons", "crm", "fidelidade", "cardapioqr", "cardapioext", "entregadores", "ifood"];
const daGestao = NA_GESTAO.includes(params.get("tela")) ? { ...gestao, impressoras: operacao.impressoras, impressorasApi: {} } : {};
if (params.get("tela") === "ifood") supabase.auth.getSession = async () => ({ data: { session: { access_token: "teste" } } });

function Painel() {
  const [secao, setSecao] = useState(params.get("tela") || "dashboard");
  const [sub, setSub] = useState(params.get("sub") || "geral");
  const [loja, setLoja] = useState(9);
  const [formUsuario, setFormUsuario] = useState({ name: "", email: "", password: "", role: "", cargoId: "", lojaId: "" });
  const [formAcesso, setFormAcesso] = useState({ id: "", label: "", desc: "", type: "Operacional" });
  return (
    <AdminView currentUser={users[0]} isSuperAdmin lojas={lojas} lojaInfo={lojas.find((l) => l.id === loja)} lojaContexto={loja} setLojaContexto={setLoja}
      adminSection={secao} setAdminSection={setSecao} relatorioSub={sub} onRelatorioSubChange={setSub}
      products={products} categoriasDb={categoriasDb} users={users} usersLoja={users} accesses={accesses} cargos={cargos}
      userForm={formUsuario} setUserForm={setFormUsuario} accessForm={formAcesso} setAccessForm={setFormAcesso}
      orders={orders} mesas={mesas} promocoes={promocoes} cupons={cupons} clientes={clientes} chamados={chamados} auditoria={auditoria} setores={setores}
      formasPagamento={formasPagamento} pdvsCaixa={pdvsCaixa} caixasLoja={caixasLoja} comandasRegistradas={comandasRegistradas} caixaPolitica={{ controla: true }}
      caixaApi={{}} pdvApi={{}} operadoresCaixaApi={{}} impressorasApi={{}} setoresApi={{}} opcoesApi={{}} fidApi={{}} fiscalApi={{}} lojaFiscalApi={{}} centralFiscalApi={{}} onSair={() => {}} {...daOperacao} {...daGestao} />
  );
}

// Telas de operação: ?tela=op-tablet | op-tablet-mesa | op-cozinha | op-painel | op-cardapio (dados do cardápio: respostas do .mjs)
function Tablet({ mesa }) {
  const [numero, setNumero] = useState(mesa);
  const [nome, setNome] = useState("Mariana");
  const [comanda, setComanda] = useState("");
  const visiveis = products.filter((p) => p.active);
  const carrinho = mesa ? [{ ...products[0], cartId: "a", quantity: 2, observation: "Sem cebola", removedIngredients: [], extraIngredients: [], selectedOptions: [] }] : [];
  const nada = () => {};
  return <TabletCliente products={visiveis} filteredItems={visiveis} categories={["Todos", "Lanches", "Bebidas"]} categoriasDb={categoriasDb} setSelectedCategory={nada} cart={carrinho}
    tableNumber={numero} setTableNumber={setNumero} customerName={nome} setCustomerName={setNome} commandCode={comanda} setCommandCode={setComanda} addToCart={nada} removeFromCart={nada} addConfiguredToCart={nada}
    subtotal={65.8} serviceFee={6.58} total={72.38} handleSendOrder={nada} requestBill={nada} onAbrirScanner={nada} lojaInfo={lojas[0]} mesas={mesas.filter((m) => m.active)} resumoDesconto={() => ""} message={{ type: "info", text: "" }} />;
}
const tela = params.get("tela") || "";
const doStatus = (s) => orders.filter((o) => o.status === s);
const agrupados = { received: doStatus("received"), preparing: doStatus("preparing"), ready: doStatus("ready") };
const OPERACAO = {
  "op-tablet": () => <Tablet mesa="" />,
  "op-tablet-mesa": () => <Tablet mesa="1" />,
  "op-cozinha": () => <CozinhaKds groupedOrders={agrupados} updateOrderStatus={() => {}} marcarEntregue={() => {}} cancelarPedido={() => {}} currentUser={users[0]} lojaInfo={lojas[0]} setores={setores} produtos={products} />,
  "op-painel": () => <PainelPedidos groupedOrders={agrupados} products={products} lojaInfo={lojas[0]} />,
  "op-cardapio": () => <CardapioPublico />,
};
const Tela = OPERACAO[tela] || Painel;
createRoot(document.getElementById("root")).render(<Tela />);
