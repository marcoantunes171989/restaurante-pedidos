// Uma tesouraria em movimento, sem banco: caixas a conferir e conferidos, contagem com diferença e correções.
const ha = (dias, horas = 0) => new Date(Date.now() - dias * 864e5 - horas * 36e5).toISOString();
const FORMAS = ["Dinheiro", "Cartão de crédito", "Cartão de débito", "iFood", "PIX", "Vale-refeição"];
const caixa = (id, pdv, operador, dias, extra = {}) => ({ id, codigo: `CX-${4300 + id}`, abertoEm: ha(dias, 9), fechadoEm: ha(dias), pdv, operador, contagens: 0, conferidoEm: null, conferidoPor: null, resultado: null, formas: FORMAS, ...extra });
const conferido = (id, pdv, operador, dias, diferenca, bateu = diferenca === 0) => caixa(id, pdv, operador, dias, { contagens: 1, conferidoEm: ha(dias - 0.5), conferidoPor: "Marco Antônio", resultado: { diferenca, bateu }, formas: null });
export const pendentes = [caixa(21, "Caixa 1", "Ana Souza", 0.1), caixa(20, "Caixa 2", "Bruno Lima", 1, { contagens: 1 }), caixa(18, "Caixa 1", "Ana Souza", 3)];
export const conferidos = [conferido(17, "Caixa 2", "Bruno Lima", 4, -35), conferido(16, "Caixa 1", "Ana Souza", 5, 0), conferido(15, "Caixa 1", "Carla Nunes", 6, 0), conferido(14, "Caixa 2", "Bruno Lima", 7, 0, false), conferido(13, "Caixa 1", "Ana Souza", 8, 12.5), conferido(3, "Caixa 1", "Ana Souza", 60, -9)];
export const correcoes = [{ id: 2, caixaId: 17, de: "Cartão de débito", para: "PIX", valor: 48, motivo: "Operador marcou a forma errada", por: "Marco Antônio", quando: ha(4), referencia: "Venda 880", mesa: "Mesa 2", comNota: true }, { id: 1, caixaId: 3, de: "PIX", para: "Dinheiro", valor: 15, motivo: "Cliente trocou na hora", por: "Marco Antônio", quando: ha(60), referencia: "Venda 410", mesa: "Balcão" }];
const venda = (id, mesa, forma, valor, extra = {}) => ({ pagamentoId: id, referencia: `Venda ${900 + id}`, quando: ha(0.2), mesa, total: valor, comNota: false, parcelas: [{ posicao: 1, forma, valor, motivo: null }], ...extra });
export const resultado = {
  caixaId: 21, codigo: "CX-4321", situacao: "pendente", contagens: 1, proximoFundo: null, justificativa: null, conferidoEm: null, conferidoPor: null, permiteCorrigir: true, estornos: 0, semLigacao: 0, correcoes: [],
  historicoDeContagens: [{ numero: 1, por: "Marco Antônio", quando: ha(0), contado: { Dinheiro: 640, "Cartão de crédito": 1250, "Cartão de débito": 432.5, PIX: 890 } }],
  formas: [["Dinheiro", 660, 640, 640], ["Cartão de crédito", 1250, 1250, 1250], ["Cartão de débito", 480.5, 432.5, 432.5], ["PIX", 842, null, 890]].map(([forma, esperado, informado, contado]) => ({ forma, esperado, informado, contado })),
  vendas: [venda(1, "Mesa 4", "Cartão de débito", 48), venda(2, "Mesa 7", "PIX", 92), venda(3, "Balcão", "Dinheiro", 35, { comNota: true })],
};
export const caixas = [{ id: 21, valorAbertura: 200 }];
const mov = (id, tipo, valor, descricao, horas) => ({ id, caixa_id: 21, loja_id: 9, tipo, valor, descricao, criado_em: ha(0, horas), autorizado_por_nome: tipo === "venda" ? null : "Marco Antônio" });
const movimentos = [mov(1, "venda", 910, "Venda Dinheiro · Mesa 1", 8), mov(2, "suprimento", 50, "Troco", 7), mov(3, "sangria", 300, "Cofre", 6), mov(4, "sangria", 200, "Cofre", 4), mov(5, "venda", 842, "Venda PIX · Mesa 2", 5)];

/** A resposta para uma chamada do navegador, ou undefined quando não é da tesouraria. */
export function respostaDaTesouraria(requisicao) {
  const url = new URL(requisicao.url());
  const nome = url.pathname.split("/").pop();
  if (nome === "tab_caixa_mov") return ["eq.20", "eq.21"].includes(url.searchParams.get("caixa_id")) ? movimentos : undefined;
  if (nome === "app_tesouraria_caixas") return requisicao.postDataJSON()?.p_conferidos ? { permiteCorrigir: true, pendentes: 3, caixas: conferidos } : { permiteCorrigir: true, pendentes: 3, caixas: pendentes };
  return { app_tesouraria_contar: resultado, app_tesouraria_resultado: resultado, app_pagamento_correcoes: correcoes, app_tesouraria_regras: { confere: true, corrigirForma: true, mostrarValores: false } }[nome];
}
