/** Auditoria de recebimentos (migrations 404 e 409): a validação do financeiro, depois da tesouraria. Quem decide é o banco. */
import { formatCurrency } from "./formatCurrency.js";
import { funcaoAusente } from "./parametrosCaixa";
import { intervaloIso } from "./relatorios/historicos.js";

export const POR_PAGINA = 20;
export const TEXTO_MINIMO = 5;
/** Mesma conta do banco: letras e números, sem espaço nem pontuação. */
export const textoValido = (texto) => String(texto || "").replace(/[^\p{L}\p{N}]/gu, "").length >= TEXTO_MINIMO;

const RECUSAS = [
  ["auditoria_aguarda_tesouraria", "A tesouraria ainda não conferiu o caixa deste recebimento."],
  ["auditoria_mudou", "Este recebimento mudou depois que a tela foi aberta. A lista já foi atualizada: confira de novo."],
  ["auditoria_ja_validado", "Este recebimento já foi validado. Atualize a lista para ver."],
  ["auditoria_nao_validado", "Este recebimento não está validado. Atualize a lista para ver."],
  ["auditoria_propria", "Você recebeu ou conferiu a tesouraria deste recebimento. Outra pessoa precisa validar."],
  ["auditoria_observacao_obrigatoria", `Escreva a observação (pelo menos ${TEXTO_MINIMO} letras).`],
  ["auditoria_motivo_obrigatorio", `Escreva o motivo (pelo menos ${TEXTO_MINIMO} letras).`],
  ["auditoria_so_gestao", "Só a gestão da empresa pode fazer isso."],
  ["auditoria_recebimento_nao_encontrado", "Recebimento não encontrado. Atualize a lista."],
  ["auditoria_escolha_invalida", "Escolha pelo menos um recebimento."],
  ["forbidden", "Seu usuário não tem acesso à auditoria de recebimentos."],
  ["permission denied", "Seu usuário não tem acesso à auditoria de recebimentos."],
];
export function mensagemDaAuditoria(erro) {
  const texto = String(erro?.message || "");
  return RECUSAS.find(([codigo]) => texto.includes(codigo))?.[1] || "Não foi possível concluir. Confira a internet e tente de novo.";
}

async function chamar(supabase, nome, argumentos) {
  const { data, error } = await supabase.rpc(nome, argumentos);
  if (error) throw error;
  return data;
}

/** `caixa`: "" = todos; "0" = recebidos sem caixa. `ausente`: o banco ainda não tem a 404. */
export async function buscarRecebimentos(supabase, { lojaId, periodo, ini, fim, busca = "", caixa = "", filtro = "", pagina = 1, porPagina = POR_PAGINA }) {
  const { de, ate } = intervaloIso(periodo, ini, fim);
  try {
    return await chamar(supabase, "app_auditoria_recebimentos", {
      p_loja_id: lojaId, p_de: de, p_ate: ate, p_busca: busca.trim() || null, p_caixa: caixa === "" ? null : Number(caixa), p_filtro: filtro || null, p_pagina: pagina, p_por_pagina: porPagina,
    });
  } catch (e) {
    if (funcaoAusente(e)) return { ausente: true };
    throw e;
  }
}
export const buscarRecebimento = (supabase, lojaId, referencia) => chamar(supabase, "app_auditoria_recebimento", { p_loja_id: lojaId, p_referencia: referencia });
/** `itens`: { referencia, visto }. O `visto` é o que estava na tela: se mudou, o banco recusa. Banco sem a 409 não tem `visto`. */
export function validarRecebimentos(supabase, lojaId, itens, observacao = "") {
  const p_observacao = observacao.trim() || null;
  if (itens.some((i) => !i.visto)) return chamar(supabase, "app_auditoria_validar", { p_loja_id: lojaId, p_referencias: itens.map((i) => i.referencia), p_observacao });
  return chamar(supabase, "app_auditoria_conferir", { p_loja_id: lojaId, p_itens: itens.map(({ referencia, visto }) => ({ referencia, visto })), p_observacao });
}
export const itensDoCaixa = (c, referencias) => referencias.map((referencia) => ({ referencia, visto: c.vistos?.[referencia] }));
export const desfazerValidacao = (supabase, lojaId, referencia, motivo) => chamar(supabase, "app_auditoria_reabrir", { p_loja_id: lojaId, p_referencia: referencia, p_motivo: motivo });

