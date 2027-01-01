// Uma loja em movimento para as telas de Gestão: cardápio, campanhas, clientes, pontos, entregas e iFood.
const ha = (min) => new Date(Date.now() - min * 6e4).toISOString();
const emDias = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const LOJA = { lojaId: 9 };
const NOMES = { 1: "Lanches", 2: "Bebidas", 3: "Porções", 4: "Sobremesas" };
const produto = (id, name, categoriaId, price, cost, estoque, extra = {}) => ({ id, name, category: NOMES[categoriaId], categoriaId, price, cost, active: true, setorId: categoriaId === 2 ? 2 : 1, ingredients: categoriaId === 1 ? ["Cebola", "Tomate"] : [], adicionais: categoriaId === 1 ? [{ nome: "Bacon", preco: 5 }] : [], ...(estoque != null && { controlaEstoque: true, estoque, estoqueMinimo: 5 }), ...LOJA, ...extra });
export const products = [
  produto(1, "X-Burger da casa com bacon e queijo", 1, 32.9, 12.4), produto(2, "X-Tudo", 1, 34.9, 15.1), produto(3, "X-Salada", 1, 24.9, 10.9), produto(4, "Coca-Cola lata", 2, 7, 3.6, 18), produto(5, "Suco natural 500 ml", 2, 12, 4.1),
  produto(6, "Chope 300 ml", 2, 12, 6.8, 140), produto(7, "Batata frita média", 3, 18, 6.2, 9), produto(8, "Porção de frango", 3, 46, 21.5, 0), produto(9, "Pudim de leite", 4, 11, 0, null, { setorId: null, visivelQr: false }), produto(10, "Milk-shake 400 ml", 4, 22, 8.9, null, { precoPromocional: 18.9 }),
  produto(11, "X-Frango", 1, 26.9, 11.7, null, { active: false }),
];
export const categoriasDb = [1, 2, 3, 4].map((id) => ({ id, nome: NOMES[id], active: id !== 4, setorId: { 1: 1, 2: 2, 3: 1 }[id] ?? null, impressoraId: id === 2 ? 2 : 1, ...LOJA }));
export const promocoes = [
  { id: 1, nome: "Terça em dobro", tipo: "percentual", descontoPercent: 50, categoriaId: 1, produtoIds: [], diasSemana: [2], ativo: true, mostrarCardapio: true, mostrarTablet: true, ...LOJA }, { id: 2, nome: "Almoço da casa", tipo: "valor", descontoValor: 5, produtoIds: [1, 3], ativo: true, mostrarCardapio: true, mostrarTablet: false, ...LOJA },
  { id: 3, nome: "Festival de verão", tipo: "percentual", descontoPercent: 20, categoriaId: 4, produtoIds: [], dataInicio: emDias(10), dataFim: emDias(40), ativo: true, mostrarCardapio: true, ...LOJA }, { id: 4, nome: "Combo antigo", tipo: "combo", descontoValor: 40, produtoIds: [2, 7], ativo: false, ...LOJA },
  { id: 5, nome: "Natal em família", tipo: "combo", descontoValor: 99.9, produtoIds: [1, 7], dataInicio: emDias(-30), dataFim: emDias(-5), ativo: true, mostrarCardapio: true, ...LOJA },
];
export const cupons = [
  { id: 1, codigo: "BEMVINDO10", descricao: "Primeira compra", tipo: "percentual", valor: 10, quantidadeTotal: 200, quantidadeUsada: 64, minimoCompra: 30, canal: "externo", ativo: true, ...LOJA }, { id: 2, codigo: "VOLTA15", descricao: "Para quem sumiu", tipo: "valor", valor: 15, quantidadeTotal: 50, quantidadeUsada: 50, canal: "ambos", ativo: true, ...LOJA },
  { id: 3, codigo: "ALMOCO5", tipo: "valor", valor: 5, quantidadeTotal: null, quantidadeUsada: 31, horaInicio: "11:00", horaFim: "14:00", canal: "interno", ativo: true, ...LOJA }, { id: 4, codigo: "FESTA2025", tipo: "percentual", valor: 20, quantidadeTotal: 100, quantidadeUsada: 88, fimEm: ha(60 * 24 * 20), canal: "ambos", ativo: true, ...LOJA }, { id: 5, codigo: "TESTE", tipo: "percentual", valor: 5, quantidadeUsada: 0, canal: "ambos", ativo: false, ...LOJA },
];

