/**
 * Cupom de desconto no PDV. Reúne as legendas mostradas sob o campo, a conferência feita sem banco
 * (o modo local) e a conversão do motivo devolvido pelo banco (cupom_validar, migrations 075/076),
 * que é quem decide de verdade, em um status fixo que a tela entende.
 */

// Módulos do PDV
import { formatCurrency } from "./pdvHelpers";

const legenda = (tom, texto) => ({ tom, texto });

/** Legenda curta (tom + texto) de cada status do cupom. */
export const CUPOM_LEGENDA = {
  vazio: legenda("neutro", "Digite o código em maiúsculas e toque em Aplicar."),
  digitando: legenda("neutro", "Informe o código completo para validar."),
  validando: legenda("neutro", "Validando cupom…"),
  valido: legenda("ok", "Cupom válido"),
  nao_encontrado: legenda("erro", "Cupom inválido — código não encontrado"),
  inativo: legenda("erro", "Cupom inválido — desativado"),
  ainda_nao: legenda("aviso", "Fora do prazo — ainda não vigora"),
  expirado: legenda("aviso", "Fora do prazo — cupom expirado"),
  horario: legenda("aviso", "Cupom fora do horário permitido"),
  canal: legenda("aviso", "Cupom não válido para este canal"),
  esgotado: legenda("erro", "Quantidade esgotada"),
  minimo: legenda("aviso", "Consumo mínimo não atingido"),
  erro: legenda("erro", "Não foi possível validar o cupom"),
};

// Palavras do motivo que identificam cada status. A ordem importa: vale a primeira regra que casar.
const MOTIVOS = [
  ["nao_encontrado", (m) => /não encontrado|nao encontrado|não existe|inexistente/.test(m)],
  ["inativo", (m) => /inativ|desativ/.test(m)],
  ["ainda_nao", (m) => /ainda não|ainda nao|não está válido|nao esta valido|não vigora/.test(m)],
  ["horario", (m) => /horário|horario|às |as \d|a partir das|até as|ate as/.test(m)],
  ["canal", (m) => /interno|externo|delivery|canal|mesa\)/.test(m) && /válido|valido|apenas/.test(m)],
  ["expirado", (m) => /expir|fora do prazo|vencid/.test(m)],
  ["esgotado", (m) => /esgot|quantidade|indisponível no momento|indisponivel no momento/.test(m)],
  ["minimo", (m) => /mínimo|minimo|consumo/.test(m)],
  ["nao_encontrado", (m) => /inválid|invalid/.test(m)],
];

/** Traduz o texto de recusa do banco no status do cupom ("erro" quando nada reconhece). */
export function classificarMotivoCupom(motivo = "") {
  const texto = String(motivo || "").toLowerCase();
  if (!texto) return "erro";
  const [status] = MOTIVOS.find(([, reconhece]) => reconhece(texto)) ?? ["erro"];
  return status;
}

// Status em que o texto que veio junto explica mais que a legenda fixa.
const MOSTRA_MOTIVO = new Set(["horario", "canal", "erro"]);

// Texto específico da legenda quando há dados para ele; senão null (vale a legenda fixa do status).
function textoDaLegenda(status, { desconto, restantes, minimoCompra, motivo }) {
  switch (status) {
    case "valido":
      if (desconto == null) return null;
      return `Cupom válido · −${formatCurrency(desconto)}${restantes != null ? ` · ${restantes} restante(s)` : ""}`;
    case "minimo":
      return minimoCompra == null ? null : `Consumo mínimo de ${formatCurrency(minimoCompra)}`;
    default:
      return MOSTRA_MOTIVO.has(status) && motivo ? motivo : null;
  }
}

/** Legenda do status, com o texto detalhado (valor do desconto, mínimo, motivo) quando houver. */
export function legendaCupom(status, extras = {}) {
  const base = CUPOM_LEGENDA[status] ?? CUPOM_LEGENDA.erro;
  const texto = textoDaLegenda(status, extras);
  return texto === null ? base : { ...base, texto };
}

/** "HH:MM" ou "HH:MM:SS" → minutos desde 00:00; null quando não é um horário válido. */
export function minutosDoHorario(h) {
  const achado = /^(\d{1,2}):(\d{2})(?::\d{2})?/.exec(String(h ?? "").trim());
  if (!achado) return null;
  const hora = Number(achado[1]);
  const minuto = Number(achado[2]);
  return hora > 23 || minuto > 59 ? null : hora * 60 + minuto;
}

/** O instante cai na janela diária [horaInicio, horaFim]? A janela pode passar da meia-noite; ponta vazia não limita. */
export function dentroDoHorarioCupom({ horaInicio, horaFim, agora = new Date() } = {}) {
  const inicio = minutosDoHorario(horaInicio);
  const fim = minutosDoHorario(horaFim);
  const minutoAtual = agora.getHours() * 60 + agora.getMinutes();
  const jaComecou = inicio == null || minutoAtual >= inicio;
  const naoTerminou = fim == null || minutoAtual <= fim;
  const atravessaMeiaNoite = inicio != null && fim != null && inicio > fim;
  return atravessaMeiaNoite ? jaComecou || naoTerminou : jaComecou && naoTerminou;
}