/** Sem `permitir`, só consulta. Banco sem a 404: null. */
export async function mesmaPessoa(supabase, lojaId, permitir = null) {
  try {
    return await chamar(supabase, "app_auditoria_mesma_pessoa", { p_loja_id: lojaId, p_permitir: permitir });
  } catch (e) {
    if (funcaoAusente(e)) return null;
    throw e;
  }
}

export const FILTROS = [
  ["", "Todos", "todos"], ["validar", "A validar"], ["aguarda", "Aguardam tesouraria"], ["validado", "Validados"],
  ["sem_caixa", "Sem caixa"], ["estornado", "Estornados"], ["autorizado", "Com autorização"], ["parcial", "Parciais"], ["diferenca", "Tesouraria não bateu"], ["um_a_um", "Conferir um a um"],
].map(([id, rotulo, conta = id]) => ({ id, rotulo, conta }));
/** As quatro situações sempre aparecem; os outros filtros, só quando têm o que mostrar. "Um a um" só aparece pelo botão do caixa. */
export const filtrosNaTela = (contas, escolhido) => FILTROS.filter((f, i) => i < 4 || f.id === escolhido || (f.id !== "um_a_um" && contas[f.conta] > 0));

/** "27/12 16:10": cabe no seletor de caixa do celular. */
export const diaEHora = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
const soma = (lista) => lista.reduce((s, a) => s + (Number(a.valor) || 0), 0);

export const minuscula = (t) => t.charAt(0).toLowerCase() + t.slice(1);
/** `t`: { diferenca, justificativa, formas } da tesouraria que não bateu (409). Falta em uma forma e sobra igual em outra dão zero. */
export function textoDaDiferenca(t) {
  const d = Number(t?.diferenca) || 0;
  if (!d) return "Total certo, mas com valores trocados entre as formas";
  return `${d < 0 ? "Faltaram" : "Sobraram"} ${formatCurrency(Math.abs(d))}`;
}
const diferencaPorForma = (t) => (t.formas || []).map((f) => `${f.forma}: ${Number(f.diferenca) < 0 ? "faltaram" : "sobraram"} ${formatCurrency(Math.abs(Number(f.diferenca)))}`);

/** "Faltaram R$ 86,80. Justificativa: Sangria não lançada." */
export const fraseDaDiferenca = (t) => `${textoDaDiferenca(t)}.${t?.justificativa ? ` Justificativa: ${t.justificativa.replace(/[.\s]+$/, "")}.` : ""}`;

/** O que merece atenção, em frases: { chave, texto, detalhe, tom }. */
export function alertasDoRecebimento(r) {
  const autorizacoes = r.autorizacoes || [];
  const ajuste = (tipo, nome) => {
    const lista = autorizacoes.filter((a) => a.tipo === tipo);
    return { texto: `${nome} de ${formatCurrency(soma(lista))}`, detalhe: `Autorizado por ${[...new Set(lista.map((a) => a.por).filter(Boolean))].join(", ") || "supervisor"}` };
  };
  const textos = {
    sem_caixa: () => ({ texto: "Recebido sem caixa", detalhe: "Não passa pela tesouraria", tom: "atencao" }),
    estornado: () => {
      const quando = r.estornadoEm || r.estorno?.quando, por = r.estornadoPor || r.estorno?.por;
      return { texto: "Estornado", detalhe: [quando && diaEHora(quando), por].filter(Boolean).join(" · "), tom: "perigo" };
    },
    desconto_autorizado: () => ajuste("desconto", "Desconto"),
    acrescimo_autorizado: () => ajuste("acrescimo", "Acréscimo"),
    forma_corrigida: () => ({ texto: "Forma corrigida", detalhe: "Trocada pela tesouraria" }),
    conta_aberta: () => ({ texto: "Conta ainda aberta", detalhe: "Falta fechar a conta" }),
    tesouraria_diferenca: () => ({ texto: "Tesouraria não bateu", detalhe: `No caixa: ${minuscula(textoDaDiferenca(r.tesourariaResultado))}`, tom: "atencao" }),
  };
  return (r.alertas || []).filter((a) => textos[a]).map((a) => ({ chave: a, tom: "neutro", detalhe: "", ...textos[a]() }));
}

/** Os alertas em uma frase: "desconto de R$ 30,00, conta ainda aberta". */
export const resumoDosAlertas = (r) => alertasDoRecebimento(r).map((a) => minuscula(a.texto)).join(", ");

export function textoDoTipo(r) {
  if (r.tipo === "parcial") return r.fechadoEm ? `Parcial do ${r.fechadoEm}` : "Pagamento parcial";
  return r.parciais?.length ? `Junta ${r.parciais.join(", ")}` : "Venda";
}
export const textoDasFormas = (formas = []) => [...new Set(formas.map((f) => f.forma))].join(" + ") || "—";

