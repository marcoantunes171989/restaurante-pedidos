// ════════════════════════════════════════════════════════════
//  Prazos legais de cancelamento da NFC-e (modelo 65) e da NF-e (modelo 55).
//
//  NFC-e — Ajuste SINIEF 19/16, cláusula décima quinta (redação do Ajuste
//  SINIEF 07/18, efeitos desde 01.10.2018):
//   • o emitente pode cancelar a NFC-e "em prazo não superior a 30 minutos,
//     podendo ser reduzido a critério de cada unidade federada, contado do
//     momento em que foi concedida a Autorização de Uso", desde que NÃO tenha
//     havido a saída da mercadoria;
//   • a UF só pode REDUZIR o prazo (nunca ampliar): por isso 30 minutos é o
//     teto para todos os estados;
//   • § 6º: a critério da UF, em casos excepcionais, pode haver cancelamento
//     extemporâneo — fora do sistema, por pedido ao fisco (em SP: pedido de
//     regularização / denúncia espontânea no Posto Fiscal, via SIPET —
//     Resposta à Consulta 30118/2024);
//   • Cláusula décima quinta-A: cancelamento por SUBSTITUIÇÃO (venda coberta
//     por NFC-e em contingência): até 168 horas.
//  Conferido: SP = 30 min (RC 30118/2024); MG = 30 min (SPED-MG). Para as demais
//  UFs vale o teto de 30 min até a UF publicar prazo menor: se alguma publicar,
//  basta informar a UF em PRAZO_POR_UF (em minutos).
// ════════════════════════════════════════════════════════════

const MODELO_NFE = 55;
const MODELO_NFCE = 65;
const MS_POR_MINUTO = 60 * 1000;
const MINUTOS_POR_HORA = 60;
const SEGUNDOS_POR_DIA = 86400;

// ─── Utilitários ─────────────────────────────────────────────

const sigla = (uf) => String(uf || "").trim().toUpperCase();

/** Instante (ms) da autorização, ou NaN quando a data falta ou é inválida. */
function instanteDaAutorizacao(dhAutorizacao) {
  return dhAutorizacao ? new Date(dhAutorizacao).getTime() : NaN;
}

/** Só a nota autorizada, com protocolo e chave, pode ser cancelada. */
const estaAutorizadaComProtocolo = (doc) => doc.status === "autorizado" && Boolean(doc.protocolo) && Boolean(doc.chave);

const doisDigitos = (numero) => String(numero).padStart(2, "0");

/** Segundos inteiros de uma duração em ms (nunca negativos). */
const segundosDe = (ms) => Math.max(0, Math.floor(Number(ms) / 1000));

// ─── NFC-e (modelo 65) ───────────────────────────────────────

export const PRAZO_CANCELAMENTO_NFCE_PADRAO_MIN = 30;
/** Prazos menores que 30 min adotados por uma UF (minutos). Vazio: nenhuma UF com redução confirmada. */
export const PRAZO_POR_UF = Object.freeze({});
export const PRAZO_SUBSTITUICAO_NFCE_HORAS = 168;
export const FUNDAMENTO_CANCELAMENTO_NFCE =
  "Ajuste SINIEF 19/16, cláusula 15: até 30 minutos da autorização de uso, desde que a mercadoria não tenha saído (a UF pode reduzir, nunca ampliar).";

/** Prazo em minutos para a UF (nunca maior que 30). */
export function prazoCancelamentoNfceMin(uf) {
  const prazoDaUf = Number(PRAZO_POR_UF[sigla(uf)]);
  const reduzido = Number.isFinite(prazoDaUf) && prazoDaUf > 0 && prazoDaUf < PRAZO_CANCELAMENTO_NFCE_PADRAO_MIN;
  return reduzido ? prazoDaUf : PRAZO_CANCELAMENTO_NFCE_PADRAO_MIN;
}

/**
 * Situação da janela de cancelamento de uma NFC-e.
 * @returns {{ aplicavel:boolean, dentro:boolean, prazoMin:number, limite:Date|null, restanteMs:number }}
 */
export function janelaCancelamentoNfce({ dhAutorizacao, uf, agora = new Date() } = {}) {
  const prazoMin = prazoCancelamentoNfceMin(uf);
  const autorizadaEm = instanteDaAutorizacao(dhAutorizacao);
  if (!Number.isFinite(autorizadaEm)) return { aplicavel: false, dentro: false, prazoMin, limite: null, restanteMs: 0 };

  const limite = new Date(autorizadaEm + prazoMin * MS_POR_MINUTO);
  const restanteMs = limite.getTime() - new Date(agora).getTime();
  return { aplicavel: true, dentro: restanteMs > 0, prazoMin, limite, restanteMs };
}

/**
 * A NFC-e pode ser cancelada AGORA pelo cancelamento normal? (autorizada, normal, sem nota de contingência cobrindo a venda, dentro do prazo)
 * Nota fora disso não aparece na tela de cancelamento.
 */
export function podeCancelarNfce(doc, { uf, agora = new Date() } = {}) {
  if (!doc || Number(doc.modelo) !== MODELO_NFCE) return false;
  if (!estaAutorizadaComProtocolo(doc)) return false;
  if (Number(doc.tpEmis || 1) !== 1) return false; // contingência (off-line): outra regra
  if (doc.contingenciaNumero) return false; // venda coberta por NFC-e de contingência: cancelamento por substituição (cl. 15-A)
  return janelaCancelamentoNfce({ dhAutorizacao: doc.dhAutorizacao, uf, agora }).dentro;
}

