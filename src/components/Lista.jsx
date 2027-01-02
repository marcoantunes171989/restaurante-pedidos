// Peças das telas de lista e cadastro do painel: barra com busca e filtro, lista em
// linhas e ações da linha. A quantidade de cada situação aparece só no filtro.
import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { CAMPO_LABEL_CLS, CAMPO_SELECT_CLS, PrimeButton } from "./Prime.jsx";
import { IconBusca } from "./PrimeIcons";

const juntarClasses = (...partes) => partes.filter(Boolean).join(" ");
const FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#012E46]";

/** Uma borda externa e uma linha entre os itens, sem cartão dentro de cartão. */
export const CLASSE_LISTA = "overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white [&>*+*]:border-t [&>*+*]:border-[var(--pp-border)]";
/** Linha da lista: no celular as ações descem; no computador ficam à direita. */
export const CLASSE_LINHA = "flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5";

export function BarraDaLista({ children }) {
  return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}

export function CampoBusca({ rotulo, placeholder, valor, onMudar }) {
  return (
    <div className="relative min-w-0 flex-[1_1_260px]">
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
      <input value={valor} onChange={(e) => onMudar(e.target.value)} aria-label={rotulo} placeholder={placeholder}
        className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-11 pr-20 text-sm text-[var(--pp-text)] outline-none transition placeholder:text-[var(--pp-text-muted)] focus:border-[#012E46]" />
      {valor && (
        <button type="button" onClick={() => onMudar("")}
          className={juntarClasses("pp-controle-livre absolute right-1 top-1/2 min-h-9 -translate-y-1/2 rounded-lg px-2.5 text-[13px] font-semibold text-[#012E46]", FOCO)}>Limpar</button>
      )}
    </div>
  );
}

/** Grupo das ações da linha. No celular desce e alinha com o texto. */
export function AcoesDaLinha({ children, className = "" }) {
  return <div className={juntarClasses("-ml-2.5 flex flex-wrap items-center gap-1 sm:ml-0", className)}>{children}</div>;
}

const MAX_BOTOES_NO_CELULAR = 5; // acima disso, no celular vira uma lista de seleção

/** Filtro de situação com a quantidade ao lado do nome. opcoes: [id, nome, quantidade]. */
export function FiltroContado({ rotulo = "Situação", opcoes, valor, onMudar, prefixoDeTeste = null }) {
  const muitas = opcoes.length > MAX_BOTOES_NO_CELULAR;
  const botoes = (
    <div role="group" aria-label={rotulo} className={juntarClasses("w-full gap-1 rounded-xl border border-[var(--pp-border)] bg-white p-1 sm:flex sm:w-fit sm:flex-wrap", muitas ? "hidden" : opcoes.length === 4 ? "grid grid-cols-2" : "flex flex-wrap")}>
      {opcoes.map(([id, nome, quantidade]) => (
        <button key={id} type="button" aria-pressed={valor === id} onClick={() => onMudar(id)} data-testid={prefixoDeTeste ? `${prefixoDeTeste}${id}` : undefined}
          className={juntarClasses(
            !muitas && opcoes.length === 4 && "max-sm:whitespace-normal",
            "pp-controle-livre min-h-11 grow whitespace-nowrap rounded-lg px-2 sm:grow-0 text-[13px] font-semibold transition sm:min-h-[34px] sm:px-3",
            FOCO,
            valor === id ? "bg-[#012E46] text-white" : "text-[var(--pp-text)] hover:bg-[rgba(1,46,70,0.06)]"
          )}>
          {nome}{quantidade != null && <span className="ml-1.5 font-normal tabular-nums">{quantidade}</span>}
        </button>
      ))}
    </div>
  );
  if (!muitas) return botoes;
  return (
    <>
      <select aria-label={rotulo} value={valor} onChange={(e) => onMudar(e.target.value)} className={`${CAMPO_SELECT_CLS} sm:hidden`}>
        {opcoes.map(([id, nome, quantidade]) => <option key={id} value={id}>{quantidade != null ? `${nome} (${quantidade})` : nome}</option>)}
      </select>
      {botoes}
    </>
  );
}

const PONTO = {
  ok: "bg-[var(--pp-success)]",
  destaque: "bg-[var(--pp-laranja)]",
  erro: "bg-[var(--pp-danger)]",
  acao: "bg-[#012E46]",
  neutro: "border-2 border-[var(--pp-text-muted)] bg-white",
};

/** Situação do item: ponto de cor e palavra. */
export function Situacao({ tom = "neutro", children }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 text-[13px] text-[var(--pp-text)]">
      <span className={juntarClasses("h-2 w-2 shrink-0 rounded-full", PONTO[tom])} aria-hidden="true" />{children}
    </span>
  );
}

