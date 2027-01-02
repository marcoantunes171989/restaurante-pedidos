// ════════════════════════════════════════════════════════════
//  Notas emitidas (Etapa E6): situação em português, ações possíveis e
//  chamadas (lista pela RPC 179/181; cancelar/corrigir/enviar/consultar
//  pela /api/fiscal-emitir). E7: contingência off-line da NFC-e (tpEmis 9)
//  e NF-e pela SVC (tpEmis 6/7, sem prazo: é on-line) ou EPEC (tpEmis 4, 168 h).
// ════════════════════════════════════════════════════════════
import {
  agruparTentativas,
} from "./historicoTentativas.js";
import { chamarApiFiscal } from "./fiscalApi.js";

const SITUACOES = {
  reservado: { rotulo: "Em preparo", tom: "neutro" },
  enviado: { rotulo: "Aguardando confirmação", tom: "alerta" },
  autorizado: { rotulo: "Autorizada", tom: "ok" },
  rejeitado: { rotulo: "Rejeitada", tom: "erro" },
  cancelado: { rotulo: "Cancelada", tom: "neutro" },
  contingencia: { rotulo: "Em contingência", tom: "alerta" },
  erro: { rotulo: "SEFAZ indisponível", tom: "erro" },
  descartado: { rotulo: "Número não usado", tom: "neutro" },
};
export function situacaoNota(status) {
  return SITUACOES[status] || { rotulo: String(status || "—"), tom: "neutro" };
}

/**
 * NF-e (modelo 55) x NFC-e (modelo 65) autorizadas x Venda Balcão (registrada
 * no caixa sem nota), por quantidade e valor, dentro do intervalo informado.
 * `registros` vem de listarVendasCaixa (lib/fiscal/vendaCaixa.js); `intervalo`
 * é [inicio, fim] (Date) ou null para não filtrar por período.
 */
export function resumoFiscalPeriodo(documentos = [], registros = [], intervalo = null) {
  const dentro = (iso) => !intervalo || (!!iso && new Date(iso) >= intervalo[0] && new Date(iso) <= intervalo[1]);
  const autorizadas = (documentos || []).filter((d) => d.status === "autorizado" && dentro(d.dhAutorizacao || d.criadoEm));
  const nfe = autorizadas.filter((d) => Number(d.modelo) === 55);
  const nfce = autorizadas.filter((d) => Number(d.modelo) === 65);
  const balcao = (registros || []).filter((r) => (r.tipo_escolhido || r.tipo) === "balcao" && dentro(r.criado_em || r.quando));
  const somaValor = (lista) => lista.reduce((s, x) => s + (Number(x.valorTotal ?? x.total) || 0), 0);
  return {
    nfe: { qtd: nfe.length, valor: somaValor(nfe) },
    nfce: { qtd: nfce.length, valor: somaValor(nfce) },
    balcao: { qtd: balcao.length, valor: somaValor(balcao) },
  };
}

const PENDENTE_OFF = new Set(["contingencia", "enviado", "erro"]);
// Consulta confirmou que a nota não chegou à SEFAZ (cStat 217) e a venda saiu em contingência.
export const naoUsada = (d) => !!d?.contingenciaNumero && d.status === "erro" && Number(d.cStat) === 217;
const ehContPendente = (d) => Number(d?.tpEmis || 1) !== 1 && PENDENTE_OFF.has(d?.status);
const ehSvc = (d) => [6, 7].includes(Number(d?.tpEmis));

/** Depois de tantos minutos, a nota reservada deixou de estar "em preparo": ela não foi enviada. */
export const MINUTOS_SEM_RESPOSTA = 10;
/** Nota normal que só reservou o número e nunca foi enviada à SEFAZ (ex.: sem certificado na hora da venda). */
export const reservadaSemEnvio = (d, agora = new Date()) => d?.status === "reservado" && Number(d.tpEmis || 1) === 1 && !d.contingenciaNumero
  && agora.getTime() - new Date(d.criadoEm).getTime() > MINUTOS_SEM_RESPOSTA * 60000;

