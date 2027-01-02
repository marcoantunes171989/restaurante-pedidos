import { Scale, AlertTriangle } from "lucide-react";
import { useState } from "react";
import { CAMPOS_REGRA_CMP, fmtCampoRegra, UFS_BR, TIPOS_OPERACAO_FISCAL, MODELOS_DOC_FISCAL, AMBITOS_FISCAIS } from "../../../../lib/centralFiscal.js";
import PainelDetalhe from "../../../ModalCentral.jsx";
import FiscalModalShell from "../FiscalModalShell";
import { PP_INP, PP_LBL } from "../../../../lib/classesCampoAdmin.js";
import { PrimeButton } from "../../../Prime.jsx";

// Modal só-leitura dos parâmetros de uma regra/cópia.
export function LojaRegraVerModal({ titulo, dados, onFechar }) {
  return (
    <PainelDetalhe ariaLabel={titulo} icone={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true"><Scale className="h-[18px] w-[18px]" /></span>} titulo={titulo} onFechar={onFechar}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        {CAMPOS_REGRA_CMP.map((c) => (
          <div key={c.k} className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">{c.label}</p>
            <p className="text-[13px] font-semibold text-[var(--pp-text)]">{fmtCampoRegra(c, dados)}</p>
          </div>
        ))}
      </div>
    </PainelDetalhe>
  );
}

