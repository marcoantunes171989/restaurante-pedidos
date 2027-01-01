// Uma loja em movimento para as telas de Operação: mesas ocupadas, chamados, impressoras e a fila de impressão.
const ha = (min) => new Date(Date.now() - min * 6e4).toISOString();
const pedido = (n, mesa, customer, status, min, itens, extra = {}) => ({
  id: `OP-${n}`, numero: n, lojaId: 9, table: mesa, command: `HAM-${String(n).padStart(6, "0")}`, customer, clienteTelefone: "", status, paymentStatus: "pending", createdAtISO: ha(min), preparoEmISO: status === "received" ? null : ha(min - 3), prontoEmISO: status === "ready" ? ha(4) : null,
  items: itens.map(([quantity, name, price], i) => ({ id: i + 1, name, quantity, price })), ...extra,
});
export const orders = [
  pedido(2, "Mesa 02", "Ana Paula", "preparing", 21, [[2, "X-Burger da casa com bacon e queijo", 32.9], [1, "Batata frita média", 18]]),
  pedido(4, "Mesa 04", "João Pereira", "delivered", 74, [[2, "X-Salada", 24.9], [1, "Porção de frango", 46], [4, "Chope", 12]], { paymentStatus: "requested" }),
  pedido(5, "Mesa 05", "", "preparing", 16, [[3, "X-Tudo", 34.9], [3, "Suco natural 500 ml", 12]]), pedido(7, "Mesa 07", "Mariana Alves de Souza", "ready", 28, [[1, "X-Frango", 26.9]]),
  pedido(8, "Mesa 08", "", "received", 4, [[2, "X-Burger da casa com bacon e queijo", 32.9]]), pedido(9, "Mesa 09", "Carlos Mendes", "preparing", 32, [[4, "X-Tudo", 34.9], [2, "Batata frita média", 18]]),
  pedido(12, "Mesa 12", "", "delivered", 52, [[2, "X-Salada", 24.9]]), pedido(13, "Mesa 14", "Renata Lima", "ready", 24, [[2, "X-Tudo", 34.9]]),
];
export const mesas = Array.from({ length: 16 }, (_, i) => ({ id: i + 1, numero: i + 1, nome: i === 2 ? "Mesa da janela" : "", capacidade: [2, 4, 6][i % 3], localizacao: i < 12 ? "Salão" : "Varanda", active: i !== 15, lojaId: 9 }));
const chamado = (id, mesa, tipo, min, atendidoPor = null, resposta = null) => ({ id, mesa, tipo, comanda: "", lojaId: 9, status: resposta == null ? "pendente" : "atendido", criadoEmISO: ha(min), atendidoPor, atendidoEmISO: resposta == null ? null : ha(min - resposta) });
export const chamados = [chamado(1, "Mesa 04", "conta", 11), chamado(2, "Mesa 09", "garcom", 6), chamado(3, "Mesa 12", "conta", 3, 2), ...Array.from({ length: 9 }, (_, i) => chamado(10 + i, `Mesa 0${1 + (i % 4)}`, ["conta", "garcom", "ajuda", "limpeza"][i % 4], 20 + i * 6, 2 + (i % 2), 2 + (i % 5)))];
export const impressoras = [
  { id: 1, nome: "Cozinha", tipo: "rede", destino: "192.168.0.50:9100", ativo: true, impressaoAuto: true, ordem: 0, lojaId: 9 }, { id: 2, nome: "Bar", tipo: "compartilhada", destino: "\\\\CAIXA01\\Bar", ativo: true, impressaoAuto: true, ordem: 1, lojaId: 9, observacao: "Fila compartilhada do computador do bar" },
  { id: 3, nome: "Caixa", tipo: "local", destino: "EPSON TM-T20", ativo: true, impressaoAuto: false, ordem: 2, imprimeNfce: true, imprimeComprovante: true, lojaId: 9 }, { id: 4, nome: "Reserva", tipo: "local", destino: "Bematech MP-4200 TH", ativo: false, ordem: 3, lojaId: 9 },
];
const fila = (id, setorNome, mesa, itens, impressora, status, min, extra = {}) => ({ id, pedidoId: `OP-${id}`, setorNome, mesa, comanda: `HAM-${String(id).padStart(6, "0")}`, itens: itens.map(([quantity, name]) => ({ quantity, name })), impressoraId: impressora.id, impressoraNome: impressora.nome, status, origem: "tablet", criadoEmISO: ha(min), impressoEmISO: status === "impresso" ? ha(min) : null, lojaId: 9, ...extra });
export const impressoes = [
  fila(9, "Bar", "Mesa 09", [[4, "Guaraná"]], impressoras[1], "erro", 12, { erroMsg: "A impressora não respondeu" }), fila(5, "Bar", "Mesa 05", [[3, "Suco natural 500 ml"]], impressoras[1], "erro", 16, { erroMsg: "A impressora não respondeu" }),
  fila(8, "Cozinha", "Mesa 08", [[2, "X-Burger da casa com bacon e queijo"]], impressoras[0], "pendente", 4), ...[2, 4, 7, 12].map((n) => fila(n, "Cozinha", `Mesa ${String(n).padStart(2, "0")}`, [[2, "X-Salada"]], impressoras[0], "impresso", 20 + n)),
];
export const categoriasComImpressora = { 1: 1 }; // Lanches sai na Cozinha; Bebidas fica sem impressora
