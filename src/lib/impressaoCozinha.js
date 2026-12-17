/**
 * Para onde vai cada item de um pedido na produção.
 *
 * Setor (painel da cozinha / comanda por área): o do produto; sem ele, o da categoria.
 * Impressora: a do produto; sem ela, a da categoria; se nenhuma for achada no
 * cadastro, a que ainda estiver escrita no próprio setor (legado, migration 077).
 *
 * Cada comanda vira uma linha em `tab_impressoes_cozinha`, acompanhada no administrativo.
 */
import { rotuloNumeroPedido, numeroPedidoDigitos } from "./numeroPedido";

const mesmoId = (a, b) => String(a) === String(b);
const porId = (lista, id) => lista.find((x) => mesmoId(x.id, id)) || null;

// Casa pelo id do item ou, na falta, pelo nome.
function localizarProduto(item, products = []) {
  const id = item?.productId;
  const nome = item?.name;
  return products.find((p) => (id != null && mesmoId(p.id, id)) || (nome && p.name === nome)) || null;
}

function localizarCategoria(produto, item, categories = []) {
  const id = produto?.categoriaId ?? item?.categoriaId ?? null;
  const nome = produto?.category || produto?.categoria || item?.category || "";
  return categories.find((c) => (id != null && mesmoId(c.id, id)) || (nome && c.nome === nome)) || null;
}

// Vínculo (setor ou impressora) com a origem dele. A categoria só é procurada quando o produto não decide.
function escolherVinculo(campo, produto, item, obterCategoria) {
  const direto = produto?.[campo] ?? item?.[campo] ?? null;
  if (direto != null) return { id: direto, origem: "produto" };
  const daCategoria = obterCategoria()?.[campo];
  if (daCategoria != null) return { id: daCategoria, origem: "categoria" };
  return { id: null, origem: null };
}

/** Resolve o setor do item: produto > categoria. */
export function resolverSetorDoItem(item, { products = [], categories = [], setores = [] } = {}) {
  const produto = localizarProduto(item, products);
  const vinculo = escolherVinculo("setorId", produto, item, () => localizarCategoria(produto, item, categories));
  const setor = vinculo.id == null ? null : porId(setores, vinculo.id);
  return { setorId: vinculo.id, setor, origem: vinculo.origem, produto };
}

// Impressora ainda apontada no setor (antes do cadastro dedicado).
function impressoraLegada(setor) {
  if (!(setor?.impressoraNome || "").trim()) return null;
  return {
    id: null,
    nome: setor.impressoraNome,
    destino: setor.impressoraDestino || "",
    impressaoAuto: setor.impressaoAuto !== false,
    ativo: true,
  };
}

/**
 * Resolve a impressora do item: produto > categoria > legado do setor.
 * Retorna também o setor resolvido para montar a comanda.
 */
export function resolverImpressoraDoItem(item, ctx = {}) {
  const { categories = [], impressoras = [] } = ctx;
  const doSetor = resolverSetorDoItem(item, ctx);
  const categoria = localizarCategoria(doSetor.produto, item, categories);
  const vinculo = escolherVinculo("impressoraId", doSetor.produto, item, () => categoria);

  const cadastrada = vinculo.id == null ? null : porId(impressoras, vinculo.id);
  const legada = cadastrada ? null : impressoraLegada(doSetor.setor);
  const impressora = cadastrada || legada;

  // A legada não tem cadastro: o vínculo por id deixa de valer.
  const impressoraId = legada ? null : (impressora?.id ?? vinculo.id);
  const origemImpressora = legada ? "setor-legado" : vinculo.origem;
  return Object.assign({}, doSetor, { impressoraId, impressora, origemImpressora, categoria });
}

// Cada par setor + impressora é uma comanda separada.
function chaveDoGrupo({ setorId, impressoraId, impressora }) {
  const alvo = impressoraId != null
    ? `id:${impressoraId}`
    : `nome:${(impressora?.nome || "").trim().toLowerCase() || "sem"}`;
  return `${setorId}::${alvo}`;
}

