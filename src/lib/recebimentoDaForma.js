// Taxa e prazo de cada forma de pagamento (migration 398): leitura, gravação e a conferência do que foi digitado.
import { funcaoAusente } from "./parametrosCaixa";

export const PRAZO_MAXIMO = 365;
/** Dinheiro entra na hora e convênio tem tela própria. */
export const formaTemRecebimento = (f) => !["dinheiro", "convenio"].includes(f?.tipo);
const chave = (nome) => String(nome || "").trim().toLowerCase();

/** "3,19" ou "3.19" → 3.19; vazio → 0; outro texto → null. */
export function taxaDigitada(texto) {
  const t = String(texto ?? "").trim().replace(/\s*%$/, "").replace(",", ".");
  if (t === "") return 0;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return null;
  return Number(t);
}

/** Dias inteiros de 0 a 365; vazio → 0; outro texto → null. */
export function prazoDigitado(texto) {
  const t = String(texto ?? "").trim();
  if (t === "") return 0;
  return /^\d{1,3}$/.test(t) && Number(t) <= PRAZO_MAXIMO ? Number(t) : null;
}

const taxaBR = (taxa) => Number(taxa).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** "Taxa de 3,19% · cai em 30 dias". Vazio quando não há taxa nem prazo. */
export function resumoDoRecebimento(r) {
  if (!r || (!(r.taxa > 0) && !(r.prazo > 0))) return "";
  const prazo = r.prazo > 0 ? `cai em ${r.prazo} ${r.prazo === 1 ? "dia" : "dias"}` : "cai no dia";
  return `${r.taxa > 0 ? `Taxa de ${taxaBR(r.taxa)}%` : "Sem taxa"} · ${prazo}`;
}

/** Map(nome da forma → { taxa, prazo, desde }); null = banco sem a migration 398. */
export async function buscarRecebimentos(supabase, lojaId) {
  if (!supabase?.rpc || lojaId == null) return null;
  const { data, error } = await supabase.rpc("app_formas_recebimento", { p_loja_id: lojaId });
  if (error) { if (funcaoAusente(error)) return null; throw error; }
  return new Map((data || []).map((r) => [chave(r.forma), { taxa: Number(r.taxa) || 0, prazo: Number(r.prazo) || 0, desde: r.desde }]));
}
export const recebimentoDaForma = (mapa, nome) => mapa?.get(chave(nome)) || null;

const RECUSAS = [
  ["recebimento_taxa_invalida", "A taxa vai de 0 a 99,99%."],
  ["recebimento_prazo_invalido", `O prazo vai de 0 a ${PRAZO_MAXIMO} dias.`],
  ["recebimento_data_invalida", "A data não pode ser depois de hoje nem de mais de 400 dias atrás."],
  ["recebimento_forma_sem_taxa", "Dinheiro e convênio não têm taxa nem prazo."],
  ["recebimento_forma_nao_encontrada", "Forma de pagamento não encontrada. Recarregue a página."],
  ["forbidden", "Seu usuário não tem permissão para mudar taxas."],
];

/** Devolve null quando gravou, ou o motivo da recusa. */
export async function salvarRecebimento(supabase, { lojaId, formaId, taxa, prazo, desde }) {
  const { error } = await supabase.rpc("app_forma_recebimento_salvar", { p_loja_id: lojaId, p_forma_id: formaId, p_taxa: taxa, p_prazo: prazo, p_desde: desde });
  if (!error) return null;
  if (funcaoAusente(error)) return "Falta uma atualização do banco (398) para guardar taxas.";
  return RECUSAS.find(([codigo]) => String(error.message || "").includes(codigo))?.[1] || "Não foi possível salvar. Tente de novo.";
}
