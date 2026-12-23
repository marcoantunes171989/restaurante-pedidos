// ════════════════════════════════════════════════════════════
//  Estrutura da tela Configurações: grupos com título e, dentro deles, uma linha por parâmetro.
//  No computador a explicação fica à esquerda e os controles à direita; em telas menores, um abaixo do outro.
// ════════════════════════════════════════════════════════════

export function GrupoConfig({ titulo, children }) {
  return (
    <div className="space-y-2">
      <h2 className="px-1 text-sm font-semibold text-[#012E46]">{titulo}</h2>
      <div className="divide-y divide-[var(--pp-border)] rounded-2xl border border-[var(--pp-border)] bg-white">{children}</div>
    </div>
  );
}

export function LinhaConfig({ titulo, descricao = null, testid, children }) {
  return (
    <section data-testid={testid} className="grid gap-3 p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8 sm:p-5">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</h3>
        {descricao && <p className="mt-1 text-[13px] leading-5 text-[var(--pp-text-muted)]">{descricao}</p>}
      </div>
      <div className="min-w-0 space-y-3">{children}</div>
    </section>
  );
}