// Comparação atual × nova versão + decisão (Atualizar / Manter / Ignorar).
export function CompararVersaoModal({ imp, nova, api, onFechar }) {
  const [salvando, setSalvando] = useState(false);
  const difs = CAMPOS_REGRA_CMP.map((c) => ({ c, a: fmtCampoRegra(c, imp), b: fmtCampoRegra(c, nova), mudou: fmtCampoRegra(c, imp) !== fmtCampoRegra(c, nova) }));
  const mudancas = difs.filter((d) => d.mudou);
  const run = async (fn) => { setSalvando(true); try { const ok = await fn(); if (ok) onFechar(); } finally { setSalvando(false); } };
  return (
    <PainelDetalhe ariaLabel="Atualização fiscal" icone={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true"><AlertTriangle className="h-[18px] w-[18px]" /></span>}
      titulo={`Atualização fiscal — v${imp.versaoImportada} → v${nova.versao}`} subtitulo={`${mudancas.length} campo(s) alterado(s). Nada muda até você decidir.`}
      onFechar={onFechar}
      rodape={(
        <div className="flex flex-wrap justify-end gap-2">
          <PrimeButton disabled={salvando} onClick={() => run(() => api.manter(imp.id, nova.versao, true))} variante="ghost" className="flex-1 sm:flex-none">Ignorar</PrimeButton>
          <PrimeButton disabled={salvando} onClick={() => run(() => api.manter(imp.id, nova.versao, false))} variante="ghost" className="flex-1 sm:flex-none">Manter atual</PrimeButton>
          <PrimeButton carregando={salvando} onClick={() => run(() => api.aplicarVersao(imp.id, { versao: nova.versao, snapshot: nova }))} className="flex-1 sm:flex-none">{salvando ? "Salvando…" : `Atualizar para v${nova.versao}`}</PrimeButton>
        </div>
      )}>
      <div className="overflow-hidden rounded-xl border border-[var(--pp-border)]">
        <div className="grid grid-cols-[1.2fr_1fr_1fr] bg-[#F7F9FA] text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
          <div className="px-3 py-2">Campo</div><div className="px-3 py-2">Config. atual</div><div className="px-3 py-2">Nova versão</div>
        </div>
        {(mudancas.length ? mudancas : difs).map(({ c, a, b, mudou }) => (
          <div key={c.k} className={`grid grid-cols-[1.2fr_1fr_1fr] border-t border-[var(--pp-border)] text-[13px] ${mudou ? "bg-[#FEF3E2]" : ""}`}>
            <div className="px-3 py-2 font-semibold text-[var(--pp-text)]">{c.label}</div>
            <div className={`px-3 py-2 ${mudou ? "text-[var(--pp-danger)] line-through" : "text-[var(--pp-text-body)]"}`}>{a}</div>
            <div className={`px-3 py-2 font-semibold ${mudou ? "text-[var(--pp-success)]" : "text-[var(--pp-text-body)]"}`}>{b}</div>
          </div>
        ))}
      </div>
      {imp.customizada && <p className="rounded-xl border border-[#F8D9A8] bg-[#FEF3E2] px-3 py-2 text-xs font-semibold text-[#012E46]">Atenção: esta cópia foi customizada. Atualizar substitui os valores pela nova versão da Central.</p>}
    </PainelDetalhe>
  );
}

// Edição local da cópia da loja (contexto + tributos + vigência).
export function EditarLojaRegraModal({ imp, api, onFechar }) {
  const [v, setV] = useState(() => ({ ...imp }));
  const set = (k, val) => setV((c) => ({ ...c, [k]: val }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  const numInput = (label, k) => (<div><label className={PP_LBL}>{label}</label><input aria-label={label} type="number" step="0.01" min="0" value={v[k]} onChange={(e) => set(k, e.target.value)} className={PP_INP} /></div>);
  const secTitulo = "mb-2 mt-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#012E46]";
  async function salvar() {
    setErro(""); setSalvando(true);
    try { const ok = await api.salvar(imp.id, v); if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique a migration 087."); }
    finally { setSalvando(false); }
  }
  return (
    <FiscalModalShell titulo={`Editar — ${imp.regraNome || "regra da loja"}`} sub="Ajuste local da sua loja. Não afeta a Central nem outra loja."
      erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar rotulo="Salvar configuração">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="regra-modais-tipo-de-operacao" className={PP_LBL}>Tipo de operação</label><select id="regra-modais-tipo-de-operacao" value={v.tipoOperacao} onChange={(e) => set("tipoOperacao", e.target.value)} className={PP_INP}><option value="">—</option>{TIPOS_OPERACAO_FISCAL.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="regra-modais-documento" className={PP_LBL}>Documento</label><select id="regra-modais-documento" value={v.modeloDocumento} onChange={(e) => set("modeloDocumento", e.target.value)} className={PP_INP}><option value="">—</option>{MODELOS_DOC_FISCAL.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="grid grid-cols-2 gap-2">
          <div><label htmlFor="regra-modais-uf-origem" className={PP_LBL}>UF origem</label><select id="regra-modais-uf-origem" value={v.ufOrigem} onChange={(e) => set("ufOrigem", e.target.value)} className={PP_INP}><option value="">—</option>{UFS_BR.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label htmlFor="regra-modais-uf-destino" className={PP_LBL}>UF destino</label><select id="regra-modais-uf-destino" value={v.ufDestino} onChange={(e) => set("ufDestino", e.target.value)} className={PP_INP}><option value="">—</option>{UFS_BR.map((s) => <option key={s}>{s}</option>)}</select></div>
        </div>
        <div><label htmlFor="regra-modais-ambito" className={PP_LBL}>Âmbito</label><select id="regra-modais-ambito" value={v.ambito} onChange={(e) => set("ambito", e.target.value)} className={PP_INP}><option value="">—</option>{AMBITOS_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
      </div>
      <h4 className={secTitulo}>Classificação</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="regra-modais-ncm" className={PP_LBL}>NCM</label><input id="regra-modais-ncm" value={v.ncmCodigo} onChange={(e) => set("ncmCodigo", e.target.value)} className={PP_INP} /></div>
        <div><label htmlFor="regra-modais-cest" className={PP_LBL}>CEST</label><input id="regra-modais-cest" value={v.cestCodigo} onChange={(e) => set("cestCodigo", e.target.value)} className={PP_INP} /></div>
        <div><label htmlFor="regra-modais-cfop" className={PP_LBL}>CFOP</label><input id="regra-modais-cfop" value={v.cfopCodigo} onChange={(e) => set("cfopCodigo", e.target.value)} className={PP_INP} /></div>
      </div>
      <h4 className={secTitulo}>ICMS</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="regra-modais-cst-icms" className={PP_LBL}>CST ICMS</label><input id="regra-modais-cst-icms" value={v.cstIcms} onChange={(e) => set("cstIcms", e.target.value)} className={PP_INP} /></div>
        <div><label htmlFor="regra-modais-csosn" className={PP_LBL}>CSOSN</label><input id="regra-modais-csosn" value={v.csosn} onChange={(e) => set("csosn", e.target.value)} className={PP_INP} /></div>
        {numInput("Alíquota ICMS %", "icmsAliquota")}
        {numInput("Redução base %", "icmsReducao")}
        {numInput("FCP %", "fcpAliquota")}
        {numInput("MVA %", "mva")}
      </div>
      <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-[var(--pp-text-body)]"><input type="checkbox" checked={v.icmsSt} onChange={(e) => set("icmsSt", e.target.checked)} className="h-4 w-4 accent-[#012E46]" /> ICMS ST</label>
      <div className="mt-3"><label htmlFor="regra-modais-cbenef" className={PP_LBL}>Código do benefício fiscal (cBenef)</label><input id="regra-modais-cbenef" value={v.beneficioCbenef || ""} onChange={(e) => set("beneficioCbenef", e.target.value.toUpperCase())} maxLength={10} placeholder="Ex.: SP040100" className={PP_INP} />
        <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Regime normal: em São Paulo é obrigatório nos CST 20, 40 e 41. Peça o código ao contador.</p></div>
      <h4 className={secTitulo}>PIS · COFINS · IPI</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="regra-modais-cst-pis" className={PP_LBL}>CST PIS</label><input id="regra-modais-cst-pis" value={v.cstPis} onChange={(e) => set("cstPis", e.target.value)} className={PP_INP} /></div>
        {numInput("PIS %", "pisAliquota")}
        <div />
        <div><label htmlFor="regra-modais-cst-cofins" className={PP_LBL}>CST COFINS</label><input id="regra-modais-cst-cofins" value={v.cstCofins} onChange={(e) => set("cstCofins", e.target.value)} className={PP_INP} /></div>
        {numInput("COFINS %", "cofinsAliquota")}
        <div />
        <div><label htmlFor="regra-modais-cst-ipi" className={PP_LBL}>CST IPI</label><input id="regra-modais-cst-ipi" value={v.ipiCst} onChange={(e) => set("ipiCst", e.target.value)} className={PP_INP} /></div>
        {numInput("IPI %", "ipiAliquota")}
      </div>
      <h4 className={secTitulo}>IBS · CBS · IS</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        {numInput("IBS %", "ibsAliquota")}
        {numInput("CBS %", "cbsAliquota")}
        {numInput("Imposto Seletivo %", "impostoSeletivo")}
      </div>
      <div className="mt-3"><label htmlFor="regra-modais-observacao" className={PP_LBL}>Observação</label><input id="regra-modais-observacao" value={v.observacao} onChange={(e) => set("observacao", e.target.value)} className={PP_INP} /></div>
    </FiscalModalShell>
  );
}
