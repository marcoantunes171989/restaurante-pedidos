import { PrimeButton, PrimeModal, CampoTexto } from "../components/Prime.jsx";
import { formatCurrency } from "../lib/formatCurrency.js";
import { hojeISO } from "../lib/periodos.js";

// Janela que pede a data da baixa de um fechamento de convênio (migration 267).
// `baixa` = { fechamento, data } ou null (janela fechada).
export function ModalBaixaFechamento({ baixa, aoAlterarBaixa, aoConfirmar, formatarData }) {
  if (!baixa) return null;
  const { fechamento, data } = baixa;
  const fechar = () => aoAlterarBaixa(null);
  const trocarData = (e) => {
    const novaData = e.target.value;
    aoAlterarBaixa((atual) => ({ ...atual, data: novaData }));
  };
  return (
    <PrimeModal titulo="Dar baixa no fechamento" onFechar={fechar} maxWidth="max-w-sm"
      footer={<>
        <PrimeButton variante="ghost" onClick={fechar}>Cancelar</PrimeButton>
        <PrimeButton onClick={aoConfirmar} disabled={!data}>Confirmar baixa</PrimeButton>
      </>}>
      <p className="mb-4 text-sm text-[var(--pp-text-muted)]">
        Confirma que a empresa pagou {formatCurrency(fechamento.valorTotal)} (período {formatarData(fechamento.periodoInicio)} a {formatarData(fechamento.periodoFim)}). Todos os títulos vinculados sobem como pagos na conta do cliente, na data abaixo.
      </p>
      <CampoTexto rotulo="Data da baixa *" type="date" value={data} onChange={trocarData} max={hojeISO()} />
    </PrimeModal>
  );
}
