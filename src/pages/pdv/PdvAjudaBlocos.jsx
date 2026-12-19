// Peças de conteúdo da Central de Ajuda do PDV: parágrafo, lista, passos, tabela e caixas de aviso/dica.
import { Lightbulb, TriangleAlert } from "lucide-react";

export const textoCorrido = "text-[13px] leading-relaxed text-[var(--pp-text-body)]";
const rotuloDeBloco = "mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";

const CAIXAS = {
  aviso: { Icone: TriangleAlert, fundo: "border-[#F5DFA3] bg-[#FFFBEB]", tinta: "text-[#012E46]" },
  dica: { Icone: Lightbulb, fundo: "border-[#BFE3CB] bg-[#F2FBF5]", tinta: "text-[#1F7A3D]" },
};

/** Desenha um bloco do manual conforme o seu `tipo`; tipo desconhecido não aparece. */
export function BlocoDeAjuda({ bloco }) {
  switch (bloco.tipo) {
    case "p":
      return <p className={textoCorrido}>{bloco.texto}</p>;
    case "lista":
    case "passos":
      return <Itens titulo={bloco.titulo} itens={bloco.itens} numerados={bloco.tipo === "passos"} />;
    case "tabela":
      return <Tabela cabecalho={bloco.cabecalho} linhas={bloco.linhas} />;
    case "aviso":
    case "dica":
      return <Destaque tipo={bloco.tipo} titulo={bloco.titulo} texto={bloco.texto} />;
    default:
      return null;
  }
}

function Itens({ titulo, itens, numerados }) {
  const Lista = numerados ? "ol" : "ul";
  return (
    <div>
      {titulo && <p className={rotuloDeBloco}>{titulo}</p>}
      <Lista className="space-y-1.5">
        {itens.map((item, i) => (
          <li key={item} className="flex gap-2">
            {numerados ? (
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--pp-primary-soft)] text-[10px] font-semibold text-[#012E46]">{i + 1}</span>
            ) : (
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pp-primary)]" />
            )}
            <span className={textoCorrido}>{item}</span>
          </li>
        ))}
      </Lista>
    </div>
  );
}

function Tabela({ cabecalho, linhas }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--pp-border)]">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-[var(--pp-bg)]">
            {cabecalho.map((coluna) => (
              <th key={coluna} className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{coluna}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha) => (
            <tr key={linha.join("|")} className="border-t border-[var(--pp-border)] align-top">
              {linha.map((celula, coluna) => (
                <td key={coluna} className={`px-3 py-2 text-[12px] leading-snug ${coluna === 0 ? "font-semibold text-[var(--pp-text)]" : "text-[var(--pp-text-body)]"}`}>
                  {celula}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Destaque({ tipo, titulo, texto }) {
  const { Icone, fundo, tinta } = CAIXAS[tipo];
  return (
    <div className={`flex gap-2 rounded-xl border px-3 py-2.5 ${fundo}`}>
      <Icone size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${tinta}`} />
      <div className="min-w-0">
        {titulo && <p className={`text-[12px] font-semibold ${tinta}`}>{titulo}</p>}
        <p className={textoCorrido}>{texto}</p>
      </div>
    </div>
  );
}
