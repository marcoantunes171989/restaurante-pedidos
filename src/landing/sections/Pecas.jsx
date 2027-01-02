import { ChevronDown } from "lucide-react";

/** Seção com título e frase de apoio; `cinza` alterna o fundo. */
export function Secao({ id, titulo, desc, cinza = false, children }) {
  return (
    <section id={id} className={cinza ? "lp-secao lp-cinza" : "lp-secao"}>
      <div className="lp-faixa">
        {titulo && <h2>{titulo}</h2>}
        {desc && <p className="lp-apoio">{desc}</p>}
        {children}
      </div>
    </section>
  );
}

/** Pergunta ou grupo que abre e fecha ao toque. */
export function Abre({ id, titulo, aberto, onAlternar, className, children }) {
  return (
    <div className={className} data-aberto={aberto}>
      <button type="button" aria-expanded={aberto} aria-controls={id} onClick={onAlternar}>
        {titulo}
        <ChevronDown size={20} aria-hidden="true" />
      </button>
      <div id={id} className="lp-miolo">{children}</div>
    </div>
  );
}

/** Lista com marca de conferido. */
export function Lista({ itens, className = "" }) {
  return <ul className={`lp-lista ${className}`.trim()}>{itens.map((item) => <li key={item}>{item}</li>)}</ul>;
}