/** Situação considerando a contingência (E7). */
export function situacaoDaNota(doc) {
  if (reservadaSemEnvio(doc)) return { rotulo: "Não enviada à SEFAZ", tom: "alerta" };
  // Número que nunca foi usado: inutilizado na SEFAZ (tem protocolo) ou só registrado como não usado (SP, BA e AC não têm mais o serviço).
  if (doc?.status === "descartado") return doc?.protocolo ? { rotulo: "Inutilizada na SEFAZ", tom: "neutro" } : { rotulo: "Número não usado", tom: "neutro" };
  if (ehContPendente(doc) && ehSvc(doc)) return { rotulo: "Contingência SVC: enviar", tom: "alerta" };
  // EPEC sem protocolo: a NF-e não pode ser impressa (NT 2014.001).
  if (ehContPendente(doc) && Number(doc.tpEmis) === 4 && !doc.contingencia?.epecProtocolo) return { rotulo: "EPEC não registrado", tom: "erro" };
  if (ehContPendente(doc)) {
    return doc.contingencia?.vencida ? { rotulo: "Contingência: prazo vencido", tom: "erro" } : { rotulo: "Em contingência", tom: "alerta" };
  }
  if (naoUsada(doc)) return { rotulo: "Número não usado", tom: "neutro" };
  if (doc?.contingenciaNumero && ["enviado", "erro"].includes(doc.status)) return { rotulo: "Sem resposta: consultar", tom: "alerta" };
  return situacaoNota(doc?.status);
}

// Rejeições em que o número ficou usado ou não pode ser refeito (MOC 7.0 Anexo I):
// uso denegado 110/301/302/303, NF-e denegada 205, duplicidade 204/539.
export const CSTAT_SEM_REFAZER = new Set([110, 204, 205, 301, 302, 303, 539]);

export function acoesDaNota(doc) {
  const autorizada = doc?.status === "autorizado";
  const off = Number(doc?.tpEmis || 1) !== 1;
  const normalSemContingencia = !off && !doc?.contingenciaNumero;
  return {
    // U1: reservada e nunca enviada (ex.: sem certificado na hora da venda).
    emitir: doc?.status === "reservado" && normalSemContingencia,
    // Inutilizar / descartar o número: só nota que nunca foi autorizada (o servidor consulta a SEFAZ antes de aceitar).
    descartar: ["reservado", "rejeitado", "erro", "enviado"].includes(doc?.status) && normalSemContingencia,
    // Conferir na base nacional da SEFAZ: nota emitida (autorizada ou cancelada).
    conferir: ["autorizado", "cancelado"].includes(doc?.status) && !!doc?.chave,
    // U2: rejeitada → corrigir o cadastro e emitir de novo com o mesmo número.
    refazer: doc?.status === "rejeitado" && normalSemContingencia && !CSTAT_SEM_REFAZER.has(Number(doc?.cStat)),
    cancelar: autorizada,
    cce: autorizada && Number(doc?.modelo) === 55,
    // Nota de contingência assinada e ainda não autorizada: enviar.
    enviar: ehContPendente(doc) && doc.contingencia?.assinada !== false,
    // Falha técnica ou sem resposta (nota normal, sem contingência): reenviar com a MESMA numeração. O servidor consulta a SEFAZ
    // antes de concluir, então nunca duplica uma nota que já foi autorizada.
    reenviar: ["erro", "enviado"].includes(doc?.status) && normalSemContingencia && !CSTAT_SEM_REFAZER.has(Number(doc?.cStat)),
    // Já foi enviada e não teve resposta certa: perguntar à SEFAZ.
    consultar: !!doc?.chave && !naoUsada(doc) && (doc.status === "enviado" || (doc.status === "erro" && !off)),
    // DANFE (E8): autorizada; NFC-e off-line (tpEmis 9) já assinada; NF-e com EPEC registrado.
    imprimir: autorizada
      || (Number(doc?.modelo) === 65 && Number(doc?.tpEmis) === 9 && ehContPendente(doc) && doc.contingencia?.assinada !== false)
      || (Number(doc?.modelo) === 55 && Number(doc?.tpEmis) === 4 && ehContPendente(doc) && !!doc.contingencia?.epecProtocolo),
  };
}

// Filtros da lista de Notas Emitidas (só afetam o que aparece; nada é gravado).
export const FILTROS_NOTAS = [
  { id: "todas", rotulo: "Todas" },
  { id: "nfce", rotulo: "NFC-e" },
  { id: "nfe", rotulo: "NF-e" },
  { id: "problema", rotulo: "Com problema" },
  { id: "contingencia", rotulo: "Contingência" },
];
export const AMBIENTES_NOTAS = [
  { id: "todos", rotulo: "Todos" },
  { id: "producao", rotulo: "Produção" },
  { id: "homologacao", rotulo: "Homologação" },
];
/** Notas do ambiente escolhido ("todos" não filtra). */
export function filtrarPorAmbiente(notas = [], ambiente = "todos") {
  return ambiente === "producao" || ambiente === "homologacao" ? notas.filter((n) => n.ambiente === ambiente) : notas;
}