/** Situação da numeração no período. `null` quando não há o que conferir. */
export function textoDaSequencia(s) {
  if (!s) return null;
  const ref = (n) => `REC-${String(n).padStart(6, "0")}`;
  if (!s.faltam) return { completa: true, texto: s.de === s.ate ? `Sequência completa: ${ref(s.de)}` : `Sequência completa: ${ref(s.de)} a ${ref(s.ate)}` };
  const mostrados = s.faltando.slice(0, 5).map(ref).join(", ");
  return { completa: false, texto: `${s.faltam === 1 ? "Falta 1 número" : `Faltam ${s.faltam} números`} na sequência: ${mostrados}${s.faltam > 5 ? "…" : ""}` };
}

/** O que aconteceu com o recebimento, em ordem. */
export function trilhaDoRecebimento(d) {
  const t = [];
  const poe = (quando, titulo, linhas = [], tom = "feito") => { if (quando) t.push({ quando, titulo, linhas: linhas.filter(Boolean), tom }); };
  (d.autorizacoes || []).forEach((a) => poe(a.quando, `${a.tipo === "desconto" ? "Desconto" : "Acréscimo"} de ${formatCurrency(a.valor)} autorizado por ${a.por || "supervisor"}`, [a.pediu && `Pedido por ${a.pediu}.`, a.motivo && `Motivo: ${a.motivo}`]));
  poe(d.quando, `${formatCurrency(d.valor)} recebidos em ${textoDasFormas(d.formas)}`, [[d.operador && `Por ${d.operador}`, d.caixa || "sem caixa"].filter(Boolean).join(", ")]);
  if (d.estorno) poe(d.estorno.quando, `Estornado${d.estorno.por ? ` por ${d.estorno.por}` : ""}`, [d.estorno.motivo && `Motivo: ${d.estorno.motivo}`], "perigo");
  (d.correcoes || []).forEach((c) => poe(c.quando, `Forma corrigida: de ${c.de} para ${c.para}`, [c.por && `Por ${c.por}.`, c.motivo && `Motivo: ${c.motivo}`]));
  const c = d.tesouraria;
  if (c && !c.aberto) {
    const dif = Number(c.diferenca) || 0;
    poe(c.fechadoEm, `Caixa fechado pelo operador ${dif ? `com diferença de ${formatCurrency(dif)}` : "sem diferença"}`, [d.caixa]);
    const t = d.tesourariaResultado;
    if (c.conferido) poe(c.conferidoEm, `Tesouraria conferida${t ? " com diferença" : ""}${c.conferidoPor ? ` por ${c.conferidoPor}` : ""}`,
      t ? [`No total do caixa: ${minuscula(textoDaDiferenca(t))}.`, ...diferencaPorForma(t), t.justificativa && `Justificativa: ${t.justificativa}`] : [], t ? "perigo" : "feito");
  }
  (d.historico || []).forEach((h) => poe(h.quando, `${h.acao === "validado" ? "Validado" : "Validação desfeita"} por ${h.por || "—"}`, [h.observacao], h.acao === "validado" ? "ok" : "perigo"));
  t.sort((a, b) => new Date(a.quando) - new Date(b.quando));
  const falta = { aguarda: c?.aberto ? "Falta fechar o caixa" : "Falta a conferência da tesouraria", validar: d.mudou ? "Mudou depois de validado: precisa validar de novo" : "Falta a validação do financeiro" }[d.situacao];
  if (falta) t.push({ quando: null, titulo: falta, linhas: [], tom: "falta" });
  return t;
}

const SITUACOES = { validar: "A validar", aguarda: "Aguarda tesouraria", validado: "Validado" };
export const CABECALHO_CSV = ["Referência", "Data", "Conta", "Tipo", "Cliente", "Caixa", "Operador", "Forma", "Valor", "O que conferir", "Situação", "Validado por", "Validado em"];
export const linhaCsv = (r) => [r.referencia, new Date(r.quando).toLocaleString("pt-BR"), r.mesa || "", textoDoTipo(r), r.cliente || "", r.caixa || "Sem caixa", r.operador || "", textoDasFormas(r.formas), Number(r.valor) || 0,
  alertasDoRecebimento(r).map((a) => [a.texto, a.detalhe].filter(Boolean).join(": ")).join(" | "), SITUACOES[r.situacao] || r.situacao, r.validadoPor || "", r.validadoEm ? new Date(r.validadoEm).toLocaleString("pt-BR") : ""];
