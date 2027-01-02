// Selo de status financeiro do Caixa (tema claro). Tem vocabulário próprio
// (aguardando / em_aberto / pago), diferente do fluxo de produção de
// OrderStatusBadge.jsx: aguardando = âmbar, em aberto = azul, pago = verde.
const ESTILO_POR_CATEGORIA = {
  aguardando: { rotulo: "Aguardando", fundo: "bg-[var(--pp-warning-soft)]", texto: "text-[var(--pp-warning-text)]" },
  em_aberto: { rotulo: "Em aberto", fundo: "bg-[var(--pp-petroleo-soft)]", texto: "text-[var(--pp-petroleo)]" },
  pago: { rotulo: "Pago", fundo: "bg-[var(--pp-success-soft)]", texto: "text-[var(--pp-success-text)]" },
};

function AccountStatusBadge({ categoria }) {
  const estilo = ESTILO_POR_CATEGORIA[categoria] || ESTILO_POR_CATEGORIA.aguardando;
  const { rotulo, fundo, texto } = estilo;
  return (
    <span className={`inline-flex shrink-0 items-center rounded-lg px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${fundo} ${texto}`}>
      {rotulo}
    </span>
  );
}

export default AccountStatusBadge;