function novoGrupo({ setor, impressora, impressoraId, origem, origemImpressora }) {
  return {
    setorId: setor.id,
    setorNome: setor.nome,
    impressoraId: impressora?.id ?? impressoraId ?? null,
    impressoraNome: impressora?.nome || "",
    impressoraDestino: impressora?.destino || "",
    impressaoAuto: impressora ? impressora.impressaoAuto !== false : true,
    origemVinculo: origem,
    origemImpressora,
    itens: [],
  };
}

// Setores na ordem do cadastro (inativos ou desconhecidos no fim); empate pelo nome da impressora.
function ordenarGrupos(grupos, setores) {
  const ordem = setores.filter((s) => s.ativo !== false).map((s) => String(s.id));
  const posicao = (grupo) => {
    const i = ordem.indexOf(String(grupo.setorId));
    return i === -1 ? 999 : i;
  };
  return grupos.sort((a, b) =>
    posicao(a) - posicao(b)
    || String(a.impressoraNome || "").localeCompare(String(b.impressoraNome || ""), "pt-BR"));
}

/**
 * Agrupa itens por setor + impressora (ignora itens sem setor).
 * Assim cada driver recebe só os itens corretos daquele setor.
 */
export function agruparItensPorSetorCadastro(itens = [], ctx = {}) {
  const porChave = new Map();
  const semSetor = [];

  for (let indice = 0; indice < itens.length; indice += 1) {
    const item = itens[indice];
    // Prato pesado na balança (comida por quilo) já saiu do buffet: não vai para a produção.
    if (item?.unidade === "kg") continue;
    const destino = resolverImpressoraDoItem(item, ctx);
    if (!destino.setorId || !destino.setor) {
      semSetor.push({ ...item, _idx: indice });
      continue;
    }
    const chave = chaveDoGrupo(destino);
    if (!porChave.has(chave)) porChave.set(chave, novoGrupo(destino));
    porChave.get(chave).itens.push({
      ...item,
      _idx: indice,
      _origemVinculo: destino.origem,
      _origemImpressora: destino.origemImpressora,
    });
  }

  return { grupos: ordenarGrupos([...porChave.values()], ctx.setores || []), semSetor };
}

// Pedido do WhatsApp (migration 247) ou do iFood sai marcado no cupom da cozinha.
const ORIGENS_MARCADAS = new Map([["whatsapp", "WhatsApp"], ["ifood", "iFood"]]);

// Ex.: "WhatsApp · Delivery · Pedido Nº 12".
function descreverAtendimento(pedido, mesa) {
  const canal = /externo|entreg|retir/i.test(mesa) ? "Delivery" : "Salão";
  return [ORIGENS_MARCADAS.get(pedido?.origem), canal, rotuloNumeroPedido(pedido)].filter(Boolean).join(" · ");
}

function itemDaFila(item, grupo) {
  return {
    name: item.name,
    quantity: item.quantity,
    observation: item.observation || "",
    removedIngredients: item.removedIngredients || [],
    extraIngredients: item.extraIngredients || [],
    selectedOptions: item.selectedOptions || [],
    origemVinculo: item._origemVinculo || grupo.origemVinculo,
    origemImpressora: item._origemImpressora || grupo.origemImpressora,
  };
}

