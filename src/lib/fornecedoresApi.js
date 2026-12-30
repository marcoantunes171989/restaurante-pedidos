/** Fornecedores e data da compra (migration 407). As recusas do banco viram texto em `motivoDaRecusa` (financeiro.js). */
import { funcaoAusente } from "./parametrosCaixa.js";
import { supabase } from "./supabase.js";

async function chamar(funcao, argumentos) {
  const { data, error } = await supabase.rpc(funcao, argumentos);
  if (error) throw error;
  return data;
}

/**
 * O que as telas do Financeiro usam: { situacao, lista, compras, exigir }. `compras`: data da compra por série.
 * `exigir`: a empresa exige fornecedor na despesa (migration 414). Sem a resposta do banco, a tela não exige, e ele recusa se for o caso.
 * situacao: "ok"; "ausente" (banco sem a 407, ou com a 390 ou a 399 reaplicada por cima): os campos somem; "falhou": a tela avisa.
 */
export async function carregarFornecedores(lojaId) {
  try {
    const [r, compras, exigir] = await Promise.all([chamar("app_fornecedores", { p_loja_id: lojaId }), chamar("app_lancamento_serie_compras", { p_loja_id: lojaId }),
      buscarRegraDoFornecedor(lojaId).catch(() => null)]);
    if (!Array.isArray(r?.fornecedores)) return { situacao: "falhou", lista: [], compras: {} };
    return { situacao: r.vinculo ? "ok" : "ausente", lista: r.fornecedores, compras: compras || {}, exigir: exigir === true };
  } catch (e) { return { situacao: funcaoAusente(e) ? "ausente" : "falhou", lista: [], compras: {} }; }
}

/** A despesa precisa de fornecedor? `null`: o banco ainda não tem a 414, ou a empresa não tem Contas a Pagar. */
export async function buscarRegraDoFornecedor(lojaId) {
  try { return await chamar("app_fornecedor_regra", { p_loja_id: lojaId }); }
  catch (e) { if (funcaoAusente(e)) return null; throw e; }
}
/** Devolve a regra como ficou. */
export const definirRegraDoFornecedor = (lojaId, exigir) => chamar("app_fornecedor_definir_regra", { p_loja_id: lojaId, p_exigir: exigir });

/** Só o cadastro, para a tela Fornecedores: { situacao, lista }. */
export async function buscarCadastro(lojaId) {
  try {
    const r = await chamar("app_fornecedores", { p_loja_id: lojaId });
    return Array.isArray(r?.fornecedores) ? { situacao: "ok", lista: r.fornecedores } : { situacao: "falhou", lista: [] };
  } catch (e) { return { situacao: funcaoAusente(e) ? "ausente" : "falhou", lista: [] }; }
}

/** Sem `id`, cadastra; se já existir, volta o cadastro com `jaExistia`. `atualizadoEm` segue como veio: é como o banco percebe que outra pessoa mudou. */
export const salvarFornecedor = (lojaId, id, dados, atualizadoEm = null) => chamar("app_fornecedor_salvar", { p_loja_id: lojaId, p_id: id, p_dados: dados, p_atualizado_em: atualizadoEm });
export const ativarFornecedor = (lojaId, id, ativo, atualizadoEm) => chamar("app_fornecedor_ativar", { p_loja_id: lojaId, p_id: id, p_ativo: ativo, p_atualizado_em: atualizadoEm });
export const corrigirDataDaCompra = (lojaId, serieId, data, motivo = null) => chamar("app_lancamento_serie_compra_corrigir", { p_loja_id: lojaId, p_serie_id: serieId, p_data: data, p_motivo: motivo });
