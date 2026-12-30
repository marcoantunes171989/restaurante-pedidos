// ════════════════════════════════════════════════════════════════════════
//  Tipos de prato / recipiente com tara (nome + gramas).
//
//  Ficam dentro da configuração da balança (localStorage por computador e
//  loja). A tara que a pesagem desconta continua sendo `config.taraKg`:
//  escolher um tipo só copia o peso dele para lá. Assim o cálculo e a
//  configuração antiga (só `taraKg`) seguem valendo.
//
//  Módulo PURO: recebe a configuração e devolve o que mudar nela.
// ════════════════════════════════════════════════════════════════════════

export const TARA_MAXIMA_G = 5000;
export const MAXIMO_DE_RECIPIENTES = 20;

const gramasDe = (kg) => Math.round((Number(kg) || 0) * 1000);

/** Lista salva, sem entradas quebradas. */
export function listarRecipientes(config) {
  const lista = Array.isArray(config?.recipientes) ? config.recipientes : [];
  return lista.filter((r) => r && r.id && String(r.nome || "").trim() && gramasDe(r.taraKg) > 0);
}

/** Com 2 ou mais tipos, o operador escolhe o prato de cada cliente antes de a pesagem lançar. */
export const exigeEscolhaDoPrato = (config) => listarRecipientes(config).length >= 2;

/** Tipo em uso agora, ou null (sem tara ou tara avulsa). */
export function recipienteAtivo(config) {
  return listarRecipientes(config).find((r) => r.id === config?.recipienteId && gramasDe(r.taraKg) === gramasDe(config?.taraKg)) || null;
}

/** Escolhe um tipo na pesagem; `id` nulo = sem tara. */
export function selecionarRecipiente(config, id) {
  const r = listarRecipientes(config).find((x) => x.id === id);
  return r ? { recipienteId: r.id, taraKg: r.taraKg } : { recipienteId: null, taraKg: 0 };
}

/**
 * Cadastra (sem `id`) ou edita um tipo.
 * @returns {{ ok: true, mudancas: object } | { ok: false, erro: string }}
 */
export function salvarRecipiente(config, { id = null, nome, gramas } = {}) {
  const lista = listarRecipientes(config);
  const limpo = String(nome || "").trim().slice(0, 40);
  const peso = Number(gramas);
  if (!limpo) return { ok: false, erro: "Dê um nome ao prato (ex.: Prato raso)." };
  if (!Number.isInteger(peso) || peso < 1 || peso > TARA_MAXIMA_G) {
    return { ok: false, erro: `Informe o peso do prato vazio em gramas, de 1 a ${TARA_MAXIMA_G}.` };
  }
  if (lista.some((r) => r.id !== id && r.nome.toLowerCase() === limpo.toLowerCase())) {
    return { ok: false, erro: "Já existe um prato com esse nome." };
  }
  const existe = lista.some((r) => r.id === id);
  if (!existe && lista.length >= MAXIMO_DE_RECIPIENTES) return { ok: false, erro: `Limite de ${MAXIMO_DE_RECIPIENTES} tipos de prato.` };
  const novo = { id: existe ? id : `r${Date.now().toString(36)}${lista.length}`, nome: limpo, taraKg: peso / 1000 };
  const mudancas = { recipientes: existe ? lista.map((r) => (r.id === id ? novo : r)) : [...lista, novo] };
  // Editou o que está em uso: a tara da pesagem acompanha.
  if (existe && recipienteAtivo(config)?.id === id) mudancas.taraKg = novo.taraKg;
  return { ok: true, mudancas };
}

/** Exclui um tipo. Se era o que estava em uso, a tara continua (avulsa) até o operador trocar ou zerar. */
export function excluirRecipiente(config, id) {
  const mudancas = { recipientes: listarRecipientes(config).filter((r) => r.id !== id) };
  if (config?.recipienteId === id) mudancas.recipienteId = null;
  return mudancas;
}
