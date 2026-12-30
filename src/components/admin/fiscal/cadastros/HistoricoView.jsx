import { useMemo, useState } from "react";
import { EmptyState } from "../../../Prime";
import { AcaoDaLinha, AcoesDaLinha, CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../../Lista.jsx";
import { CabecalhoDaLista } from "./BarrasDeLista.jsx";
import Paginacao from "../../../Paginacao.jsx";
import Confirmacao from "../../Confirmacao.jsx";

// ── Histórico das atualizações em lote (com reversão) ───────
const CAMPO_LISTA = { ncmId: "ncm", cfopId: "cfop", cestId: "cest", pisId: "pis", cofinsId: "cofins", ipiId: "ipi" };

const CAMPO_ROT = { ncmId: "NCM", cfopId: "CFOP", cestId: "CEST", pisId: "PIS", cofinsId: "COFINS", ipiId: "IPI", lojaFiscalRegraId: "Parâmetro fiscal" };

export default function FiscalHistoricoView({ loteLog = [], listas = {}, reverter, prever = null }) {
  const [pag, setPag] = useState(1);
  const [aberto, setAberto] = useState(null); // loteId expandido
  const [pergunta, setPergunta] = useState(null); // { logs, conflitos }
  const [conferindo, setConferindo] = useState(false);
  const POR = 8;
  // Antes de reverter, confere no banco se algum produto mudou depois do lote: havendo conflito, só mostra; não reverte.
  async function pedirReversao(logs) {
    if (conferindo) return;
    setConferindo(true);
    const previa = prever ? await prever(logs) : null;
    setConferindo(false);
    setPergunta({ logs, conflitos: (previa?.itens || []).filter((i) => i.conflito) });
  }
  const rotulo = (campo, id) => {
    if (id == null) return "vazio";
    const lista = listas[CAMPO_LISTA[campo]] || [];
    const it = lista.find((x) => String(x.id) === String(id));
    if (!it) return `#${id}`;
    return it.codigo ? `${it.codigo}` : (it.descricao || `#${id}`);
  };
  // Agrupa por lote
  const grupos = useMemo(() => {
    const m = new Map();
    for (const l of loteLog) {
      const g = m.get(l.loteId) || { loteId: l.loteId, criadoEm: l.criadoEm, usuario: l.usuarioNome, itens: [] };
      g.itens.push(l); if (l.criadoEm > g.criadoEm) g.criadoEm = l.criadoEm; m.set(l.loteId, g);
    }
    return [...m.values()].sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
  }, [loteLog]);
  const totalPag = Math.max(1, Math.ceil(grupos.length / POR));
  const pagAtual = Math.min(pag, totalPag);
  const vis = grupos.slice((pagAtual - 1) * POR, pagAtual * POR);
  const fmtData = (iso) => { try { return new Date(iso).toLocaleString("pt-BR"); } catch { return iso; } };

  return (
    <div className="space-y-4">
      <CabecalhoDaLista titulo="Histórico das atualizações em lote" apoio="Dá para desfazer o lote inteiro ou um item de cada vez." />
      {grupos.length === 0 ? (
        <EmptyState titulo="Nenhuma atualização em lote registrada" dica="As alterações feitas na aba “Atualização em lote” aparecem aqui." />
      ) : (<>
        <ul className={CLASSE_LISTA}>
          {vis.map((g) => {
            const pend = g.itens.filter((l) => !l.revertido);
            const exp = aberto === g.loteId;
            const n = g.itens.length;
            return (
              <li key={g.loteId}>
                <div className={CLASSE_LINHA}>
                  <div className="min-w-0 flex-[1_1_16rem]">
                    <p className="text-sm font-medium text-[var(--pp-text)]">{fmtData(g.criadoEm)}</p>
                    <p className="text-[13px] text-[var(--pp-text-muted)]">{[g.usuario, `${n} ${n === 1 ? "alteração" : "alterações"}`, g.itens[0]?.justificativa && `Motivo: ${g.itens[0].justificativa}`].filter(Boolean).join(" · ")}</p>
                  </div>
                  {pend.length === 0 && <Situacao>Revertido</Situacao>}
                  <AcoesDaLinha>
                    <AcaoDaLinha aria-expanded={exp} onClick={() => setAberto(exp ? null : g.loteId)}>{exp ? "Esconder itens" : "Ver itens"}</AcaoDaLinha>
                    {pend.length > 0 && reverter && <AcaoDaLinha disabled={conferindo} onClick={() => pedirReversao(pend)}>Reverter lote</AcaoDaLinha>}
                  </AcoesDaLinha>
                </div>
                {exp && (
                  <ul className="border-t border-[var(--pp-border)] bg-[#F4F7F8] [&>*+*]:border-t [&>*+*]:border-[var(--pp-border)]">
                    {g.itens.map((l) => (
                      <li key={l.id} className={CLASSE_LINHA}>
                        <p className="min-w-0 flex-[1_1_16rem] break-words text-[13px] text-[var(--pp-text)]"><b className="font-medium">{l.produtoNome}</b>, {CAMPO_ROT[l.campo] || l.campo}: {rotulo(l.campo, l.valorAnterior)} → <b className="font-semibold text-[#012E46]">{rotulo(l.campo, l.valorPosterior)}</b></p>
                        {l.revertido ? <Situacao>Revertido</Situacao> : (reverter && <AcaoDaLinha disabled={conferindo} onClick={() => pedirReversao([l])} aria-label={`Reverter ${l.produtoNome}`}>Reverter</AcaoDaLinha>)}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <Paginacao pagina={pagAtual} totalPaginas={totalPag} total={grupos.length} porPagina={POR} onMudar={setPag} rotulo="lote(s)" />
      </>)}
      {pergunta && (pergunta.conflitos.length ? (
        <Confirmacao titulo="Não dá para reverter agora" perigo={false} confirmar="Entendi"
          mensagem={`Nada foi alterado. Estes produtos mudaram depois do lote: ${pergunta.conflitos.map((c) => `${c.produto_nome} (${CAMPO_ROT[c.campo] || c.campo})`).join(", ")}. Reverta os outros itens um a um ou ajuste estes no cadastro do produto.`}
          onConfirmar={() => {}} onFechar={() => setPergunta(null)} />
      ) : (
        <Confirmacao titulo="Reverter alteração?" perigo={false} confirmar={`Sim, reverter ${pergunta.logs.length}`}
          mensagem={`Voltam ao valor anterior: ${pergunta.logs.slice(0, 5).map((l) => `${l.produtoNome}, ${CAMPO_ROT[l.campo] || l.campo} ${rotulo(l.campo, l.valorPosterior)} → ${rotulo(l.campo, l.valorAnterior)}`).join("; ")}${pergunta.logs.length > 5 ? ` e mais ${pergunta.logs.length - 5}` : ""}. Notas já emitidas não mudam.`}
          onConfirmar={() => reverter(pergunta.logs)} onFechar={() => setPergunta(null)} />
      ))}
    </div>
  );
}
