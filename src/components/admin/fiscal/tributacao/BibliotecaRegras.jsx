import { useState } from "react";
import { Scale, Search } from "lucide-react";
import { EmptyState } from "../../../Prime";
import Paginacao from "../../../Paginacao.jsx";
import { LojaRegraVerModal } from "./RegraModais.jsx";
import { useFiltroLista } from "../cadastros/useFiltroLista.js";

// Biblioteca: regras publicadas da Central → Visualizar / Importar.
export default function LojaFiscalBiblioteca({ publicadas = [], publicadaDe, importadaDe, api }) {
  const [ver, setVer] = useState(null); // versão a visualizar
  const f = useFiltroLista(publicadas, (r) => `${r.nome} ${r.segmento || ""} ${r.regime || ""}`);
  async function importar(regra) {
    const pub = publicadaDe(regra.id); if (!pub || !api) return;
    await api.importar({ regraGlobalId: regra.id, regraNome: regra.nome, versao: pub.versao, snapshot: pub });
  }
  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)]">
      <div className="mb-3"><p className="text-xs text-[var(--pp-text-muted)]">Regras publicadas pela Central. Visualize e importe para a sua loja — cria uma cópia própria e editável.</p></div>
      <div className="relative mb-3"><Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" />
        <input aria-label="Buscar regra publicada" value={f.busca} onChange={(e) => f.setBusca(e.target.value)} placeholder="Buscar regra publicada..." className="min-h-11 w-full rounded-xl border border-[var(--pp-border)] bg-white pl-10 pr-3 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]/40" /></div>
      {f.filtrados.length === 0 ? (
        <EmptyState titulo="Nenhuma regra publicada" dica="A Central Fiscal ainda não publicou regras para importar." />
      ) : (
        <div className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
          {f.visiveis.map((r) => {
            const pub = publicadaDe(r.id); const imp = importadaDe(r.id);
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]"><Scale className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                <div className="min-w-[180px] flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-base font-semibold text-[var(--pp-text)]">{r.nome}{imp && <span className="rounded-full border border-[rgba(94,140,49,0.3)] bg-[rgba(94,140,49,0.1)] px-2 py-0.5 text-[11px] font-semibold text-[#3F6420]">Importada v{imp.versaoImportada}</span>}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--pp-text-muted)]">
                    {r.segmento && <span className="rounded-full bg-[rgba(1,46,70,0.06)] px-2 py-0.5">{r.segmento}</span>}
                    {r.regime && <span>{r.regime}</span>}
                    {pub && <span className="text-[#3F6420]">v{pub.versao} publicada</span>}
                    {pub?.fonte && <span className="rounded-full bg-[rgba(243,133,37,0.12)] px-2 py-0.5 font-semibold text-[var(--pp-laranja)]">{pub.fonte}</span>}
                  </div>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <button onClick={() => setVer({ titulo: `${r.nome} — v${pub?.versao}`, dados: pub })} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)]">Visualizar</button>
                  <button onClick={() => importar(r)} className="rounded-xl bg-[#012E46] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B4561]">{imp ? "Importar novamente" : "Importar"}</button>
                </div>
              </div>
            );
          })}
          <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="regra(s)" tema="claro" />
        </div>
      )}
      {ver && <LojaRegraVerModal titulo={ver.titulo} dados={ver.dados} onFechar={() => setVer(null)} />}
    </div>
  );
}
