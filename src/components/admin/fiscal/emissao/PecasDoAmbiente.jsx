// Peças da aba "Emissão" que existem em par (homologação e produção): o bloco de cada ambiente e a tabela de séries.

const TEXTO_MUDO = "text-[var(--pp-text-muted)]";

// Homologação em cinza neutro; produção com borda e fundo de atenção (mesmo tom do cartão "Ambiente de emissão").
const ESTILO_DO_AMBIENTE = {
  homologacao: { rotulo: "Homologação", bloco: "border-[var(--pp-border)] bg-[var(--pp-bg)]", selo: "bg-[#012E46]/10 text-[#012E46]" },
  producao: { rotulo: "Produção", bloco: "border-[#F5C2CD] bg-[#FDECEF]/40", selo: "bg-[#C81E4A]/10 text-[#C81E4A]" },
};

/** Um bloco por ambiente; qualquer valor diferente de "producao" é tratado como homologação. */
export function BlocoAmbiente({ ambiente, children, ...rest }) {
  const estilo = ESTILO_DO_AMBIENTE[ambiente === "producao" ? "producao" : "homologacao"];
  return (
    <div {...rest} className={`rounded-xl border p-3 sm:p-4 ${estilo.bloco}`}>
      <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${estilo.selo}`}>
        {estilo.rotulo}
      </span>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function LinhaDaSerie({ serie }) {
  return (
    <tr className="border-t border-[var(--pp-border)] text-[var(--pp-text-body)]">
      <td className="py-1.5">{serie.modelo === 65 ? "NFC-e" : "NF-e"}</td>
      <td className="tabular-nums">{serie.serie}</td>
      <td className="tabular-nums">{serie.proximoNumero}</td>
      <td>{serie.ativa ? "em uso" : "inativa"}</td>
    </tr>
  );
}

/** Tabela compacta de séries de UM ambiente (o ambiente já está implícito no BlocoAmbiente). */
export function TabelaSeries({ series }) {
  const semSeries = series.length === 0;
  if (semSeries) return <p className={`text-[12px] ${TEXTO_MUDO}`}>Nenhuma série cadastrada.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[260px] text-left text-[13px]">
        <thead>
          <tr className={`text-[11px] uppercase tracking-wide ${TEXTO_MUDO}`}>
            <th className="py-1.5">Documento</th><th>Série</th><th>Próximo nº</th><th>Situação</th>
          </tr>
        </thead>
        <tbody>
          {series.map((serie) => <LinhaDaSerie key={serie.id} serie={serie} />)}
        </tbody>
      </table>
    </div>
  );
}
