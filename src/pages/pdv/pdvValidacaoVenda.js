// Validação da venda aberta no caixa PDV: a mesa informada precisa estar cadastrada
// e ativa. (A comanda usa o cadastro em lib/comandaCadastro.js — situacaoComanda.)

/** Mesa cadastrada e ativa pelo número; devolve { ok, mesa, motivo }. */
export function validarMesaCadastrada(mesas, numero) {
  const n = Number(numero);
  if (!Number.isFinite(n) || n <= 0) return { ok: false, motivo: "Informe o número da mesa." };
  const lista = (mesas || []).filter((m) => m && m.active !== false);
  if (!lista.length) return { ok: false, motivo: "Nenhuma mesa cadastrada. Cadastre as mesas no painel Administrativo." };
  const mesa = lista.find((m) => Number(m.numero) === n);
  if (!mesa) return { ok: false, motivo: `Mesa ${String(n).padStart(2, "0")} não está cadastrada.` };
  return { ok: true, mesa };
}
