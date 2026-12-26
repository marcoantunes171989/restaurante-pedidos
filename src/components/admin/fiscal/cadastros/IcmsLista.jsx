import { useState } from "react";
import { Scale, Pencil, Trash2, Plus } from "lucide-react";
import { EmptyState } from "../../../Prime";
import ChaveSituacao from "../../ChaveSituacao";
import Confirmacao from "../../Confirmacao.jsx";
import Paginacao from "../../../Paginacao.jsx";
import { FISCAL_BTN } from "./botoes.js";
import { BulkBar, FiltroSituacaoBusca } from "./BarrasDeLista.jsx";
import { useFiltroLista } from "./useFiltroLista.js";
import FiscalModalShell from "../FiscalModalShell";
import { PP_INP, PP_LBL } from "../../../../lib/classesCampoAdmin.js";
import { ORIGENS_FISCAIS, CST_ICMS, CSOSN_ICMS } from "../../../../lib/fiscal/opcoesCadastro.js";

// ── Lista de Regras de ICMS ──────────────────────────────────
export default function FiscalIcmsLista({ icms, api, ncmsPorIcms, produtosPorIcms }) {
  const [editando, setEditando] = useState(null);
  const [criando, setCriando]   = useState(false);
  const [excluir, setExcluir]   = useState(null);
  const [sel, setSel]           = useState(() => new Set());
  const f = useFiltroLista(icms, (r) => `${r.nome} ${r.cst || ""} ${r.csosn || ""}`);

  const toggleSel = (id) => setSel((s) => { const x = new Set(s); x.has(id) ? x.delete(id) : x.add(id); return x; });
  const idsVisiveis = f.visiveis.map((r) => r.id);
  const todosMarcados = idsVisiveis.length > 0 && idsVisiveis.every((id) => sel.has(id));
  const marcarTodos = () => setSel((s) => { const x = new Set(s); todosMarcados ? idsVisiveis.forEach((id) => x.delete(id)) : idsVisiveis.forEach((id) => x.add(id)); return x; });
  const emLote = async (ativo) => { for (const id of sel) await api.editarIcms(id, { ativo }); setSel(new Set()); };

  return (
    <div className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="text-base font-semibold tracking-tight text-[#012E46]">Regras de ICMS</h3>
          <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">Defina a regra uma vez e vincule a vários NCMs — alterar aqui reflete em todos os produtos afetados.</p></div>
        <button onClick={() => setCriando(true)} className={FISCAL_BTN}><Plus size={16} aria-hidden="true" /> Cadastrar regra</button>
      </div>
      <FiltroSituacaoBusca f={f} placeholder="Buscar regra por nome ou CST/CSOSN..." />
      <BulkBar n={sel.size} onAtivar={() => emLote(true)} onInativar={() => emLote(false)} onLimpar={() => setSel(new Set())} />

      {f.filtrados.length === 0 ? (
        <EmptyState titulo={icms.length === 0 ? "Nenhuma regra de ICMS cadastrada" : "Nenhuma regra encontrada"}
          dica={icms.length === 0 ? "Cadastre a primeira regra (ex.: “Simples Nacional CSOSN 102”) e vincule-a aos NCMs. Requer a migration 081 aplicada no Supabase." : "Ajuste a busca ou o filtro de situação."}
          acao={icms.length === 0 ? <button onClick={() => setCriando(true)} className={FISCAL_BTN}>+ Cadastrar regra</button> : null} />
      ) : (<>
        <label className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-[var(--pp-text-muted)]">
          <input type="checkbox" checked={todosMarcados} onChange={marcarTodos} className="h-4 w-4 accent-[#012E46]" /> Selecionar os desta página
        </label>
        <div className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)]">
          {f.visiveis.map((r) => {
            const nn = ncmsPorIcms(r.id); const pp = produtosPorIcms(r.id);
            return (
              <div key={r.id} className={`flex flex-wrap items-center gap-3 px-3 py-3 ${r.ativo === false ? "opacity-60" : ""}`}>
                <input aria-label={`Selecionar ${r.nome || r.descricao || r.id}`} type="checkbox" checked={sel.has(r.id)} onChange={() => toggleSel(r.id)} className="h-4 w-4 shrink-0 accent-[#012E46]" />
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]"><Scale className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                <div className="min-w-[160px] flex-1">
                  <p className="font-semibold text-[var(--pp-text)]">{r.nome}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--pp-text-muted)]">
                    {(r.cst || r.csosn) && <span className="rounded-full bg-[var(--pp-bg)] px-2 py-0.5">{r.cst ? `CST ${r.cst}` : `CSOSN ${r.csosn}`}</span>}
                    <span>{Number(r.aliquota || 0).toFixed(2)}%</span>
                    {r.icmsSt && <span className="text-[var(--pp-laranja)]">ST · MVA {Number(r.mva || 0).toFixed(2)}%</span>}
                    <span className="text-[var(--pp-text-muted)]">{nn} NCM{nn === 1 ? "" : "s"}</span>
                    <span className={pp > 0 ? "text-[#1F7A3D]" : "text-[var(--pp-text-muted)]"}>{pp} produto{pp === 1 ? "" : "s"}</span>
                  </div>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <ChaveSituacao ligada={r.ativo !== false} rotulo={`Regra ${r.nome} ativa`} textos={["Ativa", "Inativa"]} onAlternar={() => api.editarIcms(r.id, { ativo: !(r.ativo !== false) })} />
                  <button onClick={() => setEditando(r)} title="Editar" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#012E46] hover:border-[#012E46]" aria-label="Editar"><Pencil className="h-4 w-4" aria-hidden="true" /></button>
                  <button onClick={() => setExcluir(r)} title="Excluir" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white transition text-[#C81E4A] hover:border-[#C81E4A]" aria-label="Excluir"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
                </div>
              </div>
            );
          })}
        </div>
        <Paginacao pagina={f.pagina} totalPaginas={f.totalPaginas} total={f.filtrados.length} porPagina={f.POR_PAGINA} onMudar={f.setPagina} rotulo="regra(s)" tema="claro" />
      </>)}

      {criando && <IcmsModal api={api} onFechar={() => setCriando(false)} />}
      {editando && <IcmsModal icms={editando} api={api} impacto={produtosPorIcms(editando.id)} onFechar={() => setEditando(null)} />}
      {excluir && (
        <Confirmacao titulo="Excluir regra de ICMS?"
          mensagem={`Excluir a regra "${excluir.nome}"? ${ncmsPorIcms(excluir.id)} NCM(s) e ${produtosPorIcms(excluir.id)} produto(s) ficarão sem esta regra. Dica: você pode apenas inativá-la.`}
          confirmar="Sim, excluir" onConfirmar={() => { api.removerIcms(excluir.id); setExcluir(null); }} onFechar={() => setExcluir(null)} />
      )}
    </div>
  );
}