/** NFC-e autorizada que JÁ passou do prazo (não aparece para cancelar): usado só para avisar quantas ficaram de fora. */
export function nfceForaDoPrazo(doc, { uf, agora = new Date() } = {}) {
  if (!doc || Number(doc.modelo) !== MODELO_NFCE || doc.status !== "autorizado") return false;
  const janela = janelaCancelamentoNfce({ dhAutorizacao: doc.dhAutorizacao, uf, agora });
  return janela.aplicavel && !janela.dentro;
}

// ─── NF-e (modelo 55) ────────────────────────────────────────
//  • Prazo regular: Ajuste SINIEF 07/05, cláusula décima segunda: até 24 horas da Autorização de Uso, sem circulação da mercadoria.
//  • SP aceita o pedido, fora do prazo, até 480 horas da autorização (Portaria CAT 162/2008, art. 18; RC 29209/2024; o portal da
//    Fazenda cita a Portaria SRE 80/25). Depois disso: manifestação do destinatário ou pedido pelo SIPET; autorizado pelo fisco,
//    o cancelamento ainda é transmitido pelo sistema (por isso o servidor não bloqueia a NF-e por prazo).
//  • Outras UFs: só o prazo regular, até haver regra confirmada (basta informar a UF em PRAZO_EXTEMPORANEO_NFE_HORAS).

export const PRAZO_CANCELAMENTO_NFE_HORAS = 24;
export const PRAZO_EXTEMPORANEO_NFE_HORAS = Object.freeze({ SP: 480 });
export const FUNDAMENTO_CANCELAMENTO_NFE =
  "Ajuste SINIEF 07/05, cláusula 12: até 24 horas da autorização de uso, desde que a mercadoria não tenha circulado.";

/** Horas aceitas fora do prazo regular na UF (0 = nenhuma regra confirmada). */
export function prazoExtemporaneoNfeHoras(uf) {
  return Number(PRAZO_EXTEMPORANEO_NFE_HORAS[sigla(uf)]) || 0;
}

/**
 * Janela de cancelamento de uma NF-e. `extemporaneo`: passou das 24 h, mas a UF ainda aceita.
 * `limite`, `prazoMin` e `restanteMs` valem para a janela em que a nota está.
 */
export function janelaCancelamentoNfe({ dhAutorizacao, uf, agora = new Date() } = {}) {
  const prazoRegularMin = PRAZO_CANCELAMENTO_NFE_HORAS * MINUTOS_POR_HORA;
  const autorizadaEm = instanteDaAutorizacao(dhAutorizacao);
  if (!Number.isFinite(autorizadaEm)) {
    return { aplicavel: false, dentro: false, extemporaneo: false, prazoMin: prazoRegularMin, limite: null, restanteMs: 0 };
  }

  const instanteAtual = new Date(agora).getTime();
  const prazoExtemporaneoMin = prazoExtemporaneoNfeHoras(uf) * MINUTOS_POR_HORA;
  const passouDoPrazoRegular = instanteAtual >= autorizadaEm + prazoRegularMin * MS_POR_MINUTO;
  const extemporaneo = passouDoPrazoRegular && prazoExtemporaneoMin > prazoRegularMin;
  const prazoMin = extemporaneo ? prazoExtemporaneoMin : prazoRegularMin;
  const limite = new Date(autorizadaEm + prazoMin * MS_POR_MINUTO);
  const restanteMs = limite.getTime() - instanteAtual;
  return { aplicavel: true, dentro: restanteMs > 0, extemporaneo: extemporaneo && restanteMs > 0, prazoMin, limite, restanteMs };
}

/** A NF-e aparece na tela de cancelamento? (autorizada, sem outra nota de contingência cobrindo a venda, dentro de uma das janelas) */
export function podeCancelarNfe(doc, { uf, agora = new Date() } = {}) {
  if (!doc || Number(doc.modelo) !== MODELO_NFE) return false;
  if (!estaAutorizadaComProtocolo(doc)) return false;
  if (doc.contingenciaNumero) return false; // venda também emitida em contingência: tratar em Notas emitidas
  return janelaCancelamentoNfe({ dhAutorizacao: doc.dhAutorizacao, uf, agora }).dentro;
}

/** NF-e autorizada que já passou de todas as janelas. */
export function nfeForaDoPrazo(doc, { uf, agora = new Date() } = {}) {
  if (!doc || Number(doc.modelo) !== MODELO_NFE || doc.status !== "autorizado") return false;
  const janela = janelaCancelamentoNfe({ dhAutorizacao: doc.dhAutorizacao, uf, agora });
  return janela.aplicavel && !janela.dentro;
}

// ─── Contagem regressiva ─────────────────────────────────────

/** "23:59:59" ou "19 d 04:00:00" (prazos da NF-e são de horas e dias). */
export function textoContagemLonga(ms) {
  const segundos = segundosDe(ms);
  const dias = Math.floor(segundos / SEGUNDOS_POR_DIA);
  const horas = doisDigitos(Math.floor((segundos % SEGUNDOS_POR_DIA) / 3600));
  const minutos = doisDigitos(Math.floor((segundos % 3600) / 60));
  const resto = doisDigitos(segundos % 60);
  const horario = `${horas}:${minutos}:${resto}`;
  return dias > 0 ? `${dias} d ${horario}` : horario;
}

/** "12:34" (minutos:segundos) ou "00:00". */
export function textoContagem(ms) {
  const segundos = segundosDe(ms);
  return `${doisDigitos(Math.floor(segundos / 60))}:${doisDigitos(segundos % 60)}`;
}
