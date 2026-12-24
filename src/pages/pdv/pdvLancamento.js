// Lançamento dos pagamentos no caixa: forma escolhida, valor digitado (em centavos, como texto)
// e a parcela que entra na conta. Nada aqui grava no banco: isso é no fechamento.

// Módulos do PDV
import { formatCurrency } from "./pdvHelpers";

const emTexto = (reais) => String(Math.round(reais * 100));
const idDaParcela = () => `pg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

/** Quanto ainda dá para lançar na forma atual: o que falta, e em pontos não mais que o saldo. */
export const tetoDoLancamento = ({ emPontos, restante, pontosDisponiveis }) =>
  (emPontos ? Math.min(restante, pontosDisponiveis) : restante);

/**
 * O que fica no campo depois de digitar. Só o dinheiro (`aceitaTroco`) pode passar do que falta;
 * nas demais formas o campo trava no teto.
 */
export function ajustarDigitado(digitado, { teto, aceitaTroco, emPontos }) {
  const digitos = String(digitado || "").replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 9);
  const passou = teto > 0 && Number(digitos || 0) / 100 > teto + 0.001;
  return passou && (!aceitaTroco || emPontos) ? emTexto(teto) : digitos;
}

/** Confere o lançamento e monta a parcela. Devolve `{ erro }` quando não pode. */
export function montarParcela({ conta, forma, restante, digitado, pontosDisponiveis, aceitaTroco, pontosPorReal }) {
  if (!conta) return { erro: "Selecione uma conta para registrar o pagamento." };
  if (!forma) return { erro: "Escolha a forma de pagamento." };
  if (restante <= 0.001) return { erro: "Conta já quitada. Feche a conta para concluir." };
  const valor = Number(digitado || 0) / 100;
  if (!(valor > 0)) return { erro: "Digite o valor a receber ou use o botão Valor total." };
  const emPontos = !!forma.pontos;
  if (emPontos && valor > pontosDisponiveis + 0.001) {
    return { erro: `Saldo em pontos cobre até ${formatCurrency(pontosDisponiveis)}.` };
  }
  const aplicado = aceitaTroco && !emPontos ? valor : Math.min(valor, tetoDoLancamento({ emPontos, restante, pontosDisponiveis }));
  const pontos = emPontos ? Math.round(aplicado * pontosPorReal) : 0;
  return {
    aplicado,
    pontos,
    falta: Math.max(0, restante - aplicado),
    parcela: {
      id: idDaParcela(),
      forma: forma.nome,
      formaId: emPontos ? null : (forma.id ?? null),
      pontos: emPontos,
      valor: aplicado,
      pontosQtd: pontos || undefined,
    },
  };
}

/** O aviso depois de lançar. */
export function avisoDoLancamento({ parcela, aplicado, pontos, falta }) {
  if (parcela.pontos) {
    const usado = `Pontos · ${formatCurrency(aplicado)} (${pontos} pts).`;
    return falta > 0 ? `${usado} Falta ${formatCurrency(falta)}.` : `${usado} Conta quitada — pontos serão baixados no fechamento.`;
  }
  const recebido = `${parcela.forma} · ${formatCurrency(aplicado)} recebido.`;
  return falta > 0 ? `${recebido} Falta ${formatCurrency(falta)}.` : `${recebido} Conta quitada.`;
}

export function acoesDeLancamento({
  conta, formaAtual, restante, digitado, pontosDisponiveis, aceitaTroco, pontosPorReal, telefone,
  setFormaSelecionada, setPainelMobile, setBufferEntrada, setPagamentosPorConta, notify, auditar,
  recusarValor = () => null,
}) {
  const emPontos = !!formaAtual?.pontos;
  const teto = () => tetoDoLancamento({ emPontos, restante, pontosDisponiveis });

  /** Ao trocar a forma o valor digitado é limpo; em Pontos ele já vem com o que o saldo cobre. */
  function selecionarForma(forma) {
    const cobertoPeloSaldo = forma?.pontos ? Math.min(restante, Math.max(0, pontosDisponiveis)) : 0;
    setFormaSelecionada(forma);
    setBufferEntrada(cobertoPeloSaldo > 0 ? emTexto(cobertoPeloSaldo) : "");
    setPainelMobile("pagamento");
  }

  const tecladoDefinir = (valor) => setBufferEntrada(ajustarDigitado(valor, { teto: teto(), aceitaTroco, emPontos }));

  /** Atalho para quem paga tudo de uma vez. */
  function lancarValorTotal() {
    if (teto() > 0) setBufferEntrada(emTexto(teto()));
  }

  function registrarPagamentoParcial() {
    const lancamento = montarParcela({ conta, forma: formaAtual, restante, digitado, pontosDisponiveis, aceitaTroco, pontosPorReal });
    const erro = lancamento.erro || recusarValor(lancamento.aplicado);
    if (erro) {
      notify("error", erro);
      return;
    }
    const { parcela, aplicado, pontos } = lancamento;
    setPagamentosPorConta((atual) => ({ ...atual, [conta.key]: [...(atual[conta.key] || []), parcela] }));
    setBufferEntrada(""); // a próxima parcela é digitada do começo
    if (parcela.pontos) auditar("pagamento_pontos", "comanda", null, { mesa: conta.mesa, valor: aplicado, pontos, telefone });
    notify("success", avisoDoLancamento(lancamento));
  }

  return { selecionarForma, tecladoDefinir, lancarValorTotal, registrarPagamentoParcial };
}