export const POR_PAGINA_NOTAS = [10, 20, 30, 40, 50];
/** Recorta a lista numa página (pagina começa em 1; fora do intervalo vira a última/primeira). */
export function paginarNotas(lista = [], pagina = 1, porPagina = 10) {
  const por = POR_PAGINA_NOTAS.includes(Number(porPagina)) ? Number(porPagina) : 10;
  const total = lista.length;
  const paginas = Math.max(1, Math.ceil(total / por));
  const atual = Math.min(Math.max(1, Math.floor(Number(pagina)) || 1), paginas);
  const ini = (atual - 1) * por;
  return { itens: lista.slice(ini, ini + por), total, paginas, pagina: atual, porPagina: por, de: total ? ini + 1 : 0, ate: Math.min(ini + por, total) };
}

export function filtrarNotas(notas = [], filtro = "todas") {
  switch (filtro) {
    case "nfce": return notas.filter((n) => Number(n.modelo) === 65);
    case "nfe": return notas.filter((n) => Number(n.modelo) === 55);
    case "problema": return notas.filter((n) => situacaoDaNota(n).tom === "erro" || reservadaSemEnvio(n));
    case "contingencia": return notas.filter(ehContPendente);
    default: return notas;
  }
}

/** Notas em contingência que ainda precisam ser enviadas (as da SVC não têm prazo). */
export function resumoContingencia(notas = []) {
  const p = notas.filter(ehContPendente);
  const prazos = p.map((n) => n.contingencia?.prazo).filter(Boolean).sort();
  return { pendentes: p.length, vencidas: p.filter((n) => n.contingencia?.vencida).length, proximoPrazo: prazos[0] || null, ids: p.map((n) => n.id) };
}

const fmtBr = (iso) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(", ", " às ").replace(" ", " ");
export function textoPrazo(prazoIso, agora = new Date()) {
  if (!prazoIso) return "";
  return new Date(prazoIso).getTime() < agora.getTime() ? `prazo vencido em ${fmtBr(prazoIso)}` : `até ${fmtBr(prazoIso)}`;
}

const LIMITES = { cancelar: [15, 255, "A justificativa"], cce: [15, 1000, "A correção"] };
export function validarTextoEvento(acao, texto) {
  const [min, max, nome] = LIMITES[acao] || [15, 255, "O texto"];
  const n = String(texto || "").trim().replace(/\s+/g, " ").length;
  if (n < min || n > max) return `${nome} deve ter de ${min} a ${max} caracteres (agora: ${n}).`;
  return null;
}

/** Quantas notas a lista lê por vez, e o máximo que o banco devolve em uma chamada. */
export const NOTAS_POR_LEITURA = 50;
const MAXIMO_POR_CHAMADA = 200;

/** Lê as `quantas` notas mais recentes, em quantas chamadas forem precisas. `temMais`: pode haver notas mais antigas. */
export async function lerNotasRecentes(supabase, lojaId, quantas = NOTAS_POR_LEITURA) {
  const notas = [];
  let antes = null;
  let temMais = true;
  while (temMais && notas.length < quantas) {
    const limite = Math.min(MAXIMO_POR_CHAMADA, quantas - notas.length);
    const pagina = await listarDocumentosFiscais(supabase, lojaId, { limite, antes });
    notas.push(...pagina);
    temMais = pagina.length === limite;
    antes = pagina.at(-1)?.criadoEm;
  }
  return { notas, temMais };
}

/**
 * Lê as notas da mais nova para a mais antiga até passar de `desde` (null = todas).
 * `coberto` = false quando o teto foi atingido antes: somar essas notas daria um número errado.
 */
export async function lerNotasDesde(supabase, lojaId, desde = null, maximo = 10000) {
  const notas = [];
  let antes = null;
  while (notas.length < maximo) {
    const pagina = await listarDocumentosFiscais(supabase, lojaId, { limite: MAXIMO_POR_CHAMADA, antes });
    notas.push(...pagina);
    if (pagina.length < MAXIMO_POR_CHAMADA) return { notas, coberto: true };
    antes = pagina.at(-1).criadoEm;
    if (desde && new Date(antes) < desde) return { notas, coberto: true };
  }
  return { notas, coberto: false };
}

