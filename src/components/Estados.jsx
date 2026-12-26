// Estados de tela em um só lugar: vazio e carregando em texto. O esqueleto
// (Carregando) e o erro com "Tentar novamente" (AvisoErro) ficam em
// graficos/Graficos.jsx, junto do Dashboard e dos Relatórios.

/**
 * Estado vazio: diz o que aconteceu e, em `dica`, o próximo passo.
 * `compacto`: dentro de cartão, coluna ou lista curta.
 */
export function EmptyState({
  icone = null,
  titulo = "Nenhuma informação encontrada para este período.",
  dica = "Altere os filtros ou aguarde novas movimentações.",
  acao = null,
  compacto = false,
  className = "",
  ...rest
}) {
  return (
    <div {...rest} className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--pp-border)] px-4 text-center ${compacto ? "py-4" : "py-10"} ${className}`}>
      {icone && (
        <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46] [&>svg]:h-6 [&>svg]:w-6" aria-hidden="true">{icone}</span>
      )}
      <p className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</p>
      {dica && <p className="max-w-sm text-xs leading-5 text-[var(--pp-text-muted)]">{dica}</p>}
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  );
}

/** Espera curta, com giro e texto. */
export function CarregandoTexto({ rotulo = "Carregando…", className = "" }) {
  return (
    <div role="status" className={`flex w-full items-center justify-center gap-2.5 p-4 text-sm text-[var(--pp-text-muted)] ${className}`}>
      <span aria-hidden="true" className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-[#012E46]/15 border-t-[#012E46]" />
      {rotulo}
    </div>
  );
}
