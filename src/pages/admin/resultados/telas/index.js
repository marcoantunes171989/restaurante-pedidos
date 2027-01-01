// As telas de Resultados pelo id da rota (src/lib/relatoriosNav.js) e as folhas do fechamento.
import { montarAtendimento } from "./atendimento.js";
import { montarCanais } from "./canais.js";
import { montarClientes } from "./clientes.js";
import { montarEstoque } from "./estoque.js";
import { montarGeral } from "./geral.js";
import { montarPdv } from "./pdv.js";
import { montarPedidos } from "./pedidos.js";
import { montarProdutos } from "./produtos.js";
import { montarQuilo } from "./quilo.js";
import { montarSatisfacao } from "./satisfacao.js";

export const MONTAR = Object.freeze({
  geral: montarGeral, vendas: montarProdutos, cupom: montarPedidos, canais: montarCanais, pdv: montarPdv, quilo: montarQuilo,
  estoque: montarEstoque, clientes: montarClientes, permanencia: montarAtendimento, satisfacao: montarSatisfacao,
});

const RESUMO = [{ id: "nome", titulo: "Resultado" }, { id: "agora", titulo: "No período", tipo: "reais" }, { id: "antes", titulo: "Período anterior", tipo: "reais" }];

function resumo({ resumo: r, resumoAntes: a }) {
  const linha = (nome, de) => ({ nome, agora: de(r), antes: a ? de(a) : null });
  return {
    nome: "Resumo", colunas: RESUMO,
    linhas: [
      linha("Vendas", (x) => x.faturamento), linha("Produtos vendidos", (x) => x.subtotal), linha("Taxa de serviço", (x) => x.taxa), linha("Taxa de entrega", (x) => x.entrega), linha("Descontos e acréscimos", (x) => x.ajustes),
      linha("Custo dos produtos", (x) => (x.margem == null ? null : x.custo)), linha("Lucro dos produtos", (x) => x.margem), linha("Valor por pedido", (x) => x.ticket), linha("Cancelados", (x) => x.cancelados.valor),
    ],
  };
}

/** O fechamento em um arquivo só: o resumo e a tabela de cada tela que a loja tem. */
export function folhasDoFechamento(base, pesquisas, ids) {
  return [resumo(base), ...ids.map((id) => MONTAR[id](base, pesquisas)).map(({ titulo, tabela: t }) => ({ nome: titulo === "Resultados" ? t.titulo : titulo, colunas: t.colunas, linhas: t.linhas, total: t.total }))];
}
