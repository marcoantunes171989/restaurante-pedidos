// Para onde vai cada item de um pedido na produção.
//  - Setor (painel da cozinha e comanda por área): vale o do produto; se faltar, o da categoria.
//  - Impressora: vale a do produto; se faltar, a do setor (migration 421); se faltar, a da categoria.
//    Se nenhuma estiver no cadastro, usa-se a que ainda estiver escrita no setor (legado da migration 077).
// Cada comanda gera uma linha em `tab_impressoes_cozinha`, que o painel administrativo acompanha.
import { rotuloNumeroPedido, numeroPedidoDigitos } from "./numeroPedido";

/* ------------------------------------------------------------------ */
/* Localização no cadastro                                             */
/* ------------------------------------------------------------------ */

// Ids chegam como número ou texto conforme a origem; compara sempre como texto.
const mesmoId = (a, b) => String(a) === String(b);
const porId = (lista, id) => lista.find((registro) => mesmoId(registro.id, id)) || null;

// O produto do item: casa pelo id e, na falta, pelo nome.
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

// Vínculo do item e de onde veio. A categoria só é consultada
// quando o produto não decide.
function escolherVinculo(campo, produto, item, obterCategoria) {
  const direto = produto?.[campo] ?? item?.[campo] ?? null;
  if (direto != null) return { id: direto, origem: "produto" };
  const daCategoria = obterCategoria()?.[campo];
  if (daCategoria != null) return { id: daCategoria, origem: "categoria" };
  return { id: null, origem: null };
}

/* ------------------------------------------------------------------ */
/* Setor e impressora do item                                          */
/* ------------------------------------------------------------------ */

/** Setor do item: produto, depois categoria. */
export function resolverSetorDoItem(item, contexto = {}) {
  const { products = [], categories = [], setores = [] } = contexto;
  const produto = localizarProduto(item, products);
  const vinculo = escolherVinculo("setorId", produto, item, () => localizarCategoria(produto, item, categories));
  const setor = vinculo.id == null ? null : porId(setores, vinculo.id);
  return { setorId: vinculo.id, setor, origem: vinculo.origem, produto };
}

/** Impressora cadastrada e ativa em que o produto sai hoje, e de onde veio: { nome, origem }. null = não sai no papel. */
export function impressoraDoProduto(produto, ctx) {
  const { impressora, origemImpressora } = resolverImpressoraDoItem({ productId: produto.id }, { ...ctx, products: [produto] });
  return impressora?.id != null && impressora.ativo !== false ? { id: impressora.id, nome: impressora.nome, origem: origemImpressora } : null;
}

// Impressora ainda apontada no próprio setor (de antes do cadastro dedicado).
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

// Impressora do item: produto, depois setor, depois categoria, depois o legado do setor.
// O setor resolvido também é devolvido, para a montagem da comanda.
export function resolverImpressoraDoItem(item, ctx = {}) {
  const { categories = [], impressoras = [] } = ctx;
  const doSetor = resolverSetorDoItem(item, ctx);
  const categoria = localizarCategoria(doSetor.produto, item, categories);
  const candidatas = [
    { id: doSetor.produto?.impressoraId ?? item?.impressoraId ?? null, origem: "produto" },
    { id: doSetor.setor?.impressoraId ?? null, origem: "setor" },
    { id: categoria?.impressoraId ?? null, origem: "categoria" },
  ].filter((v) => v.id != null);
  // Inativada ou excluída não recebe: passa para a próxima. Sem nenhuma ativa, fica a primeira, como registro do destino.
  const ativa = (v) => { const i = porId(impressoras, v.id); return !!i && i.ativo !== false; };
  const vinculo = candidatas.find(ativa) || candidatas[0] || { id: null, origem: null };

  const cadastrada = vinculo.id == null ? null : porId(impressoras, vinculo.id);
  const legada = cadastrada ? null : impressoraLegada(doSetor.setor);
  const impressora = cadastrada || legada;

  // A legada não tem cadastro, então o vínculo por id deixa de valer.
  const impressoraId = legada ? null : (impressora?.id ?? vinculo.id);
  const origemImpressora = legada ? "setor-legado" : vinculo.origem;
  return Object.assign({}, doSetor, { impressoraId, impressora, origemImpressora, categoria });
}

/* ------------------------------------------------------------------ */
/* Agrupamento em comandas                                             */
/* ------------------------------------------------------------------ */

