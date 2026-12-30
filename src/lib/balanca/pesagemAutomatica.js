// ════════════════════════════════════════════════════════════════════════
//  Pesagem automática — decide, leitura a leitura, quando o prato pode ser
//  lançado sozinho na comanda (sem o operador apertar Enter).
//
//  A janela "Pesar prato" pergunta o peso à balança várias vezes por segundo
//  e passa cada resposta por `avancarPesagem`. As fases:
//    • aguardando  — balança vazia (ou só com o prato vazio/tara): esperando o prato;
//    • balancando  — a balança respondeu "instável" (prato mexendo);
//    • conferindo  — peso parado uma vez; confere mais uma leitura igual;
//    • lancar      — duas leituras paradas e iguais: LANÇA SOZINHO;
//    • ja_estava   — o prato LANÇADO POR ÚLTIMO ainda está na balança (ela não
//                    esvaziou desde então): NÃO lança sozinho — o operador tira
//                    e põe o próximo prato, ou confere e aperta Enter;
//    • retirar     — saiu da configuração com algo na balança: não lança nem com Enter;
//    • erro        — sobrecarga / negativo / resposta estranha.
//
//  Regra de segurança contra cobrança em dobro: depois de um prato lançado,
//  a balança precisa ESVAZIAR antes de lançar sozinho o próximo. O primeiro
//  prato (ou um prato posto depois de a balança esvaziar) lança sozinho
//  mesmo que já esteja na balança quando o operador abre a pesagem.
//  (Achado no teste em vários navegadores: a regra anterior — "só prato posto
//  depois de abrir a janela" — travava o caso comum do cliente apoiar o prato
//  enquanto o operador lê a comanda.)
// ════════════════════════════════════════════════════════════════════════
import { calcularPrato } from "./protocoloToledo.js";

// Lembrança desta aba do caixa: houve lançamento e a balança ainda não esvaziou?
let precisaEsvaziar = false;
// Depois de mexer na configuração (ou descartar o cliente) o que está na balança não é venda.
let precisaRetirar = false;
export function balancaPrecisaEsvaziar() { return precisaEsvaziar; }
export function balancaExigeRetirar() { return precisaRetirar; }
/** Chamar quando um prato entrar na comanda. */
export function marcarPratoLancado() { precisaEsvaziar = true; precisaRetirar = false; }
/** Chamar quando a balança aparecer vazia (ou só com o prato vazio). */
export function marcarBalancaVazia() { precisaEsvaziar = false; precisaRetirar = false; }
/** Nada é capturado, nem com Enter, até a balança aparecer vazia (fase "retirar"). */
export function exigirBalancaVazia() { precisaEsvaziar = true; precisaRetirar = true; }

/** Quantas leituras paradas e iguais seguidas confirmam o peso. */
export const LEITURAS_PARA_CONFIRMAR = 2;
/** Diferença tolerada entre duas leituras "iguais" (2 g). */
export const TOLERANCIA_KG = 0.002;
/** Intervalo entre perguntas à balança (ms). */
export const INTERVALO_LEITURA_MS = 300;

/** Sobra de poucos gramas (farelo, gota, zero que não volta): a balança conta como vazia. */
export const FOLGA_VAZIA_KG = 0.005;
export const pratoSemComida = (prato) => !prato.ok || prato.pesoLiquidoKg <= FOLGA_VAZIA_KG;

/** viuVazia: a balança já esvaziou desde o último lançamento? (padrão: lembrança da aba) */
export function estadoInicialPesagem({ viuVazia = !precisaEsvaziar, retirar = precisaRetirar } = {}) {
  return { fase: "iniciando", viuVazia, retirar, ultimoKg: null, iguais: 0, prato: null, motivo: null };
}

/**
 * @param {object} estado estado atual (de estadoInicialPesagem ou da última chamada)
 * @param {{ok: boolean, pesoKg?: number, motivo?: string}} leitura resposta já interpretada (interpretarRespostaToledo)
 * @param {{taraKg: number, precoKg: number}} ctx
 * @returns novo estado; quando `fase === "lancar"`, `prato` é o que deve ir para a comanda.
 */
export function avancarPesagem(estado, leitura, { taraKg = 0, precoKg = 0 } = {}) {
  const st = { ...estado };
  if (!leitura?.ok) {
    st.iguais = 0;
    st.ultimoKg = null;
    if (leitura?.motivo === "INSTAVEL") return { ...st, fase: "balancando", motivo: null };
    return { ...st, fase: "erro", motivo: leitura?.motivo || "INVALIDA", prato: null };
  }
  const prato = calcularPrato({ pesoBrutoKg: leitura.pesoKg, taraKg, precoKg });
  if (pratoSemComida(prato)) {
    // Vazia (zero) ou só o prato vazio: libera o lançamento automático do próximo prato.
    return { ...st, fase: "aguardando", viuVazia: true, retirar: false, iguais: 0, ultimoKg: null, prato: null, motivo: null };
  }
  if (!st.viuVazia) return { ...st, fase: st.retirar ? "retirar" : "ja_estava", prato, motivo: null };

  const mesmo = st.ultimoKg != null && Math.abs(st.ultimoKg - prato.pesoBrutoKg) <= TOLERANCIA_KG;
  const iguais = mesmo ? st.iguais + 1 : 1;
  const fase = iguais >= LEITURAS_PARA_CONFIRMAR ? "lancar" : "conferindo";
  return { ...st, fase, iguais, ultimoKg: prato.pesoBrutoKg, prato, motivo: null };
}
