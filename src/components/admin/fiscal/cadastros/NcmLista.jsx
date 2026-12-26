import { useState } from "react";
import { Pencil, Trash2, Plus } from "lucide-react";
import { EmptyState } from "../../../Prime";
import ChaveSituacao from "../../ChaveSituacao";
import Confirmacao from "../../Confirmacao.jsx";
import Paginacao from "../../../Paginacao.jsx";
import { FISCAL_BTN, FISCAL_BTN_LEVE } from "./botoes.js";
import { BulkBar, FiltroSituacaoBusca } from "./BarrasDeLista.jsx";
import { useFiltroLista } from "./useFiltroLista.js";
import { VinculosNcmModal, NcmModal } from "./NcmModais.jsx";
import ImportarNcmModal from "./ImportarNcmModal.jsx";

const CLASSE_ACOES_DO_CABECALHO = "flex flex-wrap gap-2";

// ── Lista de NCM ─────────────────────────────────────────────
export default function FiscalNcmLista({ ncm, carregando = false, icms, api, produtos = [], produtosPorNcm }) {
  // Janelas abertas: NCM em edição, cadastro novo e NCM marcado para exclusão.
  const [ncmEmEdicao, setNcmEmEdicao] = useState(null);
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [ncmParaExcluir, setNcmParaExcluir] = useState(null);
  const [importar, setImportar] = useState(false);
  const [vinculos, setVinculos] = useState(null); // { acao, itens:[{ncm, produtos}] }
  const [sel, setSel]           = useState(() => new Set());
  const f = useFiltroLista(ncm, (n) => `${n.codigo} ${n.descricao || ""}`);

  const produtosDoNcm = (id) => produtos.filter((p) => String(p.ncmId ?? "") === String(id));
  const toggleSel = (id) => setSel((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const idsVisiveis = f.visiveis.map((n) => n.id);
  const todosMarcados = idsVisiveis.length > 0 && idsVisiveis.every((id) => sel.has(id));
  const todosFiltradosMarcados = f.filtrados.length > 0 && f.filtrados.every((n) => sel.has(n.id));
  const marcarTodos = () => setSel((s) => { const x = new Set(s); todosMarcados ? idsVisiveis.forEach((id) => x.delete(id)) : idsVisiveis.forEach((id) => x.add(id)); return x; });
  const nomeIcms = (id) => icms.find((r) => String(r.id) === String(id))?.nome || null;

  // Guarda de vínculo: só permite inativar/excluir NCM sem produtos vinculados.
  // Com vínculos → mostra o modal listando os produtos para manutenção.
  function inativarUm(n) {
    const ativando = n.ativo === false;
    if (ativando) return api.editarNcm(n.id, { ativo: true });
    const ps = produtosDoNcm(n.id);
    if (ps.length === 0) return api.editarNcm(n.id, { ativo: false });
    setVinculos({ acao: "inativar", itens: [{ ncm: n, produtos: ps }] });
  }
  function excluirUm(n) {
    const ps = produtosDoNcm(n.id);
    if (ps.length === 0) return setNcmParaExcluir(n);
    setVinculos({ acao: "excluir", itens: [{ ncm: n, produtos: ps }] });
  }
  // Em lote (usa as operações em lote do banco): aplica aos SEM vínculo e
  // MANTÉM selecionados apenas os COM vínculo, mostrando-os no modal de
  // manutenção com quantos foram processados. Ativar não tem restrição.
  async function emLote(acao) {
    const selNcm = ncm.filter((n) => sel.has(n.id));
    if (acao === "ativar") { await api.inativarNcmLote(selNcm.map((n) => n.id), true); setSel(new Set()); return; }
    const bloqueados = [], livres = [];
    for (const n of selNcm) (produtosDoNcm(n.id).length ? bloqueados : livres).push(n);
    const livresIds = livres.map((n) => n.id);
    if (livresIds.length) {
      if (acao === "excluir") await api.excluirNcmLote(livresIds);
      else await api.inativarNcmLote(livresIds, false);
    }
    // Mantém marcados só os que ficaram (com vínculo), para continuar a manutenção.
    setSel(new Set(bloqueados.map((n) => n.id)));
    if (bloqueados.length) setVinculos({ acao, feitos: livres.length, itens: bloqueados.map((n) => ({ ncm: n, produtos: produtosDoNcm(n.id) })) });
  }

  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-base font-semibold tracking-tight text-[#012E46]">Cadastro de NCM</h3>
          <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">Cadastre manualmente ou importe a Tabela TIPI (XLSX). Cada NCM guarda descrição, tipo, CEST e regra de ICMS.</p></div>
        <div className={CLASSE_ACOES_DO_CABECALHO}>
          <button onClick={() => setImportar(true)} disabled={carregando} className={FISCAL_BTN_LEVE}>Importar TIPI (XLSX)</button>
          <button onClick={() => setCadastroAberto(true)} disabled={carregando} className={FISCAL_BTN}><Plus size={16} aria-hidden="true" /> Cadastrar NCM</button>
        </div>
      </div>
      <FiltroSituacaoBusca f={f} placeholder="Buscar NCM por código ou descrição..." />
      <BulkBar n={sel.size} onAtivar={() => emLote("ativar")} onInativar={() => emLote("inativar")} onExcluir={() => emLote("excluir")} onLimpar={() => setSel(new Set())} />

      {carregando ? (
        <p className="py-8 text-center text-[13px] text-[var(--pp-text-muted)]" role="status">Carregando NCMs…</p>
      ) : f.filtrados.length === 0 ? (
        <EmptyState titulo={ncm.length === 0 ? "Nenhum NCM cadastrado" : "Nenhum NCM encontrado"}
          dica={ncm.length === 0 ? "Cadastre o primeiro NCM e vincule uma regra de ICMS. Requer a migration 081 aplicada no Supabase." : "Ajuste a busca ou o filtro de situação."}
          acao={ncm.length === 0 ? <button onClick={() => setCadastroAberto(true)} disabled={carregando} className={FISCAL_BTN}>+ Cadastrar NCM</button> : null} />
      ) : (<>
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <label className="flex items-center gap-2 text-[12px] font-semibold text-[var(--pp-text-muted)]">
            <input type="checkbox" checked={todosMarcados} onChange={marcarTodos} className="h-4 w-4 accent-[#012E46]" /> Selecionar os desta página
          </label>
          {f.filtrados.length > f.visiveis.length && (
            <button type="button" onClick={() => setSel(todosFiltradosMarcados ? new Set() : new Set(f.filtrados.map((n) => n.id)))} className="text-[12px] font-semibold text-[#012E46] underline-offset-2 hover:underline">
              {todosFiltradosMarcados ? "Limpar seleção" : `Selecionar todos os ${f.filtrados.length} do filtro`}
            </button>
          )}
          {sel.size > 0 && <span className="text-[12px] font-semibold text-[#1F7A3D]">{sel.size} selecionado(s)</span>}
        </div>
        <div className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
          {f.visiveis.map((n) => {
            const uso = produtosPorNcm(n.id); const rIcms = nomeIcms(n.icmsId);
            return (
              <div key={n.id} className={`flex flex-wrap items-center gap-3 px-3 py-3 ${n.ativo === false ? "opacity-60" : ""}`}>
                <input aria-label={`Selecionar ${n.codigo || n.descricao || n.id}`} type="checkbox" checked={sel.has(n.id)} onChange={() => toggleSel(n.id)} className="h-4 w-4 shrink-0 accent-[#012E46]" />
                <span className="flex h-11 w-9 shrink-0 items-center justify-center text-[10px] font-semibold uppercase tracking-wide text-[#012E46]">NCM</span>
                <div className="min-w-[160px] flex-1">
                  <p className="text-[15px] font-semibold tabular-nums text-[var(--pp-text)]">{n.codigo}{n.exTipi ? <span className="ml-1.5 text-[12px] font-semibold text-[var(--pp-text-muted)]">EX {n.exTipi}</span> : null}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--pp-text-muted)]">
                    {n.descricao && <span className="pp-cabe">{n.descricao}</span>}
                    {n.tipo && <span className="rounded bg-[rgba(243,133,37,0.12)] px-1.5 py-0.5 font-semibold text-[#8A5200]">{n.tipo}</span>}
                    {rIcms ? <span className="rounded-full bg-[var(--pp-bg)] px-2 py-0.5">ICMS: {rIcms}</span> : <span className="text-[var(--pp-laranja)]">sem regra de ICMS</span>}
                    {n.cest && <span>CEST {n.cest}</span>}
                    <span className={uso > 0 ? "text-[#1F7A3D]" : "text-[var(--pp-text-muted)]"}>{uso} produto{uso === 1 ? "" : "s"}</span>
                  </div>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <ChaveSituacao ligada={n.ativo !== false} rotulo={`NCM ${n.codigo} ativo`} onAlternar={() => inativarUm(n)} />
                  <button onClick={() => setNcmEmEdicao(n)} title="Editar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#012E46] hover:border-[#012E46]" aria-label="Editar"><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                  <button onClick={() => excluirUm(n)} title="Excluir" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#C81E4A] hover:border-[#C81E4A]" aria-label="Excluir"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                </div>
              </div>
            );
          })}
        </div>
        <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="NCM(s)" tema="claro" />
      </>)}

      {cadastroAberto && <NcmModal icms={icms} api={api} onFechar={() => setCadastroAberto(false)} />}
      {ncmEmEdicao && <NcmModal ncm={ncmEmEdicao} icms={icms} api={api} onFechar={() => setNcmEmEdicao(null)} />}
      {importar && <ImportarNcmModal existentes={ncm} importar={api.importarNcm} onFechar={() => setImportar(false)} />}
      {ncmParaExcluir && (
        <Confirmacao titulo="Excluir NCM?"
          mensagem={`Excluir o NCM "${ncmParaExcluir.codigo}"? Nenhum produto usa este NCM — a exclusão é segura.`}
          confirmar="Sim, excluir" onConfirmar={() => { api.removerNcm(ncmParaExcluir.id); setNcmParaExcluir(null); }} onFechar={() => setNcmParaExcluir(null)} />
      )}
      {vinculos && <VinculosNcmModal acao={vinculos.acao} itens={vinculos.itens} onFechar={() => setVinculos(null)} />}
    </div>
  );
}