/**
 * Leitura para abrir só as notas de um aviso: vai até a mais antiga delas (`desde`), mesmo que esteja muito atrás das
 * mais recentes. `temMais`: pode haver notas ainda mais antigas.
 */
export async function lerNotasDoAviso(supabase, lojaId, desde) {
  const { notas } = await lerNotasDesde(supabase, lojaId, desde);
  return { notas, temMais: notas.length > 0 && notas.length % MAXIMO_POR_CHAMADA === 0 };
}

/** Junta a leitura das mais recentes com as anteriores já carregadas, sem repetir nem perder nenhuma. */
export function juntarNotas(recentes, carregadas) {
  if (recentes.length < NOTAS_POR_LEITURA) return recentes; // veio a lista inteira
  const ids = new Set(recentes.map((n) => n.id));
  const corte = new Date(recentes.at(-1).criadoEm).getTime();
  return [...recentes, ...carregadas.filter((n) => !ids.has(n.id) && new Date(n.criadoEm).getTime() <= corte)];
}

export async function listarDocumentosFiscais(supabase, lojaId, { limite = 50, antes = null } = {}) {
  const { data, error } = await supabase.rpc("app_fiscal_listar_documentos", { p_loja_id: lojaId, p_limite: limite, p_antes: antes });
  if (error) {
    const ausente = /could not find the function|does not exist/i.test(String(error.message)) || ["42883", "PGRST202"].includes(String(error.code));
    throw Object.assign(new Error(ausente ? "A lista de notas ainda não está instalada no banco (migration 179)." : "Não foi possível carregar as notas."), { code: ausente ? "MIGRACAO_PENDENTE" : "RPC_ERROR" });
  }
  if (data?.ok === false) throw Object.assign(new Error("Sem permissão para ver as notas desta loja."), { code: data.code });
  return (data?.documentos || []).map(notaDoBanco);
}

function notaDoBanco(d) {
  return {
    id: d.id, modelo: d.modelo, serie: d.serie, numero: d.numero, ambiente: d.ambiente, status: d.status,
    chave: d.chave, protocolo: d.protocolo, cStat: d.cstat, xMotivo: d.xmotivo, valorTotal: Number(d.valor_total || 0),
    criadoEm: d.criado_em, dhAutorizacao: d.dh_autorizacao, cartasCorrecao: Number(d.cartas_correcao || 0), ultimoEvento: d.ultimo_evento || null,
    tpEmis: Number(d.tp_emis || 1),
    pedidosIds: Array.isArray(d.pedidos_ids) ? d.pedidos_ids.map(String) : [],
    contingencia: d.contingencia ? { prazo: d.contingencia.prazo, vencida: !!d.contingencia.vencida, tentativas: Number(d.contingencia.tentativas || 0),
      numeroOrigem: d.contingencia.numero_origem ?? null, assinada: d.contingencia.assinada !== false, epecProtocolo: d.contingencia.epec_protocolo ?? null } : null,
    contingenciaNumero: d.contingencia_numero ?? null,
  };
}

/** Migration 423: notas que pedem atenção, de qualquer data. Banco ainda sem a função: lista vazia (valem só as recentes). */
async function listarNotasPendentes(supabase, lojaId) {
  const { data, error } = await supabase.rpc("app_fiscal_notas_pendentes", { p_loja_id: lojaId });
  if (error) {
    if (/could not find the function|does not exist/i.test(String(error.message)) || ["42883", "PGRST202"].includes(String(error.code))) return [];
    throw Object.assign(new Error("Não foi possível carregar as notas pendentes."), { code: "RPC_ERROR" });
  }
  return data?.ok ? (data.documentos || []).map(notaDoBanco) : [];
}

/**
 * Notas para os avisos e os números do Painel Fiscal: as recentes (todas até `desde`) e, quando a loja tem mais notas do que
 * uma leitura traz, também as pendentes antigas. Loja pequena continua com uma única chamada.
 */
