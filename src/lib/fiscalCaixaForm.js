// ════════════════════════════════════════════════════════════
//  Domínio do cadastro de "Fiscal de Caixa" — registro enxuto (nome, cargo,
//  PIN e/ou cartão de liberação) usado para autorizar ações do caixa.
//  Puro e testável — não importa React nem toca no DOM/banco.
// ════════════════════════════════════════════════════════════

export const PIN_MIN = 4;
export const PIN_MAX = 8;

/** PIN só numérico, de 4 a 8 dígitos — mesma regra do banco (migration 276). */
export function pinValido(pin) {
  return /^[0-9]{4,8}$/.test(String(pin ?? ""));
}

/** Código de cartão/QR: pelo menos 4 caracteres não vazios após trim. */
export function cartaoCodigoValido(codigo) {
  return String(codigo ?? "").trim().length >= 4;
}

export const CARGOS_FISCAL_CAIXA = [
  { id: "fiscal_caixa", nome: "Fiscal de Caixa", icone: "ShieldCheck", descricao: "Supervisiona o caixa e autoriza qualquer liberação." },
  { id: "operador", nome: "Operador", icone: "BadgeCheck", descricao: "Opera o caixa no dia a dia." },
  { id: "supervisor", nome: "Supervisor", icone: "ShieldCheck", descricao: "Autoriza estornos, descontos e acréscimos acima do limite." },
  { id: "gerente", nome: "Gerente", icone: "Building2", descricao: "Acesso gerencial às liberações do caixa." },
];

export function rotuloCargo(cargo) {
  return CARGOS_FISCAL_CAIXA.find((c) => c.id === cargo)?.nome || cargo || "—";
}

export function cargoValido(cargo) {
  return CARGOS_FISCAL_CAIXA.some((c) => c.id === cargo);
}

/**
 * Valida o formulário de autorizador de caixa.
 * @param {{nome, cargo, pin, cartaoCodigo}} dados
 * @param {{modo:'novo'|'editar'}} opcoes
 * Retorna { valido, erros: { campo: mensagem }, avisos: { campo: mensagem } }.
 * PIN/cartão nunca são obrigatórios em si (um cadastro pode ter só um dos
 * dois, ou nenhum ainda); mas quando preenchidos precisam ter formato válido.
 * Sem NENHUM dos dois, mostramos um aviso (não bloqueia salvar).
 */
export function validarFiscalCaixaForm(dados = {}, opcoes = {}) {
  const erros = {};
  const avisos = {};
  const modo = opcoes.modo === "editar" ? "editar" : "novo";

  const nome = String(dados.nome ?? "").trim();
  if (nome.length < 2) erros.nome = "Informe o nome do autorizador.";

  if (!cargoValido(dados.cargo)) erros.cargo = "Selecione o cargo.";

  const pin = String(dados.pin ?? "").trim();
  if (pin && !pinValido(pin)) erros.pin = `PIN deve ter de ${PIN_MIN} a ${PIN_MAX} dígitos numéricos.`;

  const cartaoCodigo = String(dados.cartaoCodigo ?? "").trim();
  if (cartaoCodigo && !cartaoCodigoValido(cartaoCodigo)) erros.cartaoCodigo = "Código do cartão muito curto.";

  const temCredencialNova = !!pin || !!cartaoCodigo;
  const temCredencialExistente = modo === "editar" && (dados.temPin || dados.temCartao);
  if (!temCredencialNova && !temCredencialExistente) {
    avisos.credencial = "Sem PIN nem cartão cadastrado, este autorizador ainda não consegue liberar nada no caixa.";
  }

  return { valido: Object.keys(erros).length === 0, erros, avisos };
}

/** Gera um código de cartão aleatório (uso no botão "Gerar novo cartão"). */
export function gerarCodigoCartao() {
  const bytes = new Uint8Array(8);
  (globalThis.crypto || {}).getRandomValues?.(bytes);
  if (!bytes.some((b) => b !== 0)) {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `CX-${hex}`;
}

export function mensagemErroFiscalCaixa(code, fallback) {
  switch (String(code || "").toUpperCase()) {
    case "NOT_AUTHENTICATED":
      return "Sessão expirada. Faça login novamente.";
    case "FORBIDDEN":
      return "Você não tem permissão para esta operação.";
    case "NAO_ENCONTRADO":
      return "Autorizador não encontrado.";
    case "NOME_INVALIDO":
      return "Informe o nome do autorizador.";
    case "CARGO_INVALIDO":
      return "Selecione um cargo válido.";
    case "PIN_INVALIDO":
      return `PIN deve ter de ${PIN_MIN} a ${PIN_MAX} dígitos numéricos.`;
    case "CARTAO_INVALIDO":
      return "Código do cartão inválido.";
    case "LOJA_OBRIGATORIA":
    case "LOJA_INVALIDA":
      return "Selecione a empresa do autorizador.";
    default:
      return fallback || "Não foi possível concluir a operação. Tente novamente.";
  }
}
