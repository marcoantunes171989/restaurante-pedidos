// Peças da aba "Emissão" que existem em par (homologação e produção): o bloco de cada ambiente e a tabela de séries.

const TEXTO_MUDO = "text-[var(--pp-text-muted)]";

// A produção tem borda e título próprios, para ninguém gravar no ambiente errado.
const ESTILO_DO_AMBIENTE = {
  homologacao: { rotulo: "Homologação", apoio: "teste, sem valor fiscal", bloco: "border-[var(--pp-border)]" },
  producao: { rotulo: "Produção", apoio: "com valor fiscal", bloco: "border-[#012E46]" },
};

/** Um bloco por ambiente; qualquer valor diferente de "producao" é tratado como homologação. */
export function BlocoAmbiente({ ambiente, children, ...rest }) {
  const estilo = ESTILO_DO_AMBIENTE[ambiente === "producao" ? "producao" : "homologacao"];
  return (
    <div {...rest} className={`rounded-xl border bg-white p-4 ${estilo.bloco}`}>
      <p className="text-sm font-semibold text-[#012E46]">{estilo.rotulo}<span className="font-normal text-[var(--pp-text-muted)]">, {estilo.apoio}</span></p>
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
  if (semSeries) return <p className={`text-xs ${TEXTO_MUDO}`}>Nenhuma série cadastrada.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[260px] text-left text-[13px]">
        <thead>
          <tr className={`text-xs uppercase tracking-wide ${TEXTO_MUDO}`}>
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