export async function lerNotasParaAvisos(supabase, lojaId, desde = new Date()) {
  const { notas } = await lerNotasDesde(supabase, lojaId, desde);
  if (notas.length < MAXIMO_POR_CHAMADA) return notas;
  const ids = new Set(notas.map((n) => n.id));
  return [...notas, ...(await listarNotasPendentes(supabase, lojaId)).filter((n) => !ids.has(n.id))];
}

/**
 * Migration 304: NFC-e normais autorizadas há pouco (janela de cancelamento) — para o CAIXA, que não
 * enxerga a lista completa de notas (app_fiscal_listar_documentos é do administrador).
 */
export async function listarNfceCancelaveisCaixa(supabase, lojaId) {
  const { data, error } = await supabase.rpc("app_caixa_listar_nfce_cancelaveis", { p_loja_id: lojaId });
  if (error) {
    const ausente = /could not find the function|does not exist/i.test(String(error.message)) || ["42883", "PGRST202"].includes(String(error.code));
    throw Object.assign(new Error(ausente ? "O cancelamento de NFC-e pelo caixa ainda não está instalado no banco (migration 304)." : "Não foi possível carregar as notas."), { code: ausente ? "MIGRACAO_PENDENTE" : "RPC_ERROR" });
  }
  if (data?.ok === false) throw Object.assign(new Error("Sem permissão para ver as notas desta loja."), { code: data.code });
  return (data?.documentos || []).map((d) => ({
    id: d.id, modelo: d.modelo, serie: d.serie, numero: d.numero, ambiente: d.ambiente, status: d.status,
    chave: d.chave, protocolo: d.protocolo, valorTotal: Number(d.valor_total || 0),
    criadoEm: d.criado_em, dhAutorizacao: d.dh_autorizacao, tpEmis: Number(d.tp_emis || 1),
    pedidosIds: Array.isArray(d.pedidos_ids) ? d.pedidos_ids.map(String) : [],
    contingenciaNumero: d.contingencia_numero ?? null,
  }));
}

/** U2: a venda guardada na nota (para refazer a parte fiscal). */
export async function buscarVendaDaNota(supabase, documentoId) {
  const { data, error } = await supabase.rpc("app_fiscal_documento_venda", { p_documento_id: documentoId });
  if (error || !data?.ok) throw Object.assign(new Error(error ? "Não foi possível ler a venda da nota (migration 188)." : "Nota não encontrada."), { code: data?.code || "RPC_ERROR" });
  return data;
}

const ERROS_REFAZER = {
  STATUS_NAO_PERMITE: "Só dá para refazer uma nota rejeitada.",
  EM_CONTINGENCIA: "Esta venda já saiu em contingência.",
  NUMERO_USADO: "A SEFAZ considera este número usado (uso denegado ou duplicidade): não dá para refazer.",
  VENDA_DIVERGENTE: "Os valores da venda mudaram: não dá para refazer esta nota.",
  VENDA_COM_PENDENCIA: "Ainda há produto com cadastro fiscal incompleto.",
  VENDA_INVALIDA: "A venda guardada na nota está incompleta.",
};
/** U2: grava a venda com a parte fiscal corrigida e volta a nota para reservada. */
export async function refazerNota(supabase, documentoId, venda) {
  const { data, error } = await supabase.rpc("app_fiscal_documento_refazer", { p_documento_id: documentoId, p_venda: venda });
  if (error) throw Object.assign(new Error("Não foi possível refazer a nota (migration 188)."), { code: "RPC_ERROR" });
  if (!data?.ok) throw Object.assign(new Error(ERROS_REFAZER[data?.code] || "Não foi possível refazer a nota."), { code: data?.code });
  return data;
}

/**
 * Inutilizar / descartar o número de uma nota que nunca foi autorizada. Vai ao servidor, que consulta a SEFAZ antes e:
 *  • onde o serviço existe, envia a inutilização e guarda o protocolo;
 *  • em SP, BA e AC (sem o serviço desde 11/11/2026), registra só como número não usado (sem protocolo).
 * @returns {Promise<{ ok:true, inutilizado:boolean, protocolo?:string, aviso?:string }>}
 */
export async function inutilizarNota(supabase, documentoId, motivo, opts = {}) {
  const r = await chamarApiFiscal(supabase, "/api/fiscal-emitir", { acao: "inutilizar", documentoId, motivo }, opts);
  if (!r?.ok) throw Object.assign(new Error([r?.erro || "Não foi possível inutilizar o número.", r?.xMotivo].filter(Boolean).join(" ")), { code: r?.code || "ERRO", resposta: r });
  return r;
}

