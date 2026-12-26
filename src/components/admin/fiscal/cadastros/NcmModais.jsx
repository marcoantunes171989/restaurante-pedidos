import { Link2 } from "lucide-react";
import { useState } from "react";
import PainelDetalhe from "../../../ModalCentral.jsx";
import { fallbackImage } from "../../../../lib/fallbackImage.js";
import FiscalModalShell from "../FiscalModalShell";
import { PP_INP, PP_LBL } from "../../../../lib/classesCampoAdmin.js";
import { UNIDADES_FISCAIS } from "../../../../lib/fiscal/opcoesCadastro.js";
import { soDigitos } from "../../../../lib/soDigitosTexto.js";
import CampoFiscalValidado from "./CampoFiscalValidado.jsx";

// Modal de vínculos: mostra os produtos que impedem inativar/excluir NCM(s),
// facilitando a identificação para manutenção (desvincular antes).
export function VinculosNcmModal({ acao, itens = [], feitos = 0, onFechar }) {
  const totalProd = itens.reduce((s, it) => s + it.produtos.length, 0);
  const verbo = acao === "excluir" ? "excluir" : "inativar";
  const verboFeito = acao === "excluir" ? "excluído(s)" : "inativado(s)";
  return (
    <PainelDetalhe ariaLabel="NCM em uso" icone={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true"><Link2 className="h-[18px] w-[18px]" /></span>}
      titulo={feitos > 0 ? `${feitos} ${verboFeito} · ${itens.length} mantido(s)` : `Não é possível ${verbo}`}
      subtitulo={`${itens.length} NCM(${itens.length === 1 ? "" : "s"}) em uso por ${totalProd} produto(s) ${feitos > 0 ? "permanecem" : "não pode(m) ser removidos"}.`}
      onFechar={onFechar}>
      {feitos > 0 && <p className="rounded-xl border border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.06)] px-3 py-2 text-[12px] font-semibold text-[#1F7A3D]">{feitos} NCM(s) sem vínculo {verboFeito} com sucesso. Os {itens.length} abaixo continuam selecionados por terem produtos vinculados.</p>}
      <p className="rounded-xl border border-[#F8D9A8] bg-[#FEF3E2] px-3 py-2 text-[12px] font-semibold text-[var(--pp-laranja)]">Para {verbo} estes, primeiro desvincule (ou troque o NCM) dos produtos abaixo — na aba Produtos ou pela Atualização em lote.</p>
      {itens.map(({ ncm, produtos }) => (
        <div key={ncm.id} className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--pp-text)]"><span className="rounded bg-[#012E46]/[0.08] px-1.5 py-0.5 text-xs font-semibold text-[#012E46]">NCM {ncm.codigo}</span><span className="text-[var(--pp-text-muted)]">{produtos.length} produto(s)</span></p>
          <div className="space-y-1">
            {produtos.map((p) => (
              <div key={p.id} className="flex items-center gap-2 rounded-xl border border-[var(--pp-border)] bg-white px-3 py-1.5">
                <img src={p.imageUrl || fallbackImage} alt="" className="h-7 w-7 shrink-0 rounded-lg object-cover" />
                <span className="min-w-0 flex-1 pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{p.name}</span>
                <span className="shrink-0 rounded-full bg-[#012E46]/[0.06] px-2 py-0.5 text-[11px] text-[var(--pp-text-muted)]">{p.category || "—"}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </PainelDetalhe>
  );
}

// Modal de cadastro/edição de NCM (shell branco/petróleo do admin).
export function NcmModal({ ncm = null, icms = [], api, onFechar }) {
  const ehEdicao = !!ncm;
  const [d, setD] = useState(() => ({ codigo: ncm?.codigo || "", descricao: ncm?.descricao || "", exTipi: ncm?.exTipi || "", tipo: ncm?.tipo || "", unidade: ncm?.unidade || "", cest: ncm?.cest || "", icmsId: ncm?.icmsId ?? null, ativo: ncm?.ativo !== false }));
  const set = (k, v) => setD((c) => ({ ...c, [k]: v }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!d.codigo.trim()) { setErro("Informe o código do NCM."); return; }
    setErro(""); setSalvando(true);
    try {
      const ok = ehEdicao ? await api.editarNcm(ncm.id, d) : await api.addNcm(d);
      if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique se a migration 081 foi aplicada.");
    } finally { setSalvando(false); }
  }
  return (
    <FiscalModalShell titulo={ehEdicao ? "Editar NCM" : "Cadastrar NCM"} sub="NCM centraliza classificação, CEST e regra de ICMS." erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar={soDigitos(d.codigo).length === 8} rotulo={ehEdicao ? "Salvar alterações" : "Cadastrar NCM"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoFiscalValidado tipo="ncm" label="Código NCM" obrigatorio valor={d.codigo} onChange={(v) => set("codigo", v)} />
        <div><label htmlFor="ncm-modais-ex-tipi" className={PP_LBL}>EX TIPI</label><input id="ncm-modais-ex-tipi" value={d.exTipi} onChange={(e) => set("exTipi", e.target.value)} placeholder="Ex.: 01" className={PP_INP} /></div>
        <div className="sm:col-span-2"><label htmlFor="ncm-modais-descricao" className={PP_LBL}>Descrição</label><input id="ncm-modais-descricao" value={d.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder="Descrição do NCM" className={PP_INP} /></div>
        <div className="sm:col-span-2"><label htmlFor="ncm-modais-tipo-aliquota-tipi" className={PP_LBL}>Tipo / Alíquota (TIPI)</label><input id="ncm-modais-tipo-aliquota-tipi" value={d.tipo} onChange={(e) => set("tipo", e.target.value)} placeholder="Ex.: NT, 0, 5" className={PP_INP} /></div>
        <div><label htmlFor="ncm-modais-unidade" className={PP_LBL}>Unidade</label>
          <select id="ncm-modais-unidade" value={d.unidade} onChange={(e) => set("unidade", e.target.value)} className={PP_INP}>
            <option value="">Selecione...</option>{UNIDADES_FISCAIS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select></div>
        <CampoFiscalValidado tipo="cest" label="CEST (quando aplicável)" valor={d.cest} onChange={(v) => set("cest", v)} />
        <div className="sm:col-span-2"><label htmlFor="ncm-modais-regra-de-icms-vinculada" className={PP_LBL}>Regra de ICMS vinculada</label>
          <select id="ncm-modais-regra-de-icms-vinculada" value={d.icmsId ?? ""} onChange={(e) => set("icmsId", e.target.value ? Number(e.target.value) : null)} className={PP_INP}>
            <option value="">Sem regra de ICMS</option>
            {icms.filter((r) => r.ativo !== false || String(r.id) === String(d.icmsId)).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
          {icms.length === 0 && <p className="mt-1 text-[11px] text-[#F38525]">Nenhuma regra de ICMS cadastrada ainda — cadastre em “Regras de ICMS”.</p>}
        </div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-[var(--pp-text-body)]">
        <input type="checkbox" checked={d.ativo} onChange={(e) => set("ativo", e.target.checked)} className="h-4 w-4 accent-[#012E46]" /> NCM ativo
      </label>
    </FiscalModalShell>
  );
}
