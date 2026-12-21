// Apoio ao cupom de desconto do PDV: legendas mostradas sob o campo, conferência local
// (sem banco) e tradução do motivo de recusa devolvido pelo banco (cupom_validar,
// migrations 075/076) em um status fixo que a tela reconhece. A palavra final é do banco.

import { formatCurrency } from "./pdvHelpers.js";

const mensagemDeCupom = (tom, texto) => ({ tom, texto });

/** Tom e texto que cada status do cupom exibe quando não há detalhe melhor. */
const CUPOM_LEGENDA = {
  vazio: mensagemDeCupom("neutro", "Digite o código em maiúsculas e toque em Aplicar."),
  digitando: mensagemDeCupom("neutro", "Informe o código completo para validar."),
  validando: mensagemDeCupom("neutro", "Validando cupom…"),
  valido: mensagemDeCupom("ok", "Cupom válido"),
  nao_encontrado: mensagemDeCupom("erro", "Cupom inválido — código não encontrado"),
  inativo: mensagemDeCupom("erro", "Cupom inválido — desativado"),
  ainda_nao: mensagemDeCupom("aviso", "Fora do prazo — ainda não vigora"),
  expirado: mensagemDeCupom("aviso", "Fora do prazo — cupom expirado"),
  horario: mensagemDeCupom("aviso", "Cupom fora do horário permitido"),
  canal: mensagemDeCupom("aviso", "Cupom não válido para este canal"),
  esgotado: mensagemDeCupom("erro", "Quantidade esgotada"),
  minimo: mensagemDeCupom("aviso", "Consumo mínimo não atingido"),
  erro: mensagemDeCupom("erro", "Não foi possível validar o cupom"),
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

/** Converte o texto de recusa do banco em status do cupom; "erro" se nada casar. */
function classificarMotivoCupom(motivo = "") {
  const texto = String(motivo || "").toLowerCase();
  const reconhecido = texto ? MOTIVOS.find(([, reconhece]) => reconhece(texto)) : undefined;
  return reconhecido ? reconhecido[0] : "erro";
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

/** Legenda do status; havendo detalhe (desconto, mínimo ou motivo), ele toma o lugar do texto padrão. */
function legendaCupom(status, extras = {}) {
  const padrao = CUPOM_LEGENDA[status] ?? CUPOM_LEGENDA.erro;
  const detalhado = textoDaLegenda(status, extras);
  return detalhado === null ? padrao : { ...padrao, texto: detalhado };
}

/** Transforma "HH:MM" ou "HH:MM:SS" em minutos contados da meia-noite; horário inválido vira null. */
function minutosDoHorario(h) {
  const partes = /^(\d{1,2}):(\d{2})(?::\d{2})?/.exec(String(h ?? "").trim());
  if (!partes) return null;
  const [hora, minuto] = [Number(partes[1]), Number(partes[2])];
  if (hora > 23 || minuto > 59) return null;
  return hora * 60 + minuto;
}

/** O instante cai na janela diária [horaInicio, horaFim]? A janela pode virar a meia-noite, e uma ponta vazia não limita. */
function dentroDoHorarioCupom({ horaInicio, horaFim, agora = new Date() } = {}) {
  const inicio = minutosDoHorario(horaInicio);
  const fimEmMinutos = minutosDoHorario(horaFim);
  const minutoAtual = agora.getHours() * 60 + agora.getMinutes();
  const jaComecou = inicio == null || minutoAtual >= inicio;
  const naoTerminou = fimEmMinutos == null || minutoAtual <= fimEmMinutos;
  const atravessaMeiaNoite = inicio != null && fimEmMinutos != null && inicio > fimEmMinutos;
  return atravessaMeiaNoite ? jaComecou || naoTerminou : jaComecou && naoTerminou;
}

function horaFormatada(h) {
  const total = minutosDoHorario(h);
  if (total == null) return "";
  const duasCasas = (n) => String(n).padStart(2, "0");
  return `${duasCasas(Math.floor(total / 60))}:${duasCasas(total % 60)}`;
}

function motivoForaDoHorario(horaInicio, horaFim) {
  const [de, ate] = [horaFormatada(horaInicio), horaFormatada(horaFim)];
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
    const dataFinal = data(cupom.fimEm);
    return dataFinal && agora > dataFinal && recusa("expirado", "Fora do prazo — cupom expirado.");
  },
  ({ cupom, agora }) => !dentroDoHorarioCupom({ horaInicio: cupom.horaInicio, horaFim: cupom.horaFim, agora })
    && recusa("horario", motivoForaDoHorario(cupom.horaInicio, cupom.horaFim)),
  ({ restantes }) => restantes != null && restantes <= 0 && recusa("esgotado", "Quantidade esgotada."),
  ({ minimo, valorConta }) => Number(valorConta) < minimo
    && recusa("minimo", `Consumo mínimo de ${formatCurrency(minimo)} para usar este cupom.`, { minimoCompra: minimo }),
];

// Desconto em reais (valor fixo ou percentual da conta), nunca abaixo de zero nem acima do total da conta.
function descontoDo(cupom, valorConta) {
  const totalDaConta = Number(valorConta) || 0;
  const valorCadastrado = Number(cupom.valor) || 0;
  const emReais = cupom.tipo === "valor" ? valorCadastrado : (Number(valorConta) * valorCadastrado) / 100;
  return Math.min(Math.max(emReais, 0), totalDaConta);
}

/** A primeira regra que recusa o cupom (as regras rodam na ordem de REGRAS); sem recusa, null. */
function primeiraRecusa(contexto) {
  for (const regra of REGRAS) {
    const recusa = regra(contexto);
    if (recusa) return recusa;
  }
  return null;
}

/**
 * Confere o cupom sem ir ao banco, seguindo a mesma regra do cupom_validar.
 * @param {object} opts  { cupons, codigo, valorConta, agora, canalConta }
 * @param {'interno'|'externo'} [opts.canalConta='interno']  de que canal é a conta no PDV
 */
function validarCupomLocal({ cupons = [], codigo, valorConta = 0, agora = new Date(), canalConta = "interno" } = {}) {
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
  const recusado = primeiraRecusa(contexto);
  if (recusado) return recusado;

  const { id, codigo: codigoCadastrado, descricao, tipo, valor } = cupom;
  const aprovado = {
    ok: true, status: "valido",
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
  return aprovado;
}

// Copia os campos pedidos, trocando ausente por null (a tela não distingue de undefined).
const opcionais = (origem, campos) => Object.fromEntries(campos.map((campo) => [campo, origem[campo] ?? null]));

const numeroOuNulo = (valor) => (valor == null ? null : Number(valor));

/** Campos exibidos na tela de Cupom (F7), venham do banco ou da conferência local. */
function detalhesCupomUi(r = {}) {
  return {
    ...opcionais(r, ["restantes", "codigo", "descricao", "tipo", "canal", "quantidadeTotal", "inicioEm", "fimEm", "horaInicio", "horaFim"]),
    valor: numeroOuNulo(r.valor),
    minimoCompra: numeroOuNulo(r.minimoCompra),
    desconto: Number(r.desconto) || 0,
  };
}

/** Ajusta a resposta do banco ao formato que o PDV usa. */
function normalizarRespostaCupom(r) {
  if (!r) return recusa("erro", "Não foi possível validar o cupom.");
  if (!r.ok) return { ...r, ok: false, status: r.status || classificarMotivoCupom(r.motivo) };
  return { ...r, status: "valido", desconto: Number(r.desconto) || 0 };
}

export {
  CUPOM_LEGENDA,
  classificarMotivoCupom,
  dentroDoHorarioCupom,
  detalhesCupomUi,
  legendaCupom,
  minutosDoHorario,
  normalizarRespostaCupom,
  validarCupomLocal,
};