/** Confere a nota na base nacional da SEFAZ (só lê; grava a conferência no histórico). */
export async function conferirNotaSefaz(supabase, documentoId, opts = {}) {
  const r = await chamarApiFiscal(supabase, "/api/fiscal-emitir", { acao: "conferir", documentoId }, opts);
  if (!r?.ok) throw Object.assign(new Error(r?.erro || "Não foi possível conferir na SEFAZ."), { code: r?.code || "ERRO", resposta: r });
  return r;
}

/** Cancelar / corrigir: vai ao servidor, que assina e envia à SEFAZ. */
export async function pedirEventoFiscal(supabase, corpo, opts = {}) {
  // Mesmo cliente HTTP autenticado da aba Emissão.
  return chamarApiFiscal(supabase, "/api/fiscal-emitir", corpo, opts);
}


// ── Detalhes e histórico (log) de cada nota ──────────────────────────────────────────────────────────────────────────

const TIPOS_EVENTO = {
  RESERVADO: "Número reservado", RESERVA: "Número reservado", SEFAZ_ENVIADO: "Enviada à SEFAZ", SEFAZ_AUTORIZADO: "Autorizada pela SEFAZ",
  SEFAZ_REJEITADO: "Rejeitada pela SEFAZ", SEFAZ_ERRO: "Erro no envio", DESCARTADO: "Descartada", CANCELADO: "Cancelada",
  MANUTENCAO_FISCAL: "Manutenção fiscal",
  DH_EMISSAO_RENOVADA: "Data de emissão renovada",
  INUTILIZADO: "Número inutilizado na SEFAZ", NUMERO_NAO_USADO: "Número não usado (controle do emitente)", CONFERIDA_SEFAZ: "Conferência na SEFAZ",
};
export function rotuloEvento(e) {
  if (e?.payload?.falhaInterna) return "Falha técnica no envio";
  const t = String(e?.tipo || "");
  return TIPOS_EVENTO[t] || t.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()) || "Evento";
}

const temValor = (valor) => valor != null && valor !== "";

/** Quando o evento ocorreu: o log guarda como criado_em (banco) ou criadoEm (já convertido). */
const quandoDoEvento = (evento) => evento?.criado_em || evento?.criadoEm || null;

/** Linha do histórico para eventos que não mostram mudança de situação (a mudança fica em branco). */
function linhaSemMudanca(evento, partes, falha = false) {
  return { id: evento?.id, quando: quandoDoEvento(evento), titulo: rotuloEvento(evento), mudanca: "", texto: partes.join(" · "), falha, bruto: evento };
}

/** Log da manutenção: quem, motivo e cada campo alterado (de → para). A data é a do próprio evento. */
function linhaDeManutencao(evento, payload) {
  const quem = payload.usuario?.nome || payload.usuario?.email || "usuário não identificado";
  const partes = [`por ${quem}`, `motivo: ${payload.motivo || "—"}`];
  const alteracoes = Array.isArray(payload.alteracoes) ? payload.alteracoes : [];
  if (alteracoes.length) partes.push(`alterações: ${alteracoes.map((a) => `${a.campo}: "${a.de}" → "${a.para}"`).join("; ")}`);
  return linhaSemMudanca(evento, partes);
}

/** Inutilização de numeração (com protocolo) ou número não usado (sem protocolo: a SEFAZ do estado não recebe mais inutilização). */
function linhaDeInutilizacao(evento, payload) {
  const partes = [`motivo: ${payload.motivo || "—"}`];
  if (payload.protocolo) partes.push(`protocolo de inutilização ${payload.protocolo}`);
  if (temValor(payload.cStat)) partes.push(`código ${payload.cStat}`);
  if (evento.tipo === "NUMERO_NAO_USADO") partes.push("sem protocolo: a SEFAZ do estado não recebe mais inutilização");
  return linhaSemMudanca(evento, partes);
}

/** Conferência da nota na SEFAZ: conforme ou divergente (com as divergências encontradas). */
function linhaDeConferencia(evento, payload) {
  const divergencias = Array.isArray(payload.divergencias) ? payload.divergencias : [];
  const partes = [payload.conforme ? "conforme: a SEFAZ confirma a nota" : `DIVERGENTE: ${divergencias.join(" ") || "ver detalhes"}`];
  if (temValor(payload.cStat)) partes.push(`código ${payload.cStat}`);
  if (payload.protocolo) partes.push(`protocolo ${payload.protocolo}`);
  return linhaSemMudanca(evento, partes, !payload.conforme);
}

