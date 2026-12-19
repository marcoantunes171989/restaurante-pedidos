// Cupom no caixa: conferir enquanto digita, aplicar, remover e conferir de novo quando a conta muda.
// Quem decide se o cupom vale (canal, prazo, horário, mínimo, quantidade) é sempre o banco.

// Pacotes externos
import { useEffect } from "react";

// Módulos do PDV
import { formatCurrency } from "./pdvHelpers";
import { detalhesCupomUi } from "./pdvCupomValidacao";
import { semConta } from "./pdvAcoesMesa";

export const canalDaConta = (conta) => (conta?.externo ? "externo" : "interno");

const codigoLimpo = (codigo) => String(codigo || "").trim().toUpperCase();

/** O que a janela do cupom mostra quando o banco recusa. */
const recusa = (r) => ({ status: r?.status || "nao_encontrado", motivo: r?.motivo, minimoCompra: r?.minimoCompra });

export function useCupomDoCaixa({
  conta, cupom, total, validarCupom, notify,
  setCupomPorConta, setStatus, setProcessando, setBufferEntrada,
}) {
  const chave = conta?.key ?? null;
  const perguntar = (codigo) => validarCupom({ codigo, valorConta: total, canal: canalDaConta(conta) });

  // O desconto foi calculado sobre um total. Se a conta mudar (item, taxa, desconto), confere de novo para a
  // tela não mostrar um valor diferente do que o servidor vai cobrar.
  useEffect(() => {
    if (!cupom || !chave || cupom.base === total) return undefined;
    let vale = true; // resposta que chega depois de outra mudança é descartada
    perguntar(cupom.codigo)
      .then((resposta) => {
        if (!vale) return;
        if (!resposta?.ok) {
          setCupomPorConta(semConta(chave));
          setStatus(recusa(resposta));
          notify("error", resposta?.motivo || "O cupom não vale mais para esta conta e foi retirado.");
          return;
        }
        setCupomPorConta((atual) => (atual[chave]
          ? { ...atual, [chave]: { ...atual[chave], desconto: Number(resposta.desconto) || 0, base: total } }
          : atual));
      })
      .catch(() => {}); // sem rede fica como está; o servidor confere no fechamento
    return () => { vale = false; };
  }, [chave, cupom?.codigo, cupom?.base, total]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Cupom que fica guardado na conta depois que o banco aprovou. */
  const cupomAprovado = (resposta, digitado) => ({
    id: resposta.id,
    codigo: String(resposta.codigo || digitado).toUpperCase(),
    desconto: Number(resposta.desconto) || 0,
    restantes: resposta.restantes ?? null,
    base: total,
  });

  async function aplicarCupom(codigo, aoAplicar) {
    if (!conta) return;
    const digitado = codigoLimpo(codigo);
    if (!digitado) {
      setStatus({ status: "vazio" });
      return;
    }
    setProcessando(true);
    setStatus({ status: "validando" });
    try {
      const resposta = await perguntar(digitado);
      if (!resposta?.ok) {
        setStatus(recusa(resposta));
        notify("error", resposta?.motivo || "Cupom inválido.");
        return;
      }
      setCupomPorConta((atual) => ({ ...atual, [conta.key]: cupomAprovado(resposta, digitado) }));
      setStatus({ status: "valido", ...detalhesCupomUi(resposta) });
      setBufferEntrada("");
      aoAplicar?.();
      const sobra = resposta.restantes != null ? ` · ${resposta.restantes} restante(s)` : "";
      notify("success", `Cupom válido · −${formatCurrency(resposta.desconto)}${sobra}`);
    } finally {
      setProcessando(false);
    }
  }

  /** Enquanto digita: só mostra se vale, sem aplicar. A partir de 3 letras. */
  async function prevalidarCupomDigitado(codigo) {
    const digitado = codigoLimpo(codigo);
    if (digitado.length < 3) {
      setStatus({ status: digitado ? "digitando" : "vazio" });
      return;
    }
    setStatus({ status: "validando" });
    const resposta = await perguntar(digitado);
    setStatus(resposta?.ok ? { status: "valido", ...detalhesCupomUi(resposta) } : recusa(resposta));
  }

  function removerCupom() {
    if (!conta) return;
    setCupomPorConta(semConta(conta.key));
    setStatus({ status: "vazio" });
    setBufferEntrada("");
  }

  return { aplicarCupom, prevalidarCupomDigitado, removerCupom };
}
