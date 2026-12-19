import { numeroFidelidade } from "../lib/fidelidade";

// Valores DIGITADOS ao vivo (antes de salvar) alimentam os textos-exemplo e a
// descrição de funcionamento do programa de fidelidade.
export function regraDigitadaAoVivo(valorPorPonto, pontosPorReal) {
  const reaisPorPonto = numeroFidelidade(valorPorPonto, 0); // R$ para ganhar 1 ponto
  const pontosPorRealDigitado = numeroFidelidade(pontosPorReal, 0); // pts que valem R$ 1,00
  const ativa = reaisPorPonto > 0 && pontosPorRealDigitado > 0;
  const pontosEmCem = ativa ? Math.floor(100 / reaisPorPonto) : 0;
  return {
    vppLive: reaisPorPonto,
    pprLive: pontosPorRealDigitado,
    regraLiveAtiva: ativa,
    ptsEmCem: pontosEmCem,
    creditoCem: ativa ? pontosEmCem / pontosPorRealDigitado : 0,
  };
}
