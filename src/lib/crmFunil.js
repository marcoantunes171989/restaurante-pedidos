// CRM — funil de vendas (migration 331): contas do quadro (funções puras) e chamadas ao banco.
// O navegador não toca nas tabelas; tudo passa pelas funções app_crm_*, que conferem a loja.
import { supabase } from "./supabase";
import { ORIGENS } from "./crmWhatsapp";

const DIA_MS = 86400000;

export const CORES_ETAPA = ["#012E46", "#3B5B7A", "#2F6F6A", "#5E8C31", "#F38525", "#7A3B69", "#C81E4A", "#667085"];

export const MODELOS_FUNIL = [
  { id: "branco", rotulo: "Em branco", nome: "", etapas: [["Novo contato", 10, 1]] },
  { id: "encomendas", rotulo: "Encomendas e eventos", nome: "Encomendas e eventos", etapas: [["Pedido de orçamento", 20, 1], ["Orçamento enviado", 50, 3], ["Negociação", 70, 3], ["Sinal pago", 95, 7]] },
  { id: "pedidoprime", rotulo: "Venda do Pedido Prime", nome: "Captação Pedido Prime", so: "captacao", etapas: [["Apresentação", 10, 1], ["Interessado", 30, 2], ["Demonstração", 50, 3], ["Proposta", 70, 3], ["Fechamento", 90, 5]] },
];

export function etapasDoModelo(id) {
  const m = MODELOS_FUNIL.find((x) => x.id === id) || MODELOS_FUNIL[0];
  return m.etapas.map(([nome, probabilidade, dias_alerta], i) => ({ nome, probabilidade, dias_alerta, cor: CORES_ETAPA[i % CORES_ETAPA.length] }));
}

export const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");

