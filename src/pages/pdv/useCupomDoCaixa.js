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
      .then((r) => {
        if (!vale) return;
        if (r?.ok) {
          setCupomPorConta((atual) => (atual[chave]
            ? { ...atual, [chave]: { ...atual[chave], desconto: Number(r.desconto) || 0, base: total } }
            : atual));
          return;
        }
        setCupomPorConta(semConta(chave));
        setStatus(recusa(r));
        notify("error", r?.motivo || "O cupom não vale mais para esta conta e foi retirado.");
      })
      .catch(() => {}); // sem rede fica como está; o servidor confere no fechamento
    return () => { vale = false; };
  }, [chave, cupom?.codigo, cupom?.base, total]); // eslint-disable-line react-hooks/exhaustive-deps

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
      const r = await perguntar(digitado);
      if (!r?.ok) {
        setStatus(recusa(r));
        notify("error", r?.motivo || "Cupom inválido.");
        return;
      }
      const aplicado = {
        id: r.id,
        codigo: String(r.codigo || digitado).toUpperCase(),
        desconto: Number(r.desconto) || 0,
        restantes: r.restantes ?? null,
        base: total,
      };
      setCupomPorConta((atual) => ({ ...atual, [conta.key]: aplicado }));
      setStatus({ status: "valido", ...detalhesCupomUi(r) });
      setBufferEntrada("");
      aoAplicar?.();
      const sobra = r.restantes != null ? ` · ${r.restantes} restante(s)` : "";
      notify("success", `Cupom válido · −${formatCurrency(r.desconto)}${sobra}`);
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
    const r = await perguntar(digitado);
    setStatus(r?.ok ? { status: "valido", ...detalhesCupomUi(r) } : recusa(r));
  }

  function removerCupom() {
    if (!conta) return;
    setCupomPorConta(semConta(conta.key));
    setStatus({ status: "vazio" });
    setBufferEntrada("");
  }

  return { aplicarCupom, prevalidarCupomDigitado, removerCupom };
}
