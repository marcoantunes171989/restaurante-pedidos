// ════════════════════════════════════════════════════════════
//  Qual caixa este computador usa, quando a loja tem vários abertos (migration 394).
//  Regras puras + a lembrança no aparelho. Quem decide de verdade é o banco: aqui só se escolhe o caixa a informar.
// ════════════════════════════════════════════════════════════
import { createContext } from "react";

/** Caixa deste computador para telas distantes do App (estorno e iFood): { caixaId, abertos: [{ id, nome }] }. */
export const ContextoCaixaDoComputador = createContext({ caixaId: null, abertos: [] });

/** Caixas abertos da loja, sem repetir, do mais antigo para o mais novo. */
export function caixasAbertosDaLoja(caixas = [], lojaId = null) {
  const porId = new Map();
  for (const c of caixas || []) {
    if (c?.status === "aberto" && (lojaId == null || c.lojaId === lojaId)) porId.set(c.id, c);
  }
  return [...porId.values()].sort((a, b) => Number(a.id) - Number(b.id));
}

/**
 * Caixa em uso neste computador.
 *  - um só aberto: é ele, como sempre foi;
 *  - vários: o que o computador já usa ou lembra; sem nenhum, precisa escolher;
 *  - o que estava em uso foi fechado e ainda há outro aberto: não troca sozinho, precisa escolher.
 */
export function caixaDoComputador({ abertos = [], emUsoId = null, lembradoId = null }) {
  if (!abertos.length) return { caixa: null, precisaEscolher: false, fechouOdaqui: false };
  if (emUsoId != null) {
    const emUso = abertos.find((c) => c.id === emUsoId) || null;
    return { caixa: emUso, precisaEscolher: !emUso, fechouOdaqui: !emUso };
  }
  const caixa = abertos.length === 1 ? abertos[0] : abertos.find((c) => String(c.id) === String(lembradoId)) || null;
  return { caixa, precisaEscolher: !caixa, fechouOdaqui: false };
}

const pdvDoCaixa = (caixa, pdvs) => (caixa?.pdvId == null ? null : (pdvs || []).find((p) => p.id === caixa.pdvId) || null);

/** "PDV 2": cabe em botão. Sem PDV, "Caixa 42". */
export function nomeCurtoDoCaixa(caixa, pdvs = []) {
  if (!caixa) return "";
  const pdv = pdvDoCaixa(caixa, pdvs);
  if (pdv) return `PDV ${pdv.numero || pdv.codigo || pdv.nome}`;
  return `Caixa ${String(caixa.id).slice(-2).padStart(2, "0")}`;
}

/** Número interno ("01") vira "Caixa 01"; nome de PDV ("PDV 2") fica como está. */
export const rotuloDoCaixa = (numeroOuNome) => (!numeroOuNome || /^PDV |^Caixa /.test(numeroOuNome) ? numeroOuNome || "" : `Caixa ${numeroOuNome}`);

/** "PDV 2 · Salão". */
export function nomeDoCaixa(caixa, pdvs = []) {
  const curto = nomeCurtoDoCaixa(caixa, pdvs);
  const nome = pdvDoCaixa(caixa, pdvs)?.nome;
  return nome && nome.trim().toLowerCase() !== curto.toLowerCase() ? `${curto} · ${nome}` : curto;
}

/** Quem abriu e a que horas, para reconhecer o caixa na lista. */
export function detalheDoCaixa(caixa, operadores = []) {
  const operador = operadores.find((o) => o.id === caixa?.operadorAberturaId)?.nome;
  const aberto = caixa?.abertoEmISO ? new Date(caixa.abertoEmISO) : null;
  const hoje = aberto && aberto.toDateString() === new Date().toDateString();
  const quando = aberto && `aberto ${hoje ? "" : `em ${aberto.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} `}às ${aberto.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
  return [operador, quando].filter(Boolean).join(" · ");
}

const chave = (lojaId) => `pedidoPrime:caixaDoComputador:${lojaId}`;
export function lerCaixaLembrado(lojaId) {
  try { return lojaId == null ? null : localStorage.getItem(chave(lojaId)); } catch { return null; }
}
export function lembrarCaixa(lojaId, caixaId) {
  try { if (lojaId != null) localStorage.setItem(chave(lojaId), String(caixaId)); } catch { /* sem armazenamento: pergunta de novo */ }
}

/**
 * O banco já sabe trabalhar com vários caixas (migration 394)? Consulta uma venda que não existe:
 * com a 394 a função responde "venda não encontrada"; sem ela, "função ausente". Nada é gravado.
 */
export async function bancoAceitaVariosCaixas(supabase) {
  const { error } = await supabase.rpc("app_venda_estorno_previa", { p_venda_id: 0, p_caixa_id: 0 });
  return !error || String(error.message || "").includes("venda_nao_encontrada");
}