/** "1.234,56" (como se digita no Brasil) → 1234.56. Vazio ou inválido → 0. */
export function lerValor(texto) {
  const t = String(texto ?? "").replace(/[^\d,.-]/g, "");
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

export function diasNaEtapa(op, agora = new Date()) {
  const desde = op?.etapa_desde ? new Date(op.etapa_desde).getTime() : agora.getTime();
  return Math.max(0, Math.floor((agora.getTime() - desde) / DIA_MS));
}

/** Parada: aberta, etapa com alerta ligado e já passou do prazo. */
export function estaParada(op, etapa, agora = new Date()) {
  return op?.status === "aberta" && Number(etapa?.dias_alerta) > 0 && diasNaEtapa(op, agora) >= Number(etapa.dias_alerta);
}

export function filtrarOportunidades(ops, busca = "") {
  const q = busca.trim().toLowerCase();
  if (!q) return ops;
  const dig = soDigitos(q);
  return ops.filter((o) => [o.titulo, o.contato_nome, o.responsavel].some((v) => String(v || "").toLowerCase().includes(q))
    || (dig && String(o.telefone || "").includes(dig)));
}

/** Colunas do quadro: só as abertas, com total e valor ponderado pela chance de ganho. */
export function montarColunas(etapas, ops) {
  return (etapas || []).map((etapa) => {
    const cartoes = (ops || []).filter((o) => o.status === "aberta" && o.etapa_id === etapa.id);
    const total = cartoes.reduce((s, o) => s + (Number(o.valor) || 0), 0);
    return { etapa, cartoes, total, previsto: total * ((Number(etapa.probabilidade) || 0) / 100) };
  });
}

/** Números do topo: em aberto, previsão, ganhos e perdas do período carregado (90 dias). */
export function resumoQuadro(etapas, ops, agora = new Date()) {
  const colunas = montarColunas(etapas, ops);
  const porEtapa = new Map((etapas || []).map((e) => [e.id, e]));
  const de = (status) => (ops || []).filter((o) => o.status === status);
  const soma = (lista) => lista.reduce((s, o) => s + (Number(o.valor) || 0), 0);
  const ganhas = de("ganha"); const perdidas = de("perdida"); const abertas = de("aberta");
  const fechadas = ganhas.length + perdidas.length;
  return {
    abertas: abertas.length, valorAberto: soma(abertas),
    previsao: colunas.reduce((s, c) => s + c.previsto, 0),
    ganhas: ganhas.length, valorGanho: soma(ganhas), perdidas: perdidas.length,
    conversao: fechadas ? ganhas.length / fechadas : 0,
    paradas: abertas.filter((o) => estaParada(o, porEtapa.get(o.etapa_id), agora)).length,
  };
}

export const TIPOS_TAREFA = [
  { id: "lembrete", rotulo: "Lembrete" }, { id: "ligacao", rotulo: "Ligação" }, { id: "whatsapp", rotulo: "Mensagem WhatsApp" },
  { id: "reuniao", rotulo: "Reunião" }, { id: "interna", rotulo: "Tarefa interna" },
];

/** Data de hoje (AAAA-MM-DD) no fuso da operação, o mesmo usado pelo banco. */
export const hojeLocal = (agora = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);

export function situacaoTarefa(a, agora = new Date()) {
  if (a.feita_em) return "feita";
  const hoje = hojeLocal(agora);
  if (a.para < hoje) return "atrasada";
  return a.para === hoje ? "hoje" : "futura";
}

/** "2026-03-10" → "10/03/2026" sem passar por fuso. */
export const dataBr = (d) => String(d || "").slice(0, 10).split("-").reverse().join("/");

/** Pendentes de oportunidades em aberto, da mais antiga para a mais nova. */
export function tarefasPendentes(atividades, ops) {
  const abertas = new Set((ops || []).filter((o) => o.status === "aberta").map((o) => o.id));
  return (atividades || []).filter((a) => !a.feita_em && abertas.has(a.oportunidade_id))
    .sort((a, b) => a.para.localeCompare(b.para) || a.id - b.id);
}

export const ORIGENS_FUNIL = [...ORIGENS, { id: "formulario", rotulo: "Formulário de captação" }];
export const rotuloOrigem = (id) => ORIGENS_FUNIL.find((o) => o.id === id)?.rotulo || "Não informado";

export const PERIODOS = [
  { id: "mes", rotulo: "Este mês" }, { id: "anterior", rotulo: "Mês passado" }, { id: "90", rotulo: "90 dias" },
  { id: "ano", rotulo: "Este ano" }, { id: "livre", rotulo: "Escolher datas" },
];

/** { de, ate } em AAAA-MM-DD, pelo calendário de São Paulo. */
export function intervaloDoPeriodo(id, agora = new Date()) {
  const hoje = hojeLocal(agora);
  const [a, m] = hoje.split("-").map(Number);
  const iso = (d) => d.toISOString().slice(0, 10);
  if (id === "anterior") return { de: iso(new Date(Date.UTC(a, m - 2, 1))), ate: iso(new Date(Date.UTC(a, m - 1, 0))) };
  if (id === "90") return { de: iso(new Date(Date.parse(`${hoje}T00:00:00Z`) - 89 * DIA_MS)), ate: hoje };
  if (id === "ano") return { de: `${a}-01-01`, ate: hoje };
  return { de: `${hoje.slice(0, 7)}-01`, ate: hoje };
}

function traduzir(error, funcao = "") {
  const texto = `${error?.code || ""} ${error?.message || ""}`;
  const rotina = /_(rotina|pendencias|historico|nota_salvar|atividade_|automacao_)/.test(funcao);
  const gestao = /_(relatorio|meta_salvar|formulario_)/.test(funcao);
  if (/PGRST202|42883/.test(texto)) return new Error(`Falta a atualização ${gestao ? 333 : rotina ? 332 : 331} do banco neste ambiente.`);
  if (/42501|forbidden/.test(texto)) return new Error("Só o gestor da loja pode usar o funil.");
  return new Error(error?.message || "Não foi possível concluir.");
}

async function rpc(nome, args) {
  const { data, error } = await supabase.rpc(nome, args);
  if (error) throw traduzir(error, nome);
  return data;
}

export const crmFunilApi = {
  quadro: (lojaId, funilId = null) => rpc("app_crm_funil_quadro", { p_loja_id: lojaId, p_funil_id: funilId }),
  iniciar: (lojaId) => rpc("app_crm_funil_iniciar", { p_loja_id: lojaId }),
  salvarFunil: (lojaId, funil) => rpc("app_crm_funil_salvar", { p_loja_id: lojaId, p_funil: funil }),
  excluirFunil: (lojaId, funilId) => rpc("app_crm_funil_excluir", { p_loja_id: lojaId, p_funil_id: funilId }),
  salvar: (lojaId, dados) => rpc("app_crm_oportunidade_salvar", { p_loja_id: lojaId, p_dados: dados }),
  mover: (lojaId, id, etapaId) => rpc("app_crm_oportunidade_mover", { p_loja_id: lojaId, p_id: id, p_etapa_id: etapaId }),
  fechar: (lojaId, id, status, motivoId = null, detalhe = null) => rpc("app_crm_oportunidade_fechar", { p_loja_id: lojaId, p_id: id, p_status: status, p_motivo_id: motivoId, p_detalhe: detalhe }),
  excluir: (lojaId, id) => rpc("app_crm_oportunidade_excluir", { p_loja_id: lojaId, p_id: id }),
  salvarMotivo: (lojaId, { id = null, nome, ativo = true }) => rpc("app_crm_motivo_salvar", { p_loja_id: lojaId, p_id: id, p_nome: nome, p_ativo: ativo }),
  // ── Gestão (migration 333) ──
  relatorio: (lojaId, funilId, { de, ate }) => rpc("app_crm_relatorio", { p_loja_id: lojaId, p_funil_id: funilId, p_de: de, p_ate: ate }),
  salvarMeta: (lojaId, funilId, { mes, valor, quantidade }) => rpc("app_crm_meta_salvar", { p_loja_id: lojaId, p_funil_id: funilId, p_mes: mes, p_valor: valor, p_quantidade: quantidade }),
  formularioLer: (lojaId) => rpc("app_crm_formulario_ler", { p_loja_id: lojaId }),
  formularioSalvar: (lojaId, dados) => rpc("app_crm_formulario_salvar", { p_loja_id: lojaId, p_dados: dados }),
  // ── Rotina (migration 332) ──
  rotina: (lojaId, funilId) => rpc("app_crm_rotina", { p_loja_id: lojaId, p_funil_id: funilId }),
  pendencias: (lojaId) => rpc("app_crm_pendencias", { p_loja_id: lojaId }),
  historico: (lojaId, { oportunidadeId = null, telefone = null } = {}) => rpc("app_crm_historico", { p_loja_id: lojaId, p_oportunidade_id: oportunidadeId, p_telefone: telefone }),
  salvarNota: (lojaId, oportunidadeId, texto) => rpc("app_crm_nota_salvar", { p_loja_id: lojaId, p_oportunidade_id: oportunidadeId, p_texto: texto }),
  salvarAtividade: (lojaId, dados) => rpc("app_crm_atividade_salvar", { p_loja_id: lojaId, p_dados: dados }),
  concluirAtividade: (lojaId, id, feita = true) => rpc("app_crm_atividade_concluir", { p_loja_id: lojaId, p_id: id, p_feita: feita }),
  excluirAtividade: (lojaId, id) => rpc("app_crm_atividade_excluir", { p_loja_id: lojaId, p_id: id }),
  salvarAutomacao: (lojaId, etapaId, { tipo, titulo, dias }) => rpc("app_crm_automacao_salvar", { p_loja_id: lojaId, p_etapa_id: etapaId, p_tipo: tipo, p_titulo: titulo, p_dias: dias }),
};