/** Monta o payload das filas de impressão a partir de um pedido. */
export function montarFilasImpressaoPedido(pedido, ctx = {}, origem = "sistema") {
  const itens = Array.isArray(pedido?.items) ? pedido.items : [];
  const { grupos, semSetor } = agruparItensPorSetorCadastro(itens, ctx);
  const mesa = pedido?.table || "";
  // O que é igual em todas as comandas do pedido.
  const identificacao = {
    mesa,
    comanda: pedido?.command || "",
    atendimento: descreverAtendimento(pedido, mesa),
    garcom: pedido?.garcom || ctx.garcom || "",
  };

  const lojaId = pedido?.lojaId ?? ctx.lojaId ?? null;
  const pedidoId = String(pedido?.id || "");
  const pedidoNumero = numeroPedidoDigitos(pedido);

  const filas = grupos.map((grupo) => ({
    lojaId,
    pedidoId,
    pedidoNumero,
    setorId: grupo.setorId,
    setorNome: grupo.setorNome,
    impressoraId: grupo.impressoraId ?? null,
    impressoraNome: grupo.impressoraNome,
    impressoraDestino: grupo.impressoraDestino,
    impressaoAuto: grupo.impressaoAuto !== false,
    ...identificacao,
    itens: grupo.itens.map((item) => itemDaFila(item, grupo)),
    status: "pendente",
    origem,
    precisaIntervencao: !(grupo.impressoraNome || "").trim(),
    tentativas: 0,
  }));

  return { filas, semSetor, grupos };
}

const CHIP_NEUTRO = "bg-[#EDF0F4] text-[#52606D]";
const STATUS_IMPRESSAO = new Map([
  ["pendente", { label: "Pendente", chip: "bg-[#FBEFC4] text-[#012E46]" }],
  ["impresso", { label: "Impresso", chip: "bg-[#DFF3E6] text-[#1F7A3D]" }],
  ["erro", { label: "Erro", chip: "bg-[#FDE8E8] text-[#B42318]" }],
  ["cancelado", { label: "Cancelado", chip: CHIP_NEUTRO }],
  ["reimpresso", { label: "Reimpresso", chip: "bg-[#E0F0F4] text-[#012E46]" }],
]);

export function rotuloStatusImpressao(status) {
  const conhecido = STATUS_IMPRESSAO.get(status);
  return conhecido ? { ...conhecido } : { label: status || "—", chip: CHIP_NEUTRO };
}

export const TIPOS_IMPRESSORA = [
  { id: "local", label: "Local (driver instalado)" },
  { id: "rede", label: "Rede (IP / porta)" },
  { id: "compartilhada", label: "Compartilhamento Windows" },
];

export function rotuloTipoImpressora(tipo) {
  const encontrado = TIPOS_IMPRESSORA.find((t) => t.id === tipo);
  return encontrado?.label || tipo || "Local";
}

const ENTIDADES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapar = (valor) => String(valor ?? "").replace(/[&<>"]/g, (c) => ENTIDADES[c]);
const divisoria = (margem) => `<div style="border-top:1px dashed #000;margin:${margem}px 0"></div>`;
const bloco = (estilo, conteudo) => `<div style="${estilo}">${conteudo}</div>`;

/** HTML simples de teste de impressão térmica. */
export function htmlTesteImpressora(impressora, lojaInfo = null) {
  const dados = [
    ["Tipo", rotuloTipoImpressora(impressora?.tipo), 4],
    ["Destino", impressora?.destino || "—", 2],
    ["Auto", impressora?.impressaoAuto === false ? "manual" : "ativa", 2],
  ].map(([rotulo, valor, topo]) => bloco(`font-size:11px;margin-top:${topo}px`, `${rotulo}: ${escapar(valor)}`));

  const corpo = [
    bloco("text-align:center;font-weight:800;font-size:14px", escapar(lojaInfo?.nome || "Pedido Prime")),
    bloco("text-align:center;font-size:11px;margin:4px 0 8px", "TESTE DE IMPRESSORA"),
    divisoria(6),
    bloco("font-size:12px;font-weight:700", escapar(impressora?.nome || "Impressora")),
    ...dados,
    divisoria(8),
    bloco("font-size:10px;text-align:center", escapar(new Date().toLocaleString("pt-BR"))),
    bloco("font-size:10px;text-align:center;margin-top:6px", "Se este cupom saiu na impressora correta,<br/>o apontamento está OK."),
  ].map((trecho) => `  ${trecho}`).join("\n");

  return `
<div class="c" style="font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;width:72mm;padding:4mm;color:#000">
${corpo}
</div>`;
}