/** Ação em texto dentro da linha. Com nomes repetidos na lista, informe `aria-label`. */
export function AcaoDaLinha({ perigo = false, className = "", children, ...rest }) {
  return (
    <button type="button" {...rest}
      className={juntarClasses(
        "pp-controle-livre inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-9",
        FOCO,
        perigo ? "text-[var(--pp-danger)] hover:bg-[rgba(220,38,38,0.06)]" : "text-[#012E46] hover:bg-[rgba(1,46,70,0.06)]",
        className
      )}>
      {children}
    </button>
  );
}

export function SemResultado({ children }) {
  return <p className="px-4 py-8 text-center text-sm text-[var(--pp-text-muted)]">{children}</p>;
}

/**
 * Filtros usados de vez em quando: ficam atrás do botão "Filtros", com a contagem dos
 * ativos. campos: [{ rotulo, valor, padrao, onMudar, opcoes: [id, nome] }].
 */
export function MaisFiltros({ campos, onLimpar }) {
  const [aberto, setAberto] = useState(false);
  const ativos = campos.filter((c) => c.valor !== c.padrao).length;
  return (
    <>
      <PrimeButton variante="ghost" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Filtros{ativos > 0 && ` (${ativos})`}
      </PrimeButton>
      {aberto && (
        <div className="grid w-full items-end gap-3 rounded-xl border border-[var(--pp-border)] bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
          {campos.map((c) => (
            <label key={c.rotulo} className="min-w-0">
              <span className={CAMPO_LABEL_CLS}>{c.rotulo}</span>
              <select value={c.valor} onChange={(e) => c.onMudar(e.target.value)} className={CAMPO_SELECT_CLS}>
                {c.opcoes.map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
              </select>
            </label>
          ))}
          {ativos > 0 && <AcaoDaLinha onClick={onLimpar} className="justify-self-start">Limpar filtros</AcaoDaLinha>}
        </div>
      )}
    </>
  );
}

/** Números da tela em uma faixa só, sem um cartão para cada. itens: { rotulo, valor, cor, apoio, corDoApoio }. */
export function Numeros({ rotulo, itens }) {
  return (
    <dl aria-label={rotulo} className="flex flex-wrap gap-x-10 gap-y-4 rounded-xl border border-[var(--pp-border)] bg-white px-5 py-4">
      {itens.map((n) => (
        <div key={n.rotulo} className="min-w-[8rem] flex-1">
          <dt className="text-[13px] text-[var(--pp-text-muted)]">{n.rotulo}</dt>
          <dd className={juntarClasses("mt-0.5 whitespace-nowrap text-xl font-semibold tabular-nums sm:text-2xl", !n.cor && "text-[#012E46]")} style={n.cor ? { color: n.cor } : undefined}>{n.valor}</dd>
          {n.apoio && <dd className="mt-0.5 text-[13px] text-[var(--pp-text-muted)]" style={n.corDoApoio ? { color: n.corDoApoio } : undefined}>{n.apoio}</dd>}
        </div>
      ))}
    </dl>
  );
}
