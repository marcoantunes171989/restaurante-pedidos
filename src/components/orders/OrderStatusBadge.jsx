// Selo da etapa do pedido (tema claro): Novo / Em preparo / Pronto. Segue a
// semântica de cor da Central Operacional (info = recebido, warning = em
// preparo, success = pronto; docs/design-tokens.md) e diz o status por
// palavra, nunca só por cor.
const ESTILO_POR_ETAPA = {
  novo: { rotulo: "Novo", fundo: "bg-[var(--pp-petroleo-soft)]", texto: "text-[var(--pp-petroleo)]" },
  preparo: { rotulo: "Em preparo", fundo: "bg-[var(--pp-warning-soft)]", texto: "text-[var(--pp-warning-text)]" },
  pronto: { rotulo: "Pronto", fundo: "bg-[var(--pp-success-soft)]", texto: "text-[var(--pp-success-text)]" },
};

export default function OrderStatusBadge({ variante }) {
  const estilo = ESTILO_POR_ETAPA[variante] || ESTILO_POR_ETAPA.novo;
  const { rotulo, fundo, texto } = estilo;
  return (
    <span className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${fundo} ${texto}`}>
      {rotulo}
    </span>
  );
}
