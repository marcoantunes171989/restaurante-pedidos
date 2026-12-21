import { trechosDestacados } from "../../../../lib/fiscal/xmlNota";
import { CLASSE_LISTA_ROLAVEL, FORMAS_DE_EXIBIR, LIMITE_DE_LINHAS_DO_TEXTO } from "./apoioDoXml";


/** Texto com o trecho pesquisado marcado em destaque. */
function TextoMarcado({ texto, termo }) {
  return (
    <>
      {trechosDestacados(texto, termo).map((trecho, i) => (
        trecho.achou
          ? <mark key={i} className="rounded bg-[#FDE9C8] px-0.5 text-inherit">{trecho.texto}</mark>
          : <span key={i}>{trecho.texto}</span>
      ))}
    </>
  );
}

export function TagsEncontradas({ linhas, termo }) {
  return (
    <ul className={CLASSE_LISTA_ROLAVEL} data-testid="xml-linhas">
      {linhas.map((linha) => (
        <li key={linha.id} className="border-b border-[var(--pp-border)] px-2 py-1 text-[12px] last:border-b-0">
          <span className="block break-all text-[11px] text-[var(--pp-text-muted)]"><TextoMarcado texto={linha.caminho} termo={termo} /></span>
          {linha.valor && <span className="block break-all font-semibold text-[var(--pp-text)]"><TextoMarcado texto={linha.valor} termo={termo} /></span>}
          {linha.atributos && <span className="block break-all text-[11px] text-[var(--pp-text-muted)]">{linha.atributos}</span>}
        </li>
      ))}
      {linhas.length === 0 && <li className="px-2 py-2 text-[12px] text-[var(--pp-text-muted)]">Nenhuma tag encontrada para essa pesquisa.</li>}
    </ul>
  );
}

export function XmlIndentado({ linhas, termo }) {
  const bloco = (
    <pre className="mt-1 max-h-[340px] overflow-auto whitespace-pre rounded-lg border border-[var(--pp-border)] bg-white p-2 text-[11px] leading-snug text-[var(--pp-text)]" data-testid="xml-texto">
      {linhas.slice(0, LIMITE_DE_LINHAS_DO_TEXTO).map((linha, i) => <span key={i} className="block"><TextoMarcado texto={linha} termo={termo} /></span>)}
    </pre>
  );
  return bloco;
}

export function EscolhaDeExibicao({ modo, onEscolher }) {
  const grupoDeBotoes = (
    <div className="inline-flex overflow-hidden rounded-xl border border-[var(--pp-border)]" role="group" aria-label="Forma de exibição">
      {FORMAS_DE_EXIBIR.map(([id, rotulo]) => (
        <button key={id} type="button" aria-pressed={modo === id} onClick={() => onEscolher(id)} className={`px-3 py-1.5 text-[12px] font-semibold ${modo === id ? "bg-[#012E46] text-white" : "bg-white text-[var(--pp-text-body)]"}`}>{rotulo}</button>
      ))}
    </div>
  );
  return grupoDeBotoes;
}
