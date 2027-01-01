// Quem compra, quanto compra e quem parou de comprar. Funções puras sobre os clientes e os pedidos já carregados.
import { intervaloPeriodo } from "../../../lib/relatorios/analiseVendas.js";
import { somaDosItens } from "../../../lib/valorDoItem.js";

const DIA = 86400000;
/** Regras que a empresa pode mudar (config_crm). */
export const REGRAS_PADRAO = { vipPedidos: 5, vipValor: 200, inatividadeDias: 30 };
export const GRUPOS = { fiel: ["Fiel", "bom"], sumiu: ["Sumiu", "ruim"], risco: ["Demorando", "atencao"], voltou: ["Voltou", ""], novo: ["Novo", ""], parado: ["Sem compra no período", ""], nunca: ["Nunca comprou", ""] };

export function formatarTelefone(t) {
  const d = String(t || "").replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return t || "Sem telefone";
}
export const linkWhats = (tel) => `https://wa.me/55${String(tel || "").replace(/\D/g, "")}`;
export const quandoFoi = (dias) => (dias == null ? "nunca" : dias <= 0 ? "hoje" : dias === 1 ? "ontem" : `há ${dias} dias`);

const maisFrequente = (mapa) => Object.entries(mapa).sort((a, b) => b[1] - a[1])[0] || null;

/**
 * Junta cada cliente aos pedidos dele pelo telefone. Pedidos, gasto e costume são do período; a última compra e o intervalo
 * entre compras saem de todo o histórico, senão num período curto ninguém apareceria como sumido.
 */
export function montarClientes({ clientes = [], orders = [], transacoes = [], regras = REGRAS_PADRAO, periodo = "30", ini = "", fim = "", agora = Date.now() }) {
  const [de, ate] = intervaloPeriodo(periodo, ini, fim);
  const porTelefone = new Map();
  for (const o of orders) {
    if (!o.clienteTelefone || o.status === "cancelled" || !o.createdAtISO) continue;
    const t = new Date(o.createdAtISO).getTime();
    const h = porTelefone.get(o.clienteTelefone) || { datas: [], pedidos: [] };
    h.datas.push(t);
    if (t >= de && t <= ate) h.pedidos.push(o);
    porTelefone.set(o.clienteTelefone, h);
  }
  const pontos = new Map();
  for (const t of transacoes) if (t.clienteId != null) pontos.set(t.clienteId, (pontos.get(t.clienteId) || 0) + t.pontos);

  return clientes.map((c) => {
    const h = porTelefone.get(c.telefone) || { datas: [], pedidos: [] };
    const pedidos = [...h.pedidos].sort((a, b) => new Date(b.createdAtISO) - new Date(a.createdAtISO));
    const gasto = pedidos.reduce((s, o) => s + somaDosItens(o.items), 0);
    const primeiro = h.datas.length ? Math.min(...h.datas) : null, ultimo = h.datas.length ? Math.max(...h.datas) : null;
    const diasSem = ultimo == null ? null : Math.floor((agora - ultimo) / DIA);
    const intervalo = h.datas.length >= 2 ? Math.round((ultimo - primeiro) / DIA / (h.datas.length - 1)) : null;
    const itens = {}, horas = {};
    for (const o of pedidos) {
      for (const i of o.items || []) itens[i.name] = (itens[i.name] || 0) + (Number(i.quantity) || 0);
      const hora = new Date(o.createdAtISO).getHours();
      const turno = hora < 12 ? "De manhã" : hora < 18 ? "À tarde" : "À noite";
      horas[turno] = (horas[turno] || 0) + 1;
    }
    const sumiu = diasSem != null && diasSem > regras.inatividadeDias;
    const risco = !sumiu && intervalo != null && diasSem > intervalo * 1.5;
    const fiel = pedidos.length > 0 && (pedidos.length >= regras.vipPedidos || gasto >= regras.vipValor);
    const grupo = !h.datas.length ? "nunca" : sumiu ? "sumiu" : risco ? "risco" : fiel ? "fiel" : pedidos.length >= 2 ? "voltou" : !pedidos.length ? "parado" : h.datas.length === 1 ? "novo" : "voltou";
    return {
      id: `${c.telefone}|${c.id}`, cliente: c, nome: c.nome || "Sem nome", telefone: c.telefone, pedidos, quantos: pedidos.length, noHistorico: h.datas.length, gasto, porPedido: pedidos.length ? gasto / pedidos.length : null,
      ultimo, diasSem, intervalo, sumiu, risco, fiel, grupo, costuma: maisFrequente(itens)?.[0] || "", itens, turno: maisFrequente(horas)?.[0] || "", pontos: pontos.get(c.id) || 0,
    };
  }).sort((a, b) => b.gasto - a.gasto || b.noHistorico - a.noHistorico || a.nome.localeCompare(b.nome, "pt-BR"));
}

export function resumoDosClientes(lista) {
  const compraram = lista.filter((c) => c.quantos > 0), voltaram = lista.filter((c) => c.quantos >= 2);
  const intervalos = lista.map((c) => c.intervalo).filter((v) => v != null);
  const itens = new Map();
  for (const c of lista) for (const [nome, q] of Object.entries(c.itens)) itens.set(nome, (itens.get(nome) || 0) + q);
  return {
    compraram: compraram.length, voltaram: voltaram.length, taxa: compraram.length ? (voltaram.length / compraram.length) * 100 : null,
    intervalo: intervalos.length ? Math.round(intervalos.reduce((s, v) => s + v, 0) / intervalos.length) : null,
    gasto: lista.reduce((s, c) => s + c.gasto, 0), pedidos: lista.reduce((s, c) => s + c.quantos, 0),
    itens: [...itens].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor).slice(0, 5),
  };
}
