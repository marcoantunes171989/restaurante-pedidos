// Regras do relatório de cupons: tempos de cada etapa, margem, anomalias,
// filtros e ordenação. Tudo calculado sobre os pedidos já carregados.
import { pedidoCombinaBuscaCompleta } from "../../lib/buscaPedido";
import { custoDoItem } from "../../lib/custoDaVenda.js";
import { canalDoPedido } from "../../lib/relatorios/analiseVendas.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { somaDosItens } from "../../lib/valorDoItem.js";
import { totalComTaxa } from "../pedidoUtil";
import { statusMap } from "../statusPedido";
import { dataDoCupom } from "./cupomImpressao.js";
import { minutosEntreISO } from "./tempoEContato.js";

// Cada etapa mede o intervalo entre dois horários que o pedido já registra.
export const tempoDaVenda = (o) => minutosEntreISO(o.createdAtISO, o.updatedAtISO);
export const tempoDePreparo = (o) => minutosEntreISO(o.preparoEmISO, o.prontoEmISO);
export const tempoAteACozinha = (o) => minutosEntreISO(o.createdAtISO, o.preparoEmISO);
export const tempoDeFechamento = (o) => minutosEntreISO(o.prontoEmISO, o.updatedAtISO);

// Média dos tempos que existem; 0 quando nenhum pedido tem o registro.
export function mediaDoTempo(pedidos, tempoDe) {
  const validos = pedidos.map(tempoDe).filter((v) => v != null);
  return validos.length ? validos.reduce((s, v) => s + v, 0) / validos.length : 0;
}

export function mapaDeCustos(products) {
  return Object.fromEntries(products.map((p) => [p.name, Number(p.cost) || 0]));
}

// Venda e custo dos itens com custo conhecido no dia da venda. Item sem custo fica fora do lucro, como no Dashboard.
export function custoDoPedido(o, custoPorNome) {
  const conhecidos = o.items.map((it) => ({ it, custo: custoDoItem(it, custoPorNome[it.name]) })).filter((x) => x.custo != null);
  return {
    vendido: somaDosItens(conhecidos.map((x) => x.it)),
    custo: conhecidos.reduce((s, x) => s + x.custo * x.it.quantity, 0),
    completo: conhecidos.length === o.items.length,
  };
}

// Lucro estimado do pedido: o que os itens com custo renderam.
export function margemDoCupom(o, custoPorNome) {
  const { vendido, custo } = custoDoPedido(o, custoPorNome);
  return vendido - custo;
}

// Detecção automática por cupom, só com dados reais do pedido.
export function anomaliasDoCupom(o, { custoPorNome, acoesLog, mediaPreparo, mediaCozinha }) {
  const lista = [];
  const preparo = tempoDePreparo(o);
  const cozinha = tempoAteACozinha(o);
  const removidos = o.items.reduce((s, it) => s + (it.removedIngredients?.length || 0), 0);
  const reimpressoes = acoesLog.get(o.id)?.reimpressoCount || 0;
  if (o.status === "cancelled") lista.push({ cor: "vermelho", texto: "Venda cancelada" });
  if (totalComTaxa(o) === 0) lista.push({ cor: "vermelho", texto: "Valor zerado" });
  if (Object.keys(custoPorNome).length > 0 && margemDoCupom(o, custoPorNome) < 0) lista.push({ cor: "vermelho", texto: "Lucro negativo" });
  if (preparo != null && mediaPreparo > 0 && preparo > mediaPreparo * 1.5) lista.push({ cor: "laranja", texto: "Tempo de preparo acima da média" });
  if (cozinha != null && mediaCozinha > 0 && cozinha > mediaCozinha * 1.5) lista.push({ cor: "laranja", texto: "Tempo de espera elevado" });
  if (reimpressoes >= 2) lista.push({ cor: "laranja", texto: `Múltiplas reimpressões (${reimpressoes}x)` });
  if (removidos >= 3) lista.push({ cor: "azul", texto: "Muitos ingredientes removidos" });
  return lista;
}

export const FILTROS_VAZIOS = {
  cliente: "", mesa: "", comanda: "", cupomId: "", produto: "",
  categoria: "todas", canal: "todos", formaPag: "todas", status: "todos",
  valorMin: "", valorMax: "", lucroMin: "", lucroMax: "", tempoPrepMin: "", tempoPrepMax: "",
  horaIni: "", horaFim: "", somenteReimpressos: false,
};

export function filtrosEstaoAtivos(f) {
  const textosPreenchidos = [f.cliente, f.mesa, f.comanda, f.cupomId, f.produto].some((v) => v.trim());
  const escolhasMudadas = f.categoria !== "todas" || f.canal !== "todos" || f.formaPag !== "todas" || f.status !== "todos";
  const faixasPreenchidas = [f.valorMin, f.valorMax, f.lucroMin, f.lucroMax, f.tempoPrepMin, f.tempoPrepMax, f.horaIni, f.horaFim].some(Boolean);
  return textosPreenchidos || escolhasMudadas || faixasPreenchidas || f.somenteReimpressos;
}