/** Linha do histórico pronta para mostrar: quando, o quê, de/para qual situação e o que a SEFAZ/servidor disse. */
export function linhaDoHistorico(e) {
  const payload = e?.payload || {};
  if (e?.tipo === "MANUTENCAO_FISCAL") return linhaDeManutencao(e, payload);
  if (e?.tipo === "INUTILIZADO" || e?.tipo === "NUMERO_NAO_USADO") return linhaDeInutilizacao(e, payload);
  if (e?.tipo === "CONFERIDA_SEFAZ") return linhaDeConferencia(e, payload);

  const partes = [];
  if (temValor(payload.cStat)) partes.push(`código ${payload.cStat}`);
  if (payload.xMotivo) partes.push(String(payload.xMotivo));
  else if (payload.detalhe) partes.push(String(payload.detalhe));
  if (payload.protocolo) partes.push(`protocolo ${payload.protocolo}`);
  const mudouDeSituacao = e?.status_anterior && e?.status_novo && e.status_anterior !== e.status_novo;
  return {
    id: e?.id,
    quando: quandoDoEvento(e),
    titulo: rotuloEvento(e),
    mudanca: mudouDeSituacao ? `${situacaoNota(e.status_anterior).rotulo} → ${situacaoNota(e.status_novo).rotulo}` : "",
    texto: partes.join(" · "),
    falha: !!payload.falhaInterna || e?.status_novo === "erro" || e?.status_novo === "rejeitado",
    bruto: e,
  };
}

export async function buscarHistoricoDocumento(supabase, documentoId) {
  const { data, error } = await supabase.rpc("app_fiscal_documento_historico", { p_documento_id: documentoId });
  if (error) {
    const ausente = /could not find the function|does not exist/i.test(String(error.message)) || ["42883", "PGRST202"].includes(String(error.code));
    throw Object.assign(new Error(ausente ? "O histórico detalhado ainda não está instalado no banco (migration 191)." : "Não foi possível carregar o histórico."), { code: ausente ? "MIGRACAO_PENDENTE" : "RPC_ERROR" });
  }
  if (data?.ok === false) throw Object.assign(new Error("Sem permissão para ver o histórico desta nota."), { code: data.code });
  return (data?.eventos || []).map(linhaDoHistorico);
}

/**
 * Explica em português o problema da nota e o que fazer (para o painel de detalhes). null = nota sem problema.
 * @returns {{ titulo:string, causa:string, passos:string[], tom:'erro'|'alerta' }|null}
 */
export function explicarNota(doc) {
  if (!doc) return null;
  const acoes = acoesDaNota(doc);
  const motivo = String(doc.xMotivo || "").trim();
  const cStat = doc.cStat != null && doc.cStat !== "" ? Number(doc.cStat) : null;
  if (doc.status === "autorizado" || doc.status === "cancelado" || doc.status === "descartado") return null;
  if (/Falha técnica depois do envio/i.test(motivo)) {
    return { tom: "alerta", titulo: "Falha técnica depois do envio",
      causa: "A nota foi transmitida, mas o sistema falhou ao ler/gravar a resposta. A SEFAZ PODE ter autorizado a nota.",
      passos: ["Clique em Consultar na SEFAZ antes de reenviar. Se ela já autorizou, a nota será registrada; se não recebeu, aí use Reenviar à SEFAZ."] };
  }
  if (/Falha técnica ao enviar/i.test(motivo)) {
    return { tom: "erro", titulo: "Falha técnica no envio",
      causa: "O sistema não conseguiu montar ou validar o XML para enviar. A nota NÃO chegou à SEFAZ e a numeração foi mantida.",
      passos: ["Clique em Reenviar à SEFAZ. Se a falha continuar, copie o diagnóstico (abaixo) e envie ao suporte."] };
  }
  if (doc.status === "rejeitado") {
    const sem = CSTAT_SEM_REFAZER.has(cStat);
    return { tom: "erro", titulo: `Rejeitada pela SEFAZ${cStat != null ? ` (código ${cStat})` : ""}`,
      causa: motivo || "A SEFAZ recusou a nota.",
      passos: sem
        ? ["Esta rejeição não permite reenviar com o mesmo número. Fale com o contador e, se preciso, emita uma nova venda."]
        : ["Corrija o cadastro indicado no motivo (produto, empresa, pagamento) e use Corrigir e emitir de novo — o número é mantido."] };
  }
  if (doc.status === "reservado") {
    return { tom: "alerta", titulo: "Número reservado, nota ainda não enviada", causa: "A venda foi fechada, mas a nota não chegou a ser enviada (por exemplo, falta de certificado ou queda no momento da venda).",
      passos: ["Clique em Emitir agora, ou em Inutilizar número se esta venda não deve ter nota."] };
  }
  if (doc.status === "enviado" || doc.status === "erro") {
    if (doc.contingenciaNumero) return { tom: "alerta", titulo: "Venda saiu em contingência", causa: "A venda foi emitida em outra nota (contingência). Esta numeração só pode ser consultada.", passos: ["Use Consultar na SEFAZ."] };
    return { tom: doc.status === "erro" ? "erro" : "alerta",
      titulo: doc.status === "erro" ? "Sem confirmação da SEFAZ" : "Aguardando confirmação da SEFAZ",
      causa: motivo || "A nota foi enviada, mas a resposta da SEFAZ não foi gravada.",
      passos: [acoes.consultar ? "Clique em Consultar na SEFAZ para saber se ela recebeu a nota." : "", acoes.reenviar ? "Se a SEFAZ não recebeu (ou a consulta não responde), clique em Reenviar à SEFAZ: o sistema consulta antes e nunca duplica uma nota já autorizada." : ""].filter(Boolean) };
  }
  return null;
}

