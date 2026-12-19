// Agrupa os estados simples do caixa por assunto. Cada hook devolve os mesmos pares
// valor/setter que antes ficavam soltos em CashierPdv (os setters continuam estáveis).

// Pacotes externos
import { useState } from "react";

const STATUS_CUPOM_VAZIO = { status: "vazio" };

/** Mapas indexados pela chave da conta: o que foi lançado numa conta não vaza para outra. */
export function useMapasPorConta() {
  const pagamentos = useState({});
  const cupons = useState({});
  const ajustes = useState({});
  const bloqueios = useState({});
  const cancelados = useState({});
  return {
    pagamentosPorConta: pagamentos[0], setPagamentosPorConta: pagamentos[1],
    cupomPorConta: cupons[0], setCupomPorConta: cupons[1],
    ajustePorConta: ajustes[0], setAjustePorConta: ajustes[1],
    bloqueioProdutos: bloqueios[0], setBloqueioProdutos: bloqueios[1],
    itensCanceladosPorConta: cancelados[0], setItensCanceladosPorConta: cancelados[1],
  };
}

/** Campos digitados/escolhidos no painel de pagamento, mais o estado da legenda do cupom. */
export function useEntradaDePagamento() {
  const [cupomStatusUi, setCupomStatusUi] = useState(STATUS_CUPOM_VAZIO);
  const [cupomProcessando, setCupomProcessando] = useState(false);
  const [formaSelecionada, setFormaSelecionada] = useState(null);
  const [bufferEntrada, setBufferEntrada] = useState("");
  const [avisoCliente, setAvisoCliente] = useState(null);
  return {
    formaSelecionada, setFormaSelecionada,
    bufferEntrada, setBufferEntrada,
    cupomProcessando, setCupomProcessando,
    cupomStatusUi, setCupomStatusUi,
    avisoCliente, setAvisoCliente,
  };
}

/** "Pagar vários" (delivery): liga o modo e guarda os pedidos marcados. */
export function usePagarVarios() {
  const modo = useState(false);
  const marcados = useState([]);
  return {
    deliveryMultiAtivo: modo[0], setDeliveryMultiAtivo: modo[1],
    deliveryIdsSel: marcados[0], setDeliveryIdsSel: marcados[1],
  };
}

/** Autorização de supervisor por PIN: o que está pendente, o erro mostrado e o envio em curso. */
export function useAutorizacaoSupervisor() {
  const [autorizacaoPendente, setAutorizacaoPendente] = useState(null);
  const [autorizacaoErro, setAutorizacaoErro] = useState("");
  const [autorizacaoProcessando, setAutorizacaoProcessando] = useState(false);
  return {
    autorizacaoPendente, setAutorizacaoPendente,
    autorizacaoErro, setAutorizacaoErro,
    autorizacaoProcessando, setAutorizacaoProcessando,
  };
}

/** Janelas do fechamento do caixa: sangria, conferência cega e a fita do relatório. */
export function useJanelasDoCaixa() {
  const sangria = useState(false);
  const fechamento = useState(false);
  const fita = useState(null);
  return {
    sangriaModal: sangria[0], setSangriaModal: sangria[1],
    fechamentoModal: fechamento[0], setFechamentoModal: fechamento[1],
    fitaFechamentoModal: fita[0], setFitaFechamentoModal: fita[1],
  };
}