// Modal de cadastro/edição de Regra de ICMS.
function IcmsModal({ icms = null, api, impacto = 0, onFechar }) {
  const ehEdicao = !!icms;
  const [d, setD] = useState(() => ({
    nome: icms?.nome || "", origem: icms?.origem || "", cst: icms?.cst || "", csosn: icms?.csosn || "",
    aliquota: icms?.aliquota ?? "", reducaoBase: icms?.reducaoBase ?? "", icmsSt: icms?.icmsSt ?? false,
    mva: icms?.mva ?? "", fcp: icms?.fcp ?? "", ufOrigem: icms?.ufOrigem || "", ufDestino: icms?.ufDestino || "", ativo: icms?.ativo !== false,
  }));
  const set = (k, v) => setD((c) => ({ ...c, [k]: v }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!d.nome.trim()) { setErro("Informe um nome para a regra."); return; }
    setErro(""); setSalvando(true);
    try {
      const ok = ehEdicao ? await api.editarIcms(icms.id, d) : await api.addIcms(d);
      if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique se a migration 081 foi aplicada.");
    } finally { setSalvando(false); }
  }
  const numIn = (k, label, ph, full = false) => (
    <div className={full ? "sm:col-span-2" : ""}><label className={PP_LBL}>{label}</label>
      <input aria-label={label} inputMode="decimal" value={d[k]} onChange={(e) => set(k, e.target.value.replace(/[^\d.,]/g, ""))} placeholder={ph} className={PP_INP} /></div>
  );
  return (
    <FiscalModalShell titulo={ehEdicao ? "Editar regra de ICMS" : "Cadastrar regra de ICMS"} sub="Reutilizável: vincule esta regra a vários NCMs." erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar={!!d.nome.trim()} rotulo={ehEdicao ? "Salvar alterações" : "Cadastrar regra"}>
      {ehEdicao && impacto > 0 && (
        <div className="mb-3 rounded-xl border border-[rgba(243, 133, 37,0.3)] bg-[rgba(243, 133, 37,0.06)] px-3 py-2 text-xs font-semibold text-[#F38525]">
          ⚠ Esta regra impacta <b>{impacto} produto(s)</b>. Alterá-la reflete em todos eles.
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label htmlFor="icms-lista-nome-descricao" className={PP_LBL}>Nome / descrição *</label><input id="icms-lista-nome-descricao" autoFocus value={d.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Simples Nacional — CSOSN 102" className={PP_INP} /></div>
        <div><label htmlFor="icms-lista-origem" className={PP_LBL}>Origem</label>
          <select id="icms-lista-origem" value={d.origem} onChange={(e) => set("origem", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{ORIGENS_FISCAIS.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
        <div><label htmlFor="icms-lista-cst" className={PP_LBL}>CST</label>
          <select id="icms-lista-cst" value={d.cst} onChange={(e) => set("cst", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{CST_ICMS.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
        <div><label htmlFor="icms-lista-csosn-simples" className={PP_LBL}>CSOSN (Simples)</label>
          <select id="icms-lista-csosn-simples" value={d.csosn} onChange={(e) => set("csosn", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{CSOSN_ICMS.map((o) => <option key={o} value={o}>{o}</option>)}</select></div>
        {numIn("aliquota", "Alíquota (%)", "18,00")}
        {numIn("reducaoBase", "Redução da base (%)", "0,00")}
        {numIn("fcp", "FCP (%)", "0,00")}
        <div className="sm:col-span-2 flex items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white p-3">
          <input aria-label="ICMS-ST (substituição tributária)" type="checkbox" checked={d.icmsSt} onChange={(e) => set("icmsSt", e.target.checked)} className="h-4 w-4 accent-[#012E46]" />
          <span className="text-sm font-semibold text-[var(--pp-text-body)]">ICMS-ST (substituição tributária)</span>
        </div>
        {d.icmsSt && numIn("mva", "MVA (%)", "0,00")}
        <div><label htmlFor="icms-lista-uf-origem" className={PP_LBL}>UF origem</label><input id="icms-lista-uf-origem" value={d.ufOrigem} onChange={(e) => set("ufOrigem", e.target.value.toUpperCase().slice(0, 2))} placeholder="Ex.: SP" className={PP_INP} /></div>
        <div><label htmlFor="icms-lista-uf-destino" className={PP_LBL}>UF destino</label><input id="icms-lista-uf-destino" value={d.ufDestino} onChange={(e) => set("ufDestino", e.target.value.toUpperCase().slice(0, 2))} placeholder="Ex.: SP" className={PP_INP} /></div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-[var(--pp-text-body)]">
        <input type="checkbox" checked={d.ativo} onChange={(e) => set("ativo", e.target.checked)} className="h-4 w-4 accent-[#012E46]" /> Regra ativa
      </label>
    </FiscalModalShell>
  );
}