/** Por tentativa de envio: resultado, causa provável e o que fazer (para o suporte técnico ler de uma vez). */
function linhasDasTentativas(tentativas) {
  const linhas = ["Tentativas de envio:"];
  for (const t of tentativas) {
    const nome = t.consulta ? "Consulta" : `Tentativa ${t.numero}`;
    const motivo = t.resultado.xMotivo ? ` — ${t.resultado.xMotivo}` : "";
    linhas.push(`- ${nome} (${t.inicio || "—"}): ${t.resultado.titulo}${motivo}`);
    linhas.push(`    Causa: ${t.analise.causa} | O que fazer: ${t.analise.acao}`);
    for (const m of t.manutencoes) {
      const quem = m.payload?.usuario?.nome || m.payload?.usuario?.email || "?";
      linhas.push(`    Manutenção antes: por ${quem} em ${m.criado_em} — ${m.payload?.motivo || ""}`);
    }
  }
  return linhas;
}

/** Texto para copiar e colar no suporte: tudo o que a pessoa precisa mandar, sem segredos. */
export function textoDiagnostico(doc, historico = [], tentativas = []) {
  const eventosBrutos = historico.map((h) => h.bruto).filter(Boolean);
  const grupo = agruparTentativas(eventosBrutos);
  const l = [
    `${doc?.modelo === 65 ? "NFC-e" : "NF-e"} nº ${doc?.numero} · série ${doc?.serie} · ${doc?.ambiente === "homologacao" ? "homologação" : "produção"}`,
    `Situação: ${situacaoDaNota(doc).rotulo} (${doc?.status})${doc?.cStat != null ? ` · código ${doc.cStat}` : ""}`,
    doc?.xMotivo ? `Motivo: ${doc.xMotivo}` : "",
    doc?.chave ? `Chave: ${doc.chave}` : "",
    doc?.protocolo ? `Protocolo: ${doc.protocolo}` : "",
    `Valor: R$ ${Number(doc?.valorTotal || 0).toFixed(2).replace(".", ",")} · criada em ${doc?.criadoEm || "—"}`,
    `ID: ${doc?.id}`,
  ];
  if (historico.length) {
    l.push("Histórico:");
    for (const h of historico) l.push(`- ${h.quando || ""} ${h.titulo}${h.mudanca ? ` (${h.mudanca})` : ""}${h.texto ? `: ${h.texto}` : ""}`);
  }
  if (grupo.tentativas.length) l.push(...linhasDasTentativas(grupo.tentativas));
  if (tentativas.length) {
    l.push("Ações feitas nesta tela:");
    for (const x of tentativas) l.push(`- ${x.quando} ${x.acao} → ${x.ok ? "ok" : "falhou"}: ${x.texto}`);
  }
  return l.filter(Boolean).join("\n");
}
