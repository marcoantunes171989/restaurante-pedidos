// Vendas dos últimos 30 dias por produto e o que falta no estoque. Funções puras.
import { somaDosItens } from "../../../lib/valorDoItem.js";

const DIA = 86400000;
export const JANELA = 30;
export const MARGEM_BAIXA = 50;
export const DIAS_DE_ALERTA = 7;

/** { de(produto): { quantidade, valor }, dias }. `dias`: quantos dias de venda a janela tem de verdade (loja nova não tem 30). */
export function vendasPorProduto(orders = [], agora = new Date()) {
  const desde = agora.getTime() - JANELA * DIA;
  const porId = new Map(), porNome = new Map();
  let primeiro = agora.getTime();
  for (const o of orders) {
    const quando = new Date(o.createdAtISO).getTime();
    if (o.status === "cancelled" || !(quando >= desde) || quando > agora.getTime()) continue;
    primeiro = Math.min(primeiro, quando);
    for (const i of o.items || []) {
      const [mapa, chave] = i.productId != null ? [porId, String(i.productId)] : [porNome, i.name];
      const v = mapa.get(chave) || { quantidade: 0, valor: 0 };
      v.quantidade += Number(i.quantity) || 0;
      v.valor += somaDosItens([i]);
      mapa.set(chave, v);
    }
  }
  const de = (p) => {
    const a = porId.get(String(p.id)), b = porNome.get(p.name);
    return { quantidade: (a?.quantidade || 0) + (b?.quantidade || 0), valor: (a?.valor || 0) + (b?.valor || 0) };
  };
  return { de, dias: Math.min(JANELA, Math.max(1, Math.ceil((agora.getTime() - primeiro) / DIA))) };
}

/** O que a tela Produtos mostra de cada um: preço que vale, margem, vendas e para quantos dias o estoque dura. */
export function montarProduto(p, vendas) {
  const preco = Number(p.precoPromocional) > 0 ? Number(p.precoPromocional) : Number(p.price) || 0;
  const custo = Number(p.cost) || 0;
  const { quantidade, valor } = vendas.de(p);
  const estoque = p.controlaEstoque ? Number(p.estoque) || 0 : null;
  const porDia = quantidade / vendas.dias;
  const dura = estoque == null ? null : estoque <= 0 ? 0 : porDia > 0 ? Math.floor(estoque / porDia) : null;
  const acabando = p.active !== false && estoque != null && (estoque <= (Number(p.estoqueMinimo) || 0) || estoque <= 0 || (dura != null && dura < DIAS_DE_ALERTA));
  const margem = preco > 0 && custo > 0 ? Math.round(((preco - custo) / preco) * 100) : null;
  return { id: p.id, p, nome: p.name, ativo: p.active !== false, preco, custo, margem, vendidos: quantidade, vendeu: valor, estoque, porDia, dura, acabando };
}