export const formaDePagamentoDe = (o) => o.pagamentoForma || "Não informado";
export const categoriaDoItem = (it, catPorNomeProd) => catPorNomeProd[it.name] || "Outros";

const contem = (texto, trecho) => String(texto).toLowerCase().includes(trecho.trim().toLowerCase());

// Filtros de "contém texto" no pedido: [chave do filtro, valor do pedido].
const FILTROS_DE_TEXTO = [
  ["cliente", (o) => o.customer || ""],
  ["mesa", (o) => o.table || ""],
  ["comanda", (o) => o.command || ""],
  ["cupomId", (o) => o.id],
];

// "1.234,50", "50,00" e "50.5" digitados no filtro → número. Com vírgula, o ponto é de milhar.
export function numeroDigitado(texto) {
  const t = String(texto).trim();
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}

// Faixas numéricas: [filtro mínimo, filtro máximo, valor do pedido (nulo = sem dado)].
function dentroDasFaixas(o, f, custoPorNome) {
  const valor = totalComTaxa(o);
  const lucro = margemDoCupom(o, custoPorNome);
  const preparo = tempoDePreparo(o);
  if (f.valorMin.trim() && valor < numeroDigitado(f.valorMin)) return false;
  if (f.valorMax.trim() && valor > numeroDigitado(f.valorMax)) return false;
  if (f.lucroMin.trim() && lucro < numeroDigitado(f.lucroMin)) return false;
  if (f.lucroMax.trim() && lucro > numeroDigitado(f.lucroMax)) return false;
  if (f.tempoPrepMin.trim() && (preparo == null || preparo < numeroDigitado(f.tempoPrepMin))) return false;
  if (f.tempoPrepMax.trim() && (preparo == null || preparo > numeroDigitado(f.tempoPrepMax))) return false;
  return true;
}

function dentroDoHorario(o, f) {
  if (!((f.horaIni || f.horaFim) && o.createdAtISO)) return true;
  const hm = new Date(o.createdAtISO).toTimeString().slice(0, 5);
  if (f.horaIni && hm < f.horaIni) return false;
  if (f.horaFim && hm > f.horaFim) return false;
  return true;
}

export function cupomPassaNosFiltros(o, { busca, filtros: f, catPorNomeProd, acoesLog, custoPorNome }) {
  if (busca.trim().toLowerCase() && !pedidoCombinaBuscaCompleta(o, busca)) return false;
  for (const [chave, valorDe] of FILTROS_DE_TEXTO) {
    if (f[chave].trim() && !contem(valorDe(o), f[chave])) return false;
  }
  if (f.produto.trim() && !o.items.some((it) => contem(it.name, f.produto))) return false;
  if (f.categoria !== "todas" && !o.items.some((it) => categoriaDoItem(it, catPorNomeProd) === f.categoria)) return false;
  if (f.canal !== "todos" && canalDoPedido(o) !== f.canal) return false;
  if (f.formaPag !== "todas" && formaDePagamentoDe(o) !== f.formaPag) return false;
  if (f.status !== "todos" && o.status !== f.status) return false;
  if (f.somenteReimpressos && !(acoesLog.get(o.id)?.reimpressoCount > 0)) return false;
  return dentroDasFaixas(o, f, custoPorNome) && dentroDoHorario(o, f);
}

export function ordenarCupons(lista, ordenacao, custoPorNome) {
  const instante = (o) => new Date(o.createdAtISO || 0);
  return [...lista].sort((x, y) => {
    if (ordenacao === "antigo") return instante(x) - instante(y);
    if (ordenacao === "maior") return totalComTaxa(y) - totalComTaxa(x);
    if (ordenacao === "menor") return totalComTaxa(x) - totalComTaxa(y);
    if (ordenacao === "maiorLucro") return margemDoCupom(y, custoPorNome) - margemDoCupom(x, custoPorNome);
    return instante(y) - instante(x); // recente (padrão)
  });
}

export const CABECALHO_DO_CSV = ["Cupom", "Mesa", "Comanda", "Cliente", "Data", "Status", "Forma de pagamento", "Valor"];

export function linhasDoCsv(lista) {
  return lista.map((o) => [
    o.id, o.table || "", o.command || "", o.customer || "", dataDoCupom(o),
    statusMap[o.status]?.label || o.status, o.pagamentoForma || "", Number(totalComTaxa(o).toFixed(2)),
  ]);
}

// Resumo de uma lista de cupons para o rodapé da barra de ações em lote.
export function textoDoResumoEmLote(qtd, filtrado, lista) {
  return `${qtd} cupom(ns) na lista${filtrado ? ` · ${formatCurrency(lista.reduce((s, o) => s + totalComTaxa(o), 0))} no filtro` : ""}. Arquivar e enviar valem só nesta sessão. Para cancelar um pedido, use Pedidos ou Cozinha.`;
}
