// Formulários da Central Fiscal: item de catálogo, regra fiscal e template.
import { useState } from "react";
import FiscalModalShell from "../fiscal/FiscalModalShell";
import CampoSimNao from "../CampoSimNao";
import { CAMPO_INPUT_CLS as PP_INP, CAMPO_LABEL_CLS as PP_LBL } from "../../Prime";
import {
  AMBITOS_FISCAIS, CATALOGOS_FISCAIS, FONTES_FISCAIS, MODELOS_DOC_FISCAL, REGIMES_FISCAIS, SEGMENTOS_FISCAIS,
  TIPOS_OPERACAO_FISCAL, UFS_BR,
} from "../../../lib/centralFiscal.js";

export function CatalogoFiscalModal({ tipo, item = null, api, onFechar }) {
  const cfg = CATALOGOS_FISCAIS[tipo];
  const ehEdicao = !!item;
  const [d, setD] = useState(() => {
    const base = { fonte: item?.fonte || "", observacao: item?.observacao || "", ativo: item?.ativo !== false };
    cfg.campos.forEach((c) => { base[c.k] = item?.[c.k] || ""; });
    return base;
  });
  const set = (k, v) => setD((c) => ({ ...c, [k]: v }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  const podeSalvar = cfg.campos.filter((c) => c.obrig).every((c) => String(d[c.k] || "").trim());

  async function salvar() {
    const faltando = cfg.campos.find((c) => c.obrig && !String(d[c.k] || "").trim());
    if (faltando) { setErro(`Informe o campo obrigatório: ${faltando.label}.`); return; }
    setErro(""); setSalvando(true);
    try {
      const ok = ehEdicao ? await api.editar(item.id, d) : await api.add(d);
      if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique se a migration 085 foi aplicada.");
    } finally { setSalvando(false); }
  }

  return (
    <FiscalModalShell titulo={`${ehEdicao ? "Editar" : "Cadastrar"} ${cfg.singular}`} sub="Item da biblioteca fiscal global — disponível para todas as lojas."
      erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar={podeSalvar}
      rotulo={ehEdicao ? "Salvar alterações" : `Cadastrar ${cfg.singular}`}>
      <div className="grid gap-3 sm:grid-cols-2">
        {cfg.campos.map((c, i) => (
          <div key={c.k} className={c.full ? "sm:col-span-2" : ""}>
            <label className={PP_LBL}>{c.label}{c.obrig ? " *" : ""}</label>
            {c.tipo === "select" ? (
              <select aria-label={c.label} value={d[c.k]} onChange={(e) => set(c.k, e.target.value)} className={PP_INP}>
                <option value="">Selecione...</option>
                {c.opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input aria-label={c.label} autoFocus={i === 0} value={d[c.k]} onChange={(e) => set(c.k, e.target.value)} placeholder={c.ph || ""} className={PP_INP} />
            )}
          </div>
        ))}
        <div>
          <label htmlFor="formularios-fonte" className={PP_LBL}>Fonte</label>
          <select id="formularios-fonte" value={d.fonte} onChange={(e) => set("fonte", e.target.value)} className={PP_INP}>
            <option value="">Selecione...</option>
            {FONTES_FISCAIS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="formularios-observacao" className={PP_LBL}>Observação</label>
          <input id="formularios-observacao" value={d.observacao} onChange={(e) => set("observacao", e.target.value)} placeholder="Referência/legislação (opcional)" className={PP_INP} />
        </div>
      </div>
      <CampoSimNao className="mt-3" rotulo={`${cfg.singular} ativo?`} valor={d.ativo} onChange={(v) => set("ativo", v)} />
    </FiscalModalShell>
  );
}

function SelectCatalogo({ label, valor, onChange, itens = [], ph = "Selecione..." }) {
  return (
    <div>
      <label className={PP_LBL}>{label}</label>
      <select aria-label={label} value={valor} onChange={(e) => onChange(e.target.value)} className={PP_INP}>
        <option value="">{ph}</option>
        {itens.filter((x) => x.ativo !== false).map((x) => <option key={x.id} value={x.codigo}>{x.codigo}{x.descricao ? ` — ${String(x.descricao).slice(0, 40)}` : ""}</option>)}
      </select>
    </div>
  );
}

export function FiscalRegraModal({ regra = null, versao = null, api, catalogos = {}, onFechar }) {
  const ehEdicao = !!regra;
  const [h, setH] = useState(() => ({
    nome: regra?.nome || "", descricao: regra?.descricao || "", segmento: regra?.segmento || "",
    regime: regra?.regime || "", fonte: regra?.fonte || "",
  }));
  const [v, setV] = useState(() => ({
    tipoOperacao: versao?.tipoOperacao || "Venda", modeloDocumento: versao?.modeloDocumento || "NFC-e",
    ufOrigem: versao?.ufOrigem || "", ufDestino: versao?.ufDestino || "", ambito: versao?.ambito || "Interna",
    consumidorFinal: versao?.consumidorFinal ?? true, contribuinteIcms: versao?.contribuinteIcms ?? false,
    ncmCodigo: versao?.ncmCodigo || "", cestCodigo: versao?.cestCodigo || "", cfopCodigo: versao?.cfopCodigo || "",
    cstIcms: versao?.cstIcms || "", csosn: versao?.csosn || "",
    icmsAliquota: versao?.icmsAliquota ?? 0, icmsReducao: versao?.icmsReducao ?? 0, fcpAliquota: versao?.fcpAliquota ?? 0,
    icmsSt: versao?.icmsSt ?? false, mva: versao?.mva ?? 0,
    cstPis: versao?.cstPis || "", pisAliquota: versao?.pisAliquota ?? 0,
    cstCofins: versao?.cstCofins || "", cofinsAliquota: versao?.cofinsAliquota ?? 0,
    ipiCst: versao?.ipiCst || "", ipiAliquota: versao?.ipiAliquota ?? 0,
    ibsAliquota: versao?.ibsAliquota ?? 0, cbsAliquota: versao?.cbsAliquota ?? 0, impostoSeletivo: versao?.impostoSeletivo ?? 0,
    beneficioCbenef: versao?.beneficioCbenef || "", observacao: versao?.observacao || "",
    vigenciaInicio: versao?.vigenciaInicio || "", vigenciaFim: versao?.vigenciaFim || "",
    fonte: versao?.fonte || "", fonteReferencia: versao?.fonteReferencia || "",
  }));
  const setH_ = (k, val) => setH((c) => ({ ...c, [k]: val }));
  const setV_ = (k, val) => setV((c) => ({ ...c, [k]: val }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  const podeSalvar = !!h.nome.trim();

  async function salvar() {
    if (!h.nome.trim()) { setErro("Informe o nome da regra."); return; }
    setErro(""); setSalvando(true);
    try {
      let ok;
      if (ehEdicao) { await api.editarHeader(regra.id, h); ok = await api.salvarVersao(versao.id, v); }
      else { ok = await api.add(h, v); }
      if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique se a migration 086 foi aplicada.");
    } finally { setSalvando(false); }
  }

  const secTitulo = "mb-2 mt-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#012E46]";
  const numInput = (label, k) => (
    <div><label className={PP_LBL}>{label}</label><input aria-label={label} type="number" step="0.01" min="0" value={v[k]} onChange={(e) => setV_(k, e.target.value)} className={PP_INP} /></div>
  );

  return (
    <FiscalModalShell titulo={ehEdicao ? `Editar regra — v${versao?.versao} (rascunho)` : "Nova regra fiscal"}
      sub="Regra global versionada — publicada fica disponível para as lojas importarem."
      erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar={podeSalvar}
      rotulo={ehEdicao ? "Salvar rascunho" : "Criar regra (rascunho)"}>
      {/* Identidade */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label htmlFor="formularios-nome-da-regra" className={PP_LBL}>Nome da regra *</label><input id="formularios-nome-da-regra" autoFocus value={h.nome} onChange={(e) => setH_("nome", e.target.value)} placeholder="Ex.: Alimentação — Simples Nacional — SP" className={PP_INP} /></div>
        <div className="sm:col-span-2"><label htmlFor="formularios-descricao" className={PP_LBL}>Descrição</label><input id="formularios-descricao" value={h.descricao} onChange={(e) => setH_("descricao", e.target.value)} placeholder="Quando usar esta regra" className={PP_INP} /></div>
        <div><label htmlFor="formularios-segmento" className={PP_LBL}>Segmento</label><select id="formularios-segmento" value={h.segmento} onChange={(e) => setH_("segmento", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{SEGMENTOS_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="formularios-regime-tributario" className={PP_LBL}>Regime tributário</label><select id="formularios-regime-tributario" value={h.regime} onChange={(e) => setH_("regime", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{REGIMES_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
      </div>

      <h4 className={secTitulo}>🧭 Contexto da operação</h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="formularios-tipo-de-operacao" className={PP_LBL}>Tipo de operação</label><select id="formularios-tipo-de-operacao" value={v.tipoOperacao} onChange={(e) => setV_("tipoOperacao", e.target.value)} className={PP_INP}>{TIPOS_OPERACAO_FISCAL.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="formularios-documento" className={PP_LBL}>Documento</label><select id="formularios-documento" value={v.modeloDocumento} onChange={(e) => setV_("modeloDocumento", e.target.value)} className={PP_INP}>{MODELOS_DOC_FISCAL.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="formularios-ambito" className={PP_LBL}>Âmbito</label><select id="formularios-ambito" value={v.ambito} onChange={(e) => setV_("ambito", e.target.value)} className={PP_INP}>{AMBITOS_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="grid grid-cols-2 gap-2">
          <div><label htmlFor="formularios-uf-origem" className={PP_LBL}>UF origem</label><select id="formularios-uf-origem" value={v.ufOrigem} onChange={(e) => setV_("ufOrigem", e.target.value)} className={PP_INP}><option value="">—</option>{UFS_BR.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div><label htmlFor="formularios-uf-destino" className={PP_LBL}>UF destino</label><select id="formularios-uf-destino" value={v.ufDestino} onChange={(e) => setV_("ufDestino", e.target.value)} className={PP_INP}><option value="">—</option>{UFS_BR.map((s) => <option key={s}>{s}</option>)}</select></div>
        </div>
        <CampoSimNao rotulo="Consumidor final?" valor={v.consumidorFinal} onChange={(x) => setV_("consumidorFinal", x)} />
        <CampoSimNao rotulo="Contribuinte de ICMS?" valor={v.contribuinteIcms} onChange={(x) => setV_("contribuinteIcms", x)} />
      </div>

      <h4 className={secTitulo}>🏷️ Classificação</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectCatalogo label="NCM" valor={v.ncmCodigo} onChange={(x) => setV_("ncmCodigo", x)} itens={catalogos.ncm} />
        <SelectCatalogo label="CEST" valor={v.cestCodigo} onChange={(x) => setV_("cestCodigo", x)} itens={catalogos.cest} />
        <SelectCatalogo label="CFOP" valor={v.cfopCodigo} onChange={(x) => setV_("cfopCodigo", x)} itens={catalogos.cfop} />
      </div>

      <h4 className={secTitulo}>💠 ICMS</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectCatalogo label="CST ICMS" valor={v.cstIcms} onChange={(x) => setV_("cstIcms", x)} itens={catalogos.cstIcms} />
        <SelectCatalogo label="CSOSN" valor={v.csosn} onChange={(x) => setV_("csosn", x)} itens={catalogos.csosn} />
        {numInput("Alíquota ICMS %", "icmsAliquota")}
        {numInput("Redução base %", "icmsReducao")}
        {numInput("FCP %", "fcpAliquota")}
        {numInput("MVA %", "mva")}
      </div>
      <CampoSimNao className="mt-2" rotulo="ICMS ST (substituição tributária)?" valor={v.icmsSt} onChange={(x) => setV_("icmsSt", x)} />

      <h4 className={secTitulo}>💵 PIS · COFINS · IPI</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectCatalogo label="CST PIS" valor={v.cstPis} onChange={(x) => setV_("cstPis", x)} itens={catalogos.cstPis} />
        {numInput("PIS %", "pisAliquota")}
        <div />
        <SelectCatalogo label="CST COFINS" valor={v.cstCofins} onChange={(x) => setV_("cstCofins", x)} itens={catalogos.cstCofins} />
        {numInput("COFINS %", "cofinsAliquota")}
        <div />
        <div><label htmlFor="formularios-cst-ipi" className={PP_LBL}>CST IPI</label><input id="formularios-cst-ipi" value={v.ipiCst} onChange={(e) => setV_("ipiCst", e.target.value)} placeholder="Ex.: 50" className={PP_INP} /></div>
        {numInput("IPI %", "ipiAliquota")}
      </div>

      <h4 className={secTitulo}>🆕 Reforma tributária (IBS · CBS · IS)</h4>
      <div className="grid gap-3 sm:grid-cols-3">
        {numInput("IBS %", "ibsAliquota")}
        {numInput("CBS %", "cbsAliquota")}
        {numInput("Imposto Seletivo %", "impostoSeletivo")}
        <div className="sm:col-span-3"><label htmlFor="formularios-beneficio-fiscal-cbenef" className={PP_LBL}>Benefício fiscal (cBenef)</label><input id="formularios-beneficio-fiscal-cbenef" value={v.beneficioCbenef} onChange={(e) => setV_("beneficioCbenef", e.target.value)} placeholder="Código do benefício, se houver" className={PP_INP} /></div>
      </div>

      <h4 className={secTitulo}>📅 Vigência e fonte</h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="formularios-vigencia-inicio" className={PP_LBL}>Vigência início</label><input id="formularios-vigencia-inicio" type="date" value={v.vigenciaInicio} onChange={(e) => setV_("vigenciaInicio", e.target.value)} className={PP_INP} /></div>
        <div><label htmlFor="formularios-vigencia-fim" className={PP_LBL}>Vigência fim</label><input id="formularios-vigencia-fim" type="date" value={v.vigenciaFim} onChange={(e) => setV_("vigenciaFim", e.target.value)} className={PP_INP} /></div>
        <div><label htmlFor="formularios-fonte-2" className={PP_LBL}>Fonte</label><select id="formularios-fonte-2" value={v.fonte} onChange={(e) => setV_("fonte", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{FONTES_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="formularios-referencia-da-fonte" className={PP_LBL}>Referência da fonte</label><input id="formularios-referencia-da-fonte" value={v.fonteReferencia} onChange={(e) => setV_("fonteReferencia", e.target.value)} placeholder="Ex.: Convênio ICMS 52/91" className={PP_INP} /></div>
        <div className="sm:col-span-2"><label htmlFor="formularios-observacao-2" className={PP_LBL}>Observação</label><input id="formularios-observacao-2" value={v.observacao} onChange={(e) => setV_("observacao", e.target.value)} className={PP_INP} /></div>
      </div>
      <p className="mt-3 rounded-xl border border-[rgba(1, 46, 70,0.15)] bg-[rgba(1, 46, 70,0.04)] px-3 py-2 text-[12px] font-semibold text-[#012E46]">Ao salvar, a versão fica em <b>rascunho</b>. Use <b>Publicar</b> na lista para disponibilizá-la às lojas — a versão publicada anterior vira “substituída” (histórico preservado).</p>
    </FiscalModalShell>
  );
}

export function FiscalTemplateModal({ template = null, api, onFechar }) {
  const ehEdicao = !!template;
  const [d, setD] = useState(() => ({ nome: template?.nome || "", segmento: template?.segmento || "", regime: template?.regime || "", uf: template?.uf || "", descricao: template?.descricao || "", fonte: template?.fonte || "", ativo: template?.ativo !== false }));
  const set = (k, v) => setD((c) => ({ ...c, [k]: v }));
  const [erro, setErro] = useState(""); const [salvando, setSalvando] = useState(false);
  async function salvar() {
    if (!d.nome.trim()) { setErro("Informe o nome do template."); return; }
    setErro(""); setSalvando(true);
    try { const ok = ehEdicao ? await api.editar(template.id, d) : await api.add(d); if (ok) onFechar(); else setErro("Não foi possível salvar. Verifique a migration 104."); }
    finally { setSalvando(false); }
  }
  return (
    <FiscalModalShell titulo={ehEdicao ? "Editar template" : "Novo template"} sub="Agrupa regras por segmento/UF/regime para sugerir às lojas."
      erro={erro} salvando={salvando} onFechar={onFechar} onSalvar={salvar} podeSalvar={!!d.nome.trim()} rotulo={ehEdicao ? "Salvar alterações" : "Criar template"}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label htmlFor="formularios-nome-do-template" className={PP_LBL}>Nome do template *</label><input id="formularios-nome-do-template" autoFocus value={d.nome} onChange={(e) => set("nome", e.target.value)} placeholder="Ex.: Hamburgueria — Simples Nacional — SP" className={PP_INP} /></div>
        <div><label htmlFor="formularios-segmento-2" className={PP_LBL}>Segmento</label><select id="formularios-segmento-2" value={d.segmento} onChange={(e) => set("segmento", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{SEGMENTOS_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="formularios-regime" className={PP_LBL}>Regime</label><select id="formularios-regime" value={d.regime} onChange={(e) => set("regime", e.target.value)} className={PP_INP}><option value="">Qualquer</option>{REGIMES_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="formularios-uf" className={PP_LBL}>UF</label><select id="formularios-uf" value={d.uf} onChange={(e) => set("uf", e.target.value)} className={PP_INP}><option value="">Qualquer</option>{UFS_BR.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="formularios-fonte-3" className={PP_LBL}>Fonte</label><select id="formularios-fonte-3" value={d.fonte} onChange={(e) => set("fonte", e.target.value)} className={PP_INP}><option value="">Selecione...</option>{FONTES_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="sm:col-span-2"><label htmlFor="formularios-descricao-2" className={PP_LBL}>Descrição</label><input id="formularios-descricao-2" value={d.descricao} onChange={(e) => set("descricao", e.target.value)} placeholder="Para que serve este template" className={PP_INP} /></div>
      </div>
      <CampoSimNao className="mt-3" rotulo="Template ativo?" valor={d.ativo} onChange={(v) => set("ativo", v)} />
      {!ehEdicao && <p className="mt-3 rounded-xl border border-[rgba(1,46,70,0.15)] bg-[rgba(1,46,70,0.04)] px-3 py-2 text-[12px] font-semibold text-[#012E46]">Depois de criar, use “▸ Regras” na lista para anexar as regras publicadas a este template.</p>}
    </FiscalModalShell>
  );
}
