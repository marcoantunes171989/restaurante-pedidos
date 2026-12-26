import { useState } from "react";
import { Eye, Scale, Pencil, Trash2, Search } from "lucide-react";
import { EmptyState } from "../../../Prime";
import Confirmacao from "../../Confirmacao.jsx";
import Paginacao from "../../../Paginacao.jsx";
import { LojaRegraVerModal, CompararVersaoModal, EditarLojaRegraModal } from "./RegraModais.jsx";
import { useFiltroLista } from "../cadastros/useFiltroLista.js";

// Minha loja: regras importadas — editar local, aviso + comparar/atualizar.
export default function LojaFiscalMinhaLoja({ importadas = [], atualizacaoDe, api }) {
  const [editar, setEditar] = useState(null);
  const [comparar, setComparar] = useState(null); // { imp, nova }
  const [excluir, setExcluir] = useState(null);
  const [ver, setVer] = useState(null);
  const f = useFiltroLista(importadas, (r) => `${r.regraNome || ""} ${r.cfopCodigo || ""} ${r.ncmCodigo || ""}`);

  if (importadas.length === 0) {
    return <EmptyState titulo="Nenhuma regra na sua loja" dica="Vá à Biblioteca Fiscal Prime e importe uma regra publicada para começar." />;
  }
  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
      <div className="mb-3"><p className="text-xs text-[var(--pp-text-muted)]">Suas cópias editáveis. Ajuste conforme a orientação contábil — nada aqui volta para a Central.</p></div>
      <div className="relative mb-3"><Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
        <input aria-label="Buscar na minha loja" value={f.busca} onChange={(e) => f.setBusca(e.target.value)} placeholder="Buscar na minha loja..." className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" /></div>
      <div className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
        {f.visiveis.map((imp) => {
          const nova = atualizacaoDe(imp);
          return (
            <div key={imp.id} className={`px-3 py-3 ${nova ? "bg-[#FEF3E2]/60" : ""}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]"><Scale className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                <div className="min-w-[180px] flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-[var(--pp-text)]">{imp.regraNome || "Regra importada"}
                    {imp.customizada && <span className="rounded-full border border-[rgba(1,46,70,0.25)] bg-[rgba(1,46,70,0.08)] px-2 py-0.5 text-[11px] font-semibold text-[#012E46]">Customizada</span>}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--pp-text-muted)]">
                    <span className="text-[var(--pp-text-muted)]">importada v{imp.versaoImportada}</span>
                    {imp.cfopCodigo && <span>CFOP {imp.cfopCodigo}</span>}
                    {(imp.cstIcms || imp.csosn) && <span>ICMS {imp.cstIcms || imp.csosn} · {Number(imp.icmsAliquota || 0).toFixed(2)}%</span>}
                  </div>
                </div>
                <div className="ml-auto flex flex-wrap shrink-0 items-center gap-2">
                  <button onClick={() => setVer({ titulo: imp.regraNome || "Regra da loja", dados: imp })} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#012E46] hover:border-[#012E46]" aria-label="Visualizar" title="Visualizar"><Eye className="h-4 w-4" aria-hidden="true" /></button>
                  <button onClick={() => setEditar(imp)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#012E46] hover:border-[#012E46]" aria-label="Editar" title="Editar"><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                  <button onClick={() => setExcluir(imp)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#C81E4A] hover:border-[#C81E4A]" aria-label="Remover" title="Remover"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                </div>
              </div>
              {nova && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[rgba(243,133,37,0.35)] bg-[rgba(243,133,37,0.04)] px-3 py-2">
                  <span className="text-[13px] font-semibold text-[var(--pp-laranja)]">Atualização fiscal disponível — Central publicou a v{nova.versao}.</span>
                  <button onClick={() => setComparar({ imp, nova })} className="ml-auto rounded-xl bg-[#012E46] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B4561]">Comparar e decidir</button>
                </div>
              )}
            </div>
          );
        })}
        <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="regra(s)" tema="claro" />
      </div>

      {ver && <LojaRegraVerModal titulo={ver.titulo} dados={ver.dados} onFechar={() => setVer(null)} />}
      {editar && <EditarLojaRegraModal imp={editar} api={api} onFechar={() => setEditar(null)} />}
      {comparar && <CompararVersaoModal imp={comparar.imp} nova={comparar.nova} api={api} onFechar={() => setComparar(null)} />}
      {excluir && (
        <Confirmacao titulo="Remover regra da loja?" mensagem={`Remover "${excluir.regraNome}" da configuração da sua loja? Isto não afeta a Central. Você pode importá-la novamente depois.`}
          confirmar="Sim, remover" onConfirmar={() => { api.excluir(excluir.id); setExcluir(null); }} onFechar={() => setExcluir(null)} />
      )}
    </div>
  );
}
