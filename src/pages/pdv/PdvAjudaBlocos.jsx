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

const BOLINHA_NUMERADA = "grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--pp-primary-soft)] text-[10px] font-semibold text-[#012E46]";
const BOLINHA_SIMPLES = "mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pp-primary)]";

function Itens({ titulo, itens, numerados }) {
  const Lista = numerados ? "ol" : "ul";
  const marcador = (posicao) =>
    numerados
      ? <span className={BOLINHA_NUMERADA}>{posicao + 1}</span>
      : <span className={BOLINHA_SIMPLES} />;
  return (
    <div>
      {titulo && <p className={rotuloDeBloco}>{titulo}</p>}
      <Lista className="space-y-1.5">
        {itens.map((item, posicao) => (
          <li key={item} className="flex gap-2">
            {marcador(posicao)}
            <span className={textoCorrido}>{item}</span>
          </li>
        ))}
      </Lista>
    </div>
  );
}

const CELULA_PRIMEIRA = "font-semibold text-[var(--pp-text)]";
const CELULA_COMUM = "text-[var(--pp-text-body)]";

function Tabela({ cabecalho, linhas }) {
  const titulos = cabecalho.map((coluna) => (
    <th key={coluna} className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{coluna}</th>
  ));
  const corpo = linhas.map((linha) => (
    <tr key={linha.join("|")} className="border-t border-[var(--pp-border)] align-top">
      {linha.map((celula, coluna) => (
        <td key={coluna} className={`px-3 py-2 text-[12px] leading-snug ${coluna === 0 ? CELULA_PRIMEIRA : CELULA_COMUM}`}>{celula}</td>
      ))}
    </tr>
  ));
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--pp-border)]">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-[var(--pp-bg)]">{titulos}</tr>
        </thead>
        <tbody>{corpo}</tbody>
      </table>
    </div>
  );
}

function Destaque({ tipo, titulo, texto }) {
  const { Icone, fundo, tinta } = CAIXAS[tipo];
  const moldura = `flex gap-2 rounded-xl border px-3 py-2.5 ${fundo}`;
  return (
    <div className={moldura}>
      <Icone size={16} aria-hidden="true" className={`mt-0.5 shrink-0 ${tinta}`} />
      <div className="min-w-0">
        {titulo && <p className={`text-[12px] font-semibold ${tinta}`}>{titulo}</p>}
        <p className={textoCorrido}>{texto}</p>
      </div>
    </div>
  );
}
