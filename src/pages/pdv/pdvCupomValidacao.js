/**
 * Cupom de desconto no PDV: legendas da tela e a conferência sem banco.
 * O banco (cupom_validar, migrations 075/076) é quem decide; aqui ficam as mesmas regras para o modo
 * local e a tradução do motivo que o banco devolve em um status estável para a tela.
 */
import { formatCurrency } from "./pdvHelpers";

const legenda = (tom, texto) => ({ tom, texto });

/** Status → legenda curta exibida sob o campo. */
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

export function classificarMotivoCupom(motivo = "") {
  const m = String(motivo || "").toLowerCase();
  if (!m) return "erro";
  return MOTIVOS.find(([, casa]) => casa(m))?.[0] ?? "erro";
}

// Status em que o texto que veio junto explica mais que a legenda fixa.
const MOSTRA_MOTIVO = new Set(["horario", "canal", "erro"]);

function textoDaLegenda(status, { desconto, restantes, minimoCompra, motivo }) {
  if (status === "valido" && desconto != null) {
    const sobra = restantes != null ? ` · ${restantes} restante(s)` : "";
    return `Cupom válido · −${formatCurrency(desconto)}${sobra}`;
  }
  if (status === "minimo" && minimoCompra != null) return `Consumo mínimo de ${formatCurrency(minimoCompra)}`;
  if (MOSTRA_MOTIVO.has(status) && motivo) return motivo;
  return null;
}

export function legendaCupom(status, extras = {}) {
  const base = CUPOM_LEGENDA[status] || CUPOM_LEGENDA.erro;
  const texto = textoDaLegenda(status, extras);
  return texto === null ? base : { ...base, texto };
}

/** "HH:MM" ou "HH:MM:SS" → minutos desde 00:00; null quando não é um horário. */
export function minutosDoHorario(h) {
  const partes = /^(\d{1,2}):(\d{2})(?::\d{2})?/.exec(String(h ?? "").trim());
  if (!partes) return null;
  const [hora, minuto] = [Number(partes[1]), Number(partes[2])];
  return hora <= 23 && minuto <= 59 ? hora * 60 + minuto : null;
}

/** `agora` está na janela diária [horaInicio, horaFim]? A janela pode atravessar a meia-noite. */
export function dentroDoHorarioCupom({ horaInicio, horaFim, agora = new Date() } = {}) {
  const inicio = minutosDoHorario(horaInicio);
  const fim = minutosDoHorario(horaFim);
  const atual = agora.getHours() * 60 + agora.getMinutes();
  const depoisDoInicio = inicio == null || atual >= inicio;
  const antesDoFim = fim == null || atual <= fim;
  const viraODia = inicio != null && fim != null && inicio > fim;
  return viraODia ? depoisDoInicio || antesDoFim : depoisDoInicio && antesDoFim;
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

// Data ausente ou ilegível não limita o cupom.
function data(valor) {
  if (!valor) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

const CANAL_EXCLUSIVO = {
  interno: "Este cupom é válido apenas para consumo interno (mesa).",
  externo: "Este cupom é válido apenas para pedidos externos (delivery).",
};

const restantesDo = (c) => (c.quantidadeTotal == null
  ? null
  : Math.max(0, Number(c.quantidadeTotal) - (Number(c.quantidadeUsada) || 0)));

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

// Valor fixo ou percentual, nunca negativo nem maior que a conta.
function descontoDo(cupom, valorConta) {
  const conta = Number(valorConta) || 0;
  const valor = Number(cupom.valor) || 0;
  const bruto = cupom.tipo === "valor" ? valor : (Number(valorConta) * valor) / 100;
  return Math.min(Math.max(bruto, 0), conta);
}

/**
 * Confere o cupom sem o banco (mesma semântica do cupom_validar).
 * @param {object} opts
 * @param {'interno'|'externo'} [opts.canalConta='interno'] canal da conta no PDV
 */
export function validarCupomLocal({ cupons = [], codigo, valorConta = 0, agora = new Date(), canalConta = "interno" } = {}) {
  const procurado = String(codigo || "").trim().toUpperCase();
  if (!procurado) return recusa("vazio", "Informe o código do cupom.");
  const cupom = cupons.find((x) => String(x.codigo || "").toUpperCase() === procurado);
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
  for (const regra of REGRAS) {
    const resposta = regra(contexto);
    if (resposta) return resposta;
  }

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
const opcionais = (origem, campos) => Object.fromEntries(campos.map((c) => [c, origem[c] ?? null]));

const numeroOuNulo = (v) => (v != null ? Number(v) : null);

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
