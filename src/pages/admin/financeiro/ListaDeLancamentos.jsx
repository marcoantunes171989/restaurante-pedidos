/** Lista de lançamentos: tabela em telas largas e um cartão por conta no celular. */
import { Fragment } from "react";
import { textoDoVencimento } from "../../../lib/contas.js";
import { ehTituloDeConvenio } from "../../../lib/convenioControle.js";
import { textoDaSerie } from "../../../lib/serieDeContas.js";
import { useLarguraMinima } from "../../../lib/useDetalheAoLado.js";
import { dataLocal } from "../../../lib/periodos.js";
import { PrimeButton } from "../../../components/Prime.jsx";
import { formatCurrency } from "../../pdv/pdvHelpers.js";

const CORES_DA_SITUACAO = {
  pendente: "bg-[rgba(243,133,37,0.12)] text-[#012E46]",
  pago: "bg-[rgba(94,140,49,0.12)] text-[#3F6420]",
  cancelado: "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]",
};
const dia = (iso) => (iso ? dataLocal(iso).toLocaleDateString("pt-BR") : "—");
const contas = (n) => `${n} ${n === 1 ? "conta" : "contas"}`;

function Situacao({ l }) {
  return (
    <>
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${CORES_DA_SITUACAO[l.status] || CORES_DA_SITUACAO.pendente}`}>{l.status}</span>
      {l.status === "pago" && l.dataPagamento && <span className="mt-0.5 block whitespace-nowrap text-xs text-[var(--pp-text-muted)]">em {dia(l.dataPagamento)}</span>}
    </>
  );
}

function Vencimento({ l }) {
  const texto = textoDoVencimento(l);
  if (!texto) return null;
  return <span className={`block text-xs font-semibold ${texto.startsWith("Venceu") ? "text-[#C81E4A]" : "text-[var(--pp-text-muted)]"}`}>{texto}</span>;
}

function Valor({ l }) {
  return <span className={`whitespace-nowrap font-semibold tabular-nums ${l.tipo === "receita" ? "text-[#1F7A3D]" : "text-[#C81E4A]"}`}>{l.tipo === "receita" ? "+" : "−"} {formatCurrency(l.valor)}</span>;
}

function Selo({ titulo, children }) {
  return <span title={titulo} className="rounded-full border border-[rgba(1,46,70,0.25)] bg-[rgba(1,46,70,0.08)] px-2.5 py-1 text-xs font-semibold text-[#012E46]">{children}</span>;
}

function Acoes({ l, onBaixar, onEditar, onCancelar, toque = false }) {
  if (l.auto) return <Selo>venda automática</Selo>;
  if (l.documentoFiscalId) return <Selo titulo="Gerado pela nota fiscal; mudanças acontecem na nota (cancelamento)">nota fiscal</Selo>;
  if (ehTituloDeConvenio(l)) return <Selo titulo="Venda em convênio: faturar e dar baixa na tela Convênio">pelo Convênio</Selo>;
  if (l.status === "cancelado") return <span className="text-xs text-[var(--pp-text-muted)]">Não muda mais</span>;
  const medida = toque ? { className: "min-h-11 flex-1" } : { compacto: true };
  return (
    <span className={toque ? "flex w-full gap-2" : "inline-flex gap-1.5"}>
      {l.status === "pendente" && <PrimeButton variante="ghost" {...medida} onClick={() => onBaixar(l)}>Baixar</PrimeButton>}
      <PrimeButton variante="ghost" {...medida} onClick={() => onEditar(l)}>Editar</PrimeButton>
      <PrimeButton variante="danger" {...medida} onClick={() => onCancelar(l)}>Cancelar</PrimeButton>
    </span>
  );
}

const Serie = ({ l }) => (l.serieId ? <span className="mt-0.5 block text-xs text-[var(--pp-text-muted)]">{textoDaSerie(l)}</span> : null);
const Motivo = ({ l }) => (l.status === "cancelado" && l.motivoCancelamento ? <span className="mt-0.5 block text-xs text-[var(--pp-text-muted)]">Motivo: {l.motivoCancelamento}</span> : null);

/** `grupos`: [{ id, rotulo, linhas, total }]. Sem `rotulo`, o grupo sai sem título. */
export default function ListaDeLancamentos({ grupos, porVencimento = false, ...acoes }) {
 
  const larga = useLarguraMinima(768); // só uma versão é montada: com milhares de contas, as duas pesam
  if (!larga) {
    return (
      <div>
        {grupos.map((g) => (
          <section key={g.id} aria-label={g.rotulo || "Lançamentos"}>
            {g.rotulo && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-[var(--pp-border)] bg-[#F4F7F8] px-4 py-2">
                <h3 className={`text-sm font-semibold ${g.id === "vencidas" ? "text-[#C81E4A]" : "text-[#012E46]"}`}>{g.rotulo}</h3>
                <p className="text-xs text-[var(--pp-text-muted)]">{contas(g.linhas.length)} · <b className="tabular-nums text-[var(--pp-text)]">{formatCurrency(g.total)}</b></p>
              </div>
            )}
            <ul>
              {g.linhas.map((l) => (
                <li key={l.id} data-testid="lancamento" className="border-b border-[var(--pp-border)] p-4 last:border-b-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-words font-semibold text-[var(--pp-text)]">{l.descricao}</p>
                    <Valor l={l} />
                  </div>
                  <div className="mt-1 flex items-start justify-between gap-3">
                    <div className="min-w-0 text-xs text-[var(--pp-text-muted)]">
                      <p>{porVencimento ? (l.vencimento ? `Vencimento ${dia(l.vencimento)}` : "Sem vencimento") : dia(l.data)}{l.categoria ? ` · ${l.categoria}` : ""}</p>
                      <Vencimento l={l} />
                      <Serie l={l} />
                      <Motivo l={l} />
                    </div>
                    <div className="shrink-0 text-right"><Situacao l={l} /></div>
                  </div>
                  <div className="mt-3"><Acoes l={l} toque {...acoes} /></div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }
  return (
      <div className="overflow-x-auto">
        <table className="pp-tabela min-w-[720px]">
          <thead><tr>
            <th>{porVencimento ? "Vencimento" : "Data"}</th><th>Descrição</th><th>Categoria</th><th className="text-right">Valor</th><th>Status</th><th className="text-right">Ações</th>
          </tr></thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.id}>
                {g.rotulo && (
                  <tr className="bg-[#F4F7F8]">
                    <th scope="rowgroup" colSpan={3} className={g.id === "vencidas" ? "text-[#C81E4A]" : "text-[#012E46]"}>{g.rotulo}</th>
                    <td colSpan={3} className="whitespace-nowrap text-right text-xs text-[var(--pp-text-muted)]">{contas(g.linhas.length)} · <b className="tabular-nums text-[var(--pp-text)]">{formatCurrency(g.total)}</b></td>
                  </tr>
                )}
                {g.linhas.map((l) => (
                  <tr key={l.id} data-testid="lancamento">
                    <td className="whitespace-nowrap text-[var(--pp-text-body)]">{dia(porVencimento ? l.vencimento : l.data)}<Vencimento l={l} /></td>
                    <td>
                      <span className="font-semibold text-[var(--pp-text)]">{l.descricao}</span>
                      {!porVencimento && <span className={`ml-2 rounded-full px-1.5 py-0.5 text-xs font-semibold ${l.tipo === "receita" ? "bg-[rgba(94,140,49,0.12)] text-[#3F6420]" : "bg-[rgba(1,46,70,0.06)] text-[var(--pp-text-muted)]"}`}>{l.tipo}</span>}
                      <Serie l={l} />
                      <Motivo l={l} />
                    </td>
                    <td className="text-[var(--pp-text-muted)]">{l.categoria || "—"}</td>
                    <td className="text-right"><Valor l={l} /></td>
                    <td><Situacao l={l} /></td>
                    <td className="whitespace-nowrap text-right"><Acoes l={l} {...acoes} /></td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
  );
}