function rotuloHora(h) {
  const total = minutosDoHorario(h);
  if (total == null) return "";
  return [Math.floor(total / 60), total % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

function motivoForaDoHorario(horaInicio, horaFim) {
  const [de, ate] = [rotuloHora(horaInicio), rotuloHora(horaFim)];
  if (de && ate) return `Cupom fora do horário permitido (${de} às ${ate}).`;
  if (de) return `Cupom disponível a partir das ${de}.`;
  if (ate) return `Cupom disponível até as ${ate}.`;
  return "Cupom fora do horário permitido.";
}

const recusa = (status, motivo, extra = {}) => ({ ok: false, status, motivo, ...extra });

// Data ausente ou ilegível não limita o cupom (vira null).
function data(valor) {
  const instante = valor ? new Date(valor) : null;
  return instante && !Number.isNaN(instante.getTime()) ? instante : null;
}

const CANAL_EXCLUSIVO = {
  interno: "Este cupom é válido apenas para consumo interno (mesa).",
  externo: "Este cupom é válido apenas para pedidos externos (delivery).",
};

// Quantas vezes o cupom ainda pode ser usado; null quando não há limite de quantidade.
const restantesDo = (cupom) => {
  if (cupom.quantidadeTotal == null) return null;
  return Math.max(0, Number(cupom.quantidadeTotal) - (Number(cupom.quantidadeUsada) || 0));
};

// Cada regra devolve a recusa ou nada. A ordem é a do banco: a primeira que recusar é a resposta.
const REGRAS = [
  ({ cupom }) => !cupom.ativo && recusa("inativo", "Cupom inválido — desativado."),
  ({ canalCupom, canal }) => canalCupom in CANAL_EXCLUSIVO && canalCupom !== canal
    && recusa("canal", CANAL_EXCLUSIVO[canalCupom]),
  ({ cupom, agora }) => {
    const inicio = data(cupom.inicioEm);
    return inicio && agora < inicio && recusa("ainda_nao", "Fora do prazo — ainda não vigora.");
  },
  ({ cupom, agora }) => {
    const fim = data(cupom.fimEm);
    return fim && agora > fim && recusa("expirado", "Fora do prazo — cupom expirado.");
  },
  ({ cupom, agora }) => !dentroDoHorarioCupom({ horaInicio: cupom.horaInicio, horaFim: cupom.horaFim, agora })
    && recusa("horario", motivoForaDoHorario(cupom.horaInicio, cupom.horaFim)),
  ({ restantes }) => restantes != null && restantes <= 0 && recusa("esgotado", "Quantidade esgotada."),
  ({ minimo, valorConta }) => Number(valorConta) < minimo
    && recusa("minimo", `Consumo mínimo de ${formatCurrency(minimo)} para usar este cupom.`, { minimoCompra: minimo }),
];

// Desconto em reais (valor fixo ou percentual da conta), limitado entre zero e o total da conta.
function descontoDo(cupom, valorConta) {
  const teto = Number(valorConta) || 0;
  const valor = Number(cupom.valor) || 0;
  const bruto = cupom.tipo === "valor" ? valor : (Number(valorConta) * valor) / 100;
  return Math.min(Math.max(bruto, 0), teto);
}

/**
 * Confere o cupom sem o banco (mesma semântica do cupom_validar).
 * @param {object} opts
 * @param {'interno'|'externo'} [opts.canalConta='interno'] canal da conta no PDV
 */
export function validarCupomLocal({ cupons = [], codigo, valorConta = 0, agora = new Date(), canalConta = "interno" } = {}) {
  const digitado = String(codigo || "").trim().toUpperCase();
  if (!digitado) return recusa("vazio", "Informe o código do cupom.");
  const cupom = cupons.find((candidato) => String(candidato.codigo || "").toUpperCase() === digitado);
  if (!cupom) return recusa("nao_encontrado", "Cupom inválido — código não encontrado.");

  const contexto = {
    cupom,
    agora,
    valorConta,
    canal: canalConta === "externo" ? "externo" : "interno",
    canalCupom: (cupom.canal || "ambos").toLowerCase(),
    restantes: restantesDo(cupom),
    minimo: Number(cupom.minimoCompra) || 0,
  };
  let recusado = null;
  for (let i = 0; !recusado && i < REGRAS.length; i += 1) recusado = REGRAS[i](contexto);
  if (recusado) return recusado;

  const { id, codigo: codigoCadastrado, descricao, tipo, valor } = cupom;
  return {
    ok: true,
    status: "valido",
    id,
    codigo: codigoCadastrado,
    descricao,
    tipo,
    valor,
    desconto: descontoDo(cupom, valorConta),
    restantes: contexto.restantes,
    canal: contexto.canalCupom,
    minimoCompra: contexto.minimo,
    ...opcionais(cupom, ["quantidadeTotal", "inicioEm", "fimEm", "horaInicio", "horaFim"]),
  };
}

// Campo ausente vira null, para a tela não precisar distinguir de undefined.
const opcionais = (origem, campos) => Object.fromEntries(campos.map((campo) => [campo, origem[campo] ?? null]));

const numeroOuNulo = (valor) => (valor == null ? null : Number(valor));

/** Campos que a tela de Cupom (F7) mostra, vindos do banco ou da conferência local. */
export function detalhesCupomUi(r = {}) {
  return {
    ...opcionais(r, ["restantes", "codigo", "descricao", "tipo", "canal", "quantidadeTotal", "inicioEm", "fimEm", "horaInicio", "horaFim"]),
    desconto: Number(r.desconto) || 0,
    valor: numeroOuNulo(r.valor),
    minimoCompra: numeroOuNulo(r.minimoCompra),
  };
}

/** Resposta do banco → formato do PDV. */
export function normalizarRespostaCupom(r) {
  if (!r) return recusa("erro", "Não foi possível validar o cupom.");
  if (r.ok) return { ...r, status: "valido", desconto: Number(r.desconto) || 0 };
  return { ...r, ok: false, status: r.status || classificarMotivoCupom(r.motivo) };
}
