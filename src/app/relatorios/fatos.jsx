// Blocos "rótulo pequeno + valor" usados nos painéis de detalhe dos relatórios.

// Grade de cartões [rótulo, valor]. `fundo` troca o tom do cartão e
// `valorComDica` repete o valor como dica (title) quando o texto é cortado.
export function GradeDeFatos({ fatos, grade = "grid grid-cols-2 gap-2.5", fundo = "bg-white", valorComDica = true }) {
  return (
    <div className={grade}>
      {fatos.map(([rotulo, valor]) => (
        <div key={rotulo} className={`rounded-xl border border-[var(--pp-border)] ${fundo} p-3`}>
          <p className="text-[9px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{rotulo}</p>
          <p className="mt-0.5 truncate text-sm font-semibold text-[var(--pp-text)]" title={valorComDica ? valor : undefined}>{valor}</p>
        </div>
      ))}
    </div>
  );
}

// Título de seção em caixa alta dentro de um painel.
export function TituloDeSecao({ children }) {
  return <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{children}</p>;
}

// Nota explicativa curta abaixo de uma seção.
export function NotaDeRodape({ children }) {
  return <p className="mt-1.5 text-[10px] text-[var(--pp-text-muted)]">{children}</p>;
}