// Cada par setor + impressora é uma comanda separada.
function chaveDoGrupo({ setorId, impressoraId, impressora }) {
  const alvo =
    impressoraId != null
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

// Setores na ordem do cadastro (inativos e desconhecidos vão para o fim); em
// empate, pelo nome da impressora.
const POSICAO_SETOR_DESCONHECIDO = 999;

function ordenarGrupos(grupos, setores) {
  const ordem = setores.filter((s) => s.ativo !== false).map((s) => String(s.id));
  const posicao = (grupo) => {
    const indice = ordem.indexOf(String(grupo.setorId));
    return indice === -1 ? POSICAO_SETOR_DESCONHECIDO : indice;
  };
  return grupos.sort(
    (a, b) =>
      posicao(a) - posicao(b) ||
      String(a.impressoraNome || "").localeCompare(String(b.impressoraNome || ""), "pt-BR"),
  );
}

// Agrupa os itens por setor + impressora (itens sem setor ficam à parte), para
// assim cada driver recebe apenas os itens do seu setor.
export function agruparItensPorSetorCadastro(itens = [], ctx = {}) {
  const gruposPorChave = new Map();
  const itensSemSetor = [];

  for (const [_idx, item] of Array.from(itens).entries()) {
    // Prato pesado na balança (comida por quilo) já saiu do buffet e não vai
    // para a produção.
    if (item?.unidade === "kg") continue;

    const destino = resolverImpressoraDoItem(item, ctx);
    if (!destino.setorId || !destino.setor) {
      itensSemSetor.push({ ...item, _idx });
      continue;
    }

    const chave = chaveDoGrupo(destino);
    const grupo = gruposPorChave.get(chave) ?? novoGrupo(destino);
    gruposPorChave.set(chave, grupo);
    grupo.itens.push({ ...item, _idx, _origemVinculo: destino.origem, _origemImpressora: destino.origemImpressora });
  }

  return { grupos: ordenarGrupos(Array.from(gruposPorChave.values()), ctx.setores || []), semSetor: itensSemSetor };
}

/* ------------------------------------------------------------------ */
/* Fila de impressão do pedido                                         */
/* ------------------------------------------------------------------ */

// Pedido do WhatsApp (migration 247) ou do iFood sai marcado no cupom da cozinha.
const ORIGENS_MARCADAS = new Map([
  ["whatsapp", "WhatsApp"],
  ["ifood", "iFood"],
]);

// Ex.: "WhatsApp · Delivery · Pedido Nº 12".
function descreverAtendimento(pedido, localDoPedido) {
  const canal = /externo|entreg|retir/i.test(localDoPedido) ? "Delivery" : "Salão";
  return [ORIGENS_MARCADAS.get(pedido?.origem), canal, rotuloNumeroPedido(pedido)]
    .filter(Boolean)
    .join(" · ");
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

// Monta o payload das filas de impressão de um pedido (uma fila por comanda).
export function montarFilasImpressaoPedido(pedido, ctx = {}, origem = "sistema") {
  const { grupos, semSetor } = agruparItensPorSetorCadastro(Array.isArray(pedido?.items) ? pedido.items : [], ctx);
  const localDoPedido = pedido?.table || "";

  // O que é igual em todas as comandas do pedido.
  const atendimento = descreverAtendimento(pedido, localDoPedido);
  const identificacao = {
    mesa: localDoPedido,
    comanda: pedido?.command || "",
    atendimento,
    garcom: [pedido?.garcom, ctx.garcom].find(Boolean) || "",
  };
  const estadoInicial = { status: "pendente", origem, tentativas: 0 };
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
    precisaIntervencao: !(grupo.impressoraNome || "").trim(),
  }));

  return { filas: filas.map((fila) => ({ ...fila, ...estadoInicial })), semSetor, grupos };
}

/* ------------------------------------------------------------------ */
/* Rótulos                                                             */
/* ------------------------------------------------------------------ */

const CHIP_NEUTRO = "bg-[#EDF0F4] text-[#52606D]";
const STATUS_IMPRESSAO = new Map([
  ["pendente", { label: "Pendente", chip: "bg-[#FBEFC4] text-[#012E46]" }],
  ["impresso", { label: "Impresso", chip: "bg-[#DFF3E6] text-[var(--pp-success-text)]" }],
  ["erro", { label: "Erro", chip: "bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]" }],
  ["cancelado", { label: "Cancelado", chip: CHIP_NEUTRO }],
  ["reimpresso", { label: "Reimpresso", chip: "bg-[#E0F0F4] text-[#012E46]" }],
]);

export const rotuloStatusImpressao = (status) => ({ ...(STATUS_IMPRESSAO.get(status) ?? { label: status || "—", chip: CHIP_NEUTRO }) });

export const TIPOS_IMPRESSORA = [
  ["local", "Local (driver instalado)"],
  ["rede", "Rede (IP / porta)"],
  ["compartilhada", "Compartilhamento Windows"],
].map(([id, label]) => ({ id, label }));

export const rotuloTipoImpressora = (tipo) => TIPOS_IMPRESSORA.find((t) => t.id === tipo)?.label || tipo || "Local";

/* ------------------------------------------------------------------ */
/* Cupom de teste da impressora                                        */
/* ------------------------------------------------------------------ */

const ENTIDADES_HTML = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapar = (valor) => String(valor ?? "").replace(/[&<>"]/g, (c) => ENTIDADES_HTML[c]);
const divisoria = (margem) => `<div style="border-top:1px dashed #000;margin:${margem}px 0"></div>`;
const bloco = (estilo, conteudo) => `<div style="${estilo}">${conteudo}</div>`;

/** HTML básico da página de teste da impressora térmica. */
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
    bloco(
      "font-size:10px;text-align:center;margin-top:6px",
      "Se este cupom saiu na impressora correta,<br/>o apontamento está OK.",
    ),
  ]
    .map((trecho) => `  ${trecho}`)
    .join("\n");

  const abertura = `<div class="c" style="font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif;width:72mm;padding:4mm;color:#000">`;
  return ["", abertura, corpo, "</div>"].join("\n");
}
