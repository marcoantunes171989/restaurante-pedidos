// ════════════════════════════════════════════════════════════
//  Estrutura da tela Configurações: grupos com título e, dentro deles, uma linha por parâmetro.
//  No computador a explicação fica à esquerda e os controles à direita; em telas menores, um abaixo do outro.
// ════════════════════════════════════════════════════════════

export function GrupoConfig({ titulo, children }) {
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold text-[#012E46]">{titulo}</h2>
      <div className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white">{children}</div>
    </div>
  );
}

/** `detalhe`: explicação longa, recolhida em "Saiba mais". */
export function LinhaConfig({ titulo, descricao = null, detalhe = null, testid, children }) {
  return (
    <section data-testid={testid} className="grid gap-3 px-4 py-3.5 lg:grid-cols-2 lg:gap-8">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</h3>
        {descricao && <p className="mt-1 text-[13px] leading-5 text-[var(--pp-text-muted)]">{descricao}</p>}
        {detalhe && (
          <details className="text-[13px] leading-5 text-[var(--pp-text-muted)]">
            <summary className="w-fit cursor-pointer py-1 font-semibold text-[#012E46]">Saiba mais</summary>
            <p>{detalhe}</p>
          </details>
        )}
      </div>
      <div className="min-w-0 space-y-3">{children}</div>
    </section>
  );
}