// nome, final do telefone, há quantos dias foi a última compra, de quantos em quantos dias compra, quantas vezes, pontos
const QUEM = [["Mariana Alves", 1, 1, 4, 14, 320], ["João Pereira", 2, 3, 6, 8, 180], ["Ana Paula Ferreira", 3, 0, 7, 6, 95], ["Carlos Mendes", 4, 46, 9, 6, 410], ["Beatriz Lopes", 5, 52, 12, 3, 60], ["Rafael Nogueira", 6, 24, 8, 4, 40], ["Juliana Prado", 7, 2, 0, 1, 20], ["Marcos Dias de Oliveira Neto", 8, 9, 5, 3, 0], ["Lúcia Ramos", 9, 400, 0, 0, 0]];
export const clientes = QUEM.map(([nome, n], i) => ({ id: i + 1, nome, telefone: `1899888000${n}`, criadoEm: ha(60 * 24 * 200), ...LOJA }));
const CARLOS = { entregadorId: 1, entregadorNome: "Diego Martins" }, PAULO = { entregadorId: 2, entregadorNome: "Paulo Reis" };
let numero = 300;
const venda = (min, nome, telefone, itens, extra = {}) => { numero += 1; return { id: `HAM-${numero}`, numero, ...LOJA, table: "Externo · Entrega", command: `HAM-${numero}`, customer: nome, clienteTelefone: telefone, status: "delivered", paymentStatus: "paid", pagamentoForma: "Pix", createdAtISO: ha(min), taxaEntrega: 6, items: itens.map(([id, quantity]) => { const p = products.find((x) => x.id === id); return { id, name: p.name, quantity, price: p.price }; }), ...extra }; };
export const orders = [
  ...QUEM.flatMap(([nome, n, ultima, cada, vezes], i) => Array.from({ length: vezes }, (_, k) => {
    const min = (ultima + k * cada) * 1440 + 90 + i * 37 + (k % 4) * 55, quem = (i + k) % 3 ? CARLOS : PAULO, entregue = (i + k) % 4 !== 3;
    return venda(min, nome, `1899888000${n}`, [[1 + ((i + k) % 3), 1 + (k % 2)], [4 + ((i * 2 + k) % 4), 1 + (i % 2)], ...(k % 3 ? [] : [[8, 1]])], k % 2 ? { table: "Mesa 04", taxaEntrega: 0 } : { ...quem, saiuEntregaEmISO: ha(min - 18), entregueClienteEmISO: entregue ? ha(min - 18 - 14 - ((i * 7 + k * 5) % 26)) : null });
  })),
  venda(38, "Mariana Alves", "18998880001", [[1, 2], [7, 1]], { status: "ready", ...CARLOS, saiuEntregaEmISO: ha(22) }), venda(74, "João Pereira", "18998880002", [[2, 1], [4, 2]], { status: "ready", paymentStatus: "pending", pagamentoForma: "Dinheiro", ...CARLOS, saiuEntregaEmISO: ha(51) }), venda(25, "Ana Paula Ferreira", "18998880003", [[3, 2], [5, 2]], { status: "ready", ...PAULO, saiuEntregaEmISO: ha(8) }),
];
export const fidRegra = { id: 1, ...LOJA, ativo: true, valorPorPonto: 1, pontosPorReal: 20, validadeDias: 180, temValidade: true };
export const fidRecompensas = [[1, "Batata frita média", 120, true, "Uma por pedido"], [2, "Milk-shake 400 ml", 200, true, ""], [3, "X-Burger da casa", 320, true, ""], [4, "Sobremesa do dia", 90, false, ""]].map(([id, nome, pontosNecessarios, ativo, descricao]) => ({ id, nome, pontosNecessarios, ativo, descricao, ...LOJA }));
export const fidTransacoes = QUEM.flatMap(([, , , , , pontos], i) => (pontos ? [{ id: i * 2 + 1, clienteId: i + 1, tipo: "earn", pontos: pontos + 40, descricao: "Compra", criadoEmISO: ha(200), ...LOJA }, { id: i * 2 + 2, clienteId: i + 1, tipo: "redeem", pontos: -40, descricao: "Resgate: Batata", criadoEmISO: ha(100), ...LOJA }] : []));
export const fidApi = { lancarPontos() {}, salvarRegra() {}, addRecompensa() {}, editarRecompensa() {}, removerRecompensa() {} };
export const users = [{ id: 1, name: "Administrador Geral", email: "admin@exemplo.test", role: "Gestor", lojaId: null, superAdmin: true, active: true, accessIds: ["admin"] }, { id: 7, name: "Diego Martins", email: "diego@exemplo.test", lojaId: 9, active: true, accessIds: ["op_entregas"] }, { id: 8, name: "Paulo Reis", email: "paulo@exemplo.test", lojaId: 9, active: true, accessIds: [] }];

