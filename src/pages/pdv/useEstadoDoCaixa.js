// Agrupa os estados simples do caixa por assunto. Cada hook devolve os mesmos pares
// valor/setter que antes ficavam soltos em CashierPdv (os setters continuam estáveis).

// Pacotes externos
import { useState } from "react";

const STATUS_CUPOM_VAZIO = { status: "vazio" };

/** Mapas indexados pela chave da conta: o que foi lançado numa conta não vaza para outra. */
export function useMapasPorConta() {
  const [pagamentosPorConta, setPagamentosPorConta] = useState({});
  const [cupomPorConta, setCupomPorConta] = useState({});
  const [ajustePorConta, setAjustePorConta] = useState({});
  const [bloqueioProdutos, setBloqueioProdutos] = useState({});
  const [itensCanceladosPorConta, setItensCanceladosPorConta] = useState({});
  return {
    pagamentosPorConta, setPagamentosPorConta,
    cupomPorConta, setCupomPorConta,
    ajustePorConta, setAjustePorConta,
    bloqueioProdutos, setBloqueioProdutos,
    itensCanceladosPorConta, setItensCanceladosPorConta,
  };
}

/** Campos digitados/escolhidos no painel de pagamento, mais o estado da legenda do cupom. */
export function useEntradaDePagamento() {
  const [formaSelecionada, setFormaSelecionada] = useState(null);
  const [bufferEntrada, setBufferEntrada] = useState("");
  const [cupomProcessando, setCupomProcessando] = useState(false);
  const [cupomStatusUi, setCupomStatusUi] = useState(STATUS_CUPOM_VAZIO);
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
  const [deliveryMultiAtivo, setDeliveryMultiAtivo] = useState(false);
  const [deliveryIdsSel, setDeliveryIdsSel] = useState([]);
  return { deliveryMultiAtivo, setDeliveryMultiAtivo, deliveryIdsSel, setDeliveryIdsSel };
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
  const [sangriaModal, setSangriaModal] = useState(false);
  const [fechamentoModal, setFechamentoModal] = useState(false);
  const [fitaFechamentoModal, setFitaFechamentoModal] = useState(null);
  return {
    sangriaModal, setSangriaModal,
    fechamentoModal, setFechamentoModal,
    fitaFechamentoModal, setFitaFechamentoModal,
  };
}