const ifood = (id, status, cliente, total, min, itens, extra = {}) => ({ id, numero_ifood: String(7800 + id), status, cliente, total, criado_em: ha(min), tipo: "DELIVERY", entregue_por: "IFOOD", pagamento_tipo: "online", itens: itens.map(([quantity, name, resto]) => ({ quantity, name, ...resto })), ...extra });
const PAINEL_IFOOD = {
  ok: true, podeConfigurar: true, podeReceber: true, credenciaisNoServidor: true, permiteTeste: true, superAdmin: true, config: { merchantId: "3f2a", ativo: true, confirmado: true, ultimaSincronizacao: ha(1) },
  pedidos: [
    ifood(21, "novo", "Beatriz Lopes", 84.8, 2, [[2, "X-Burger da casa", { selectedOptions: [{ nome: "Bacon" }], observation: "sem cebola" }], [1, "Batata frita grande"]], { confirmar_ate: ha(-6) }), ifood(19, "novo", "Juliana Prado", 43.9, 7, [[1, "X-Salada"], [1, "Suco de laranja", { semVinculo: true }]], { confirmar_ate: ha(-1), pagamento_tipo: "dinheiro", troco_para: 50, entregue_por: "MERCHANT" }),
    ifood(15, "preparando", "Rafael Nunes", 118.7, 12, [[3, "X-Tudo"], [2, "Coca-Cola lata"]], { pedido_id: 1 }), ifood(12, "aceito", "Lucas Braga", 33.9, 17, [[1, "X-Frango"]], { preparar_em: ha(-20), agendado_para: ha(-60) }), ifood(8, "pronto", "Aline Castro", 87.8, 24, [[2, "X-Salada"], [2, "Milk-shake 400 ml"]], { pedido_id: 3, codigo_retirada: "4471" }),
    ifood(5, "concluido", "Pedro Sá", 64.5, 95, [[1, "Porção de frango"], [1, "Chope 300 ml"]], { pago_em: ha(60), pedido_id: 4 }), ifood(3, "cancelado", "Renata Lima", 29.9, 140, [[1, "X-Salada"]], { aviso: "Cancelado pelo cliente." }),
  ],
};
const rua = (q) => ({ xLgr: q, nro: "120", xBairro: "Centro", xMun: "Guararapes", UF: "SP" });
const BANCO = {
  app_listar_entregadores: [{ id: 1, lojaId: 9, nome: "Diego Martins", telefone: "18997770001", ativo: true, usuarioId: 7 }, { id: 2, lojaId: 9, nome: "Paulo Reis", telefone: "", ativo: true, usuarioId: null }, { id: 3, lojaId: 9, nome: "Wesley Santos", telefone: "18997770003", ativo: true }, { id: 4, lojaId: 9, nome: "Marcos Pinto", telefone: "", ativo: false }],
  app_entregas_mapa: [{ entregadorId: 1, nome: "Diego Martins", desde: ha(51), posicao: { lat: -21.26, lng: -50.64, em: ha(1), precisao: 9, velocidade: 7 }, rastro: [], entregas: [{ id: "HAM-1", numero: 41, cliente: "Mariana Alves", endereco: rua("Rua das Flores"), entregueEm: null }, { id: "HAM-2", numero: 42, cliente: "João Pereira", endereco: rua("Av. Brasil"), entregueEm: ha(10) }] }, { entregadorId: 2, nome: "Paulo Reis", desde: ha(8), posicao: null, entregas: [{ id: "HAM-3", numero: 43, cliente: "Ana Paula", endereco: rua("Rua São João"), entregueEm: null }] }],
  app_entrega_trajeto: { ok: true, saiuEm: ha(60), entregueEm: ha(40), endereco: rua("Rua das Flores"), pontos: [[-21.26, -50.64, ha(60)], [-21.262, -50.643, ha(50)], [-21.265, -50.645, ha(40)]], comprovante: { lat: -21.265, lng: -50.645, precisao: 9 } },
  app_pontos_relatorio: { total: 3, resumo: { usados: 640, valorUsado: 32, vencidos: 180, aVencer: 240, emCirculacao: 1125, clientes: 7 }, porDia: [{ dia: emDias(-1), usados: 300, vencidos: 80 }, { dia: emDias(-3), usados: 340, vencidos: 100 }], linhas: [[1, "usado", -300, 15, "Mariana Alves"], [2, "vencido", -80, null, "Carlos Mendes"], [3, "usado", -340, 17, "João Pereira"]].map(([id, grupo, pontos, valor, cliente]) => ({ id, grupo, pontos, valor, cliente, clienteId: id, telefone: "18998880001", quando: ha(1440 * id), vendaId: valor ? id : null, pedidos: valor ? [`Pedido ${300 + id}`] : [], descricao: "Validade de 180 dias" })) },
};
/** A resposta para uma chamada do navegador, ou undefined quando não é da Gestão. */
export function respostaDaGestao(requisicao) {
  const caminho = new URL(requisicao.url()).pathname;
  if (caminho === "/api/ifood-webhook") return PAINEL_IFOOD;
  return BANCO[caminho.split("/").pop()];
}
