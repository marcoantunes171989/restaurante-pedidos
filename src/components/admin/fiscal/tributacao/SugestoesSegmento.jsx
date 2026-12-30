import { useState } from "react";
import { CAMPO_LABEL_CLS, CAMPO_SELECT_CLS, EmptyState, PrimeButton } from "../../../Prime";
import { AcaoDaLinha, CLASSE_LINHA, CLASSE_LISTA, Situacao } from "../../../Lista.jsx";
import { UFS_BR, REGIMES_FISCAIS, SEGMENTOS_FISCAIS } from "../../../../lib/centralFiscal.js";

// Sugestões por segmento (Fase 4): a loja informa segmento/UF/regime e vê
// templates compatíveis da Central para importar de uma vez. Referência.
export default function LojaFiscalSugestoes({ templates = [], templateRegras = [], regras = [], publicadaDe, importadaDe, api, lojaId = null }) {
  const chave = `pp_perfil_fiscal_${lojaId || "x"}`;
  const [perfil, setPerfil] = useState(() => {
    try { return JSON.parse(localStorage.getItem(chave)) || { segmento: "", uf: "", regime: "" }; }
    catch { return { segmento: "", uf: "", regime: "" }; } // localStorage indisponível
  });
  const setP = (k, v) => {
    const n = { ...perfil, [k]: v };
    try { localStorage.setItem(chave, JSON.stringify(n)); } catch { /* localStorage indisponível */ }
    setPerfil(n);
  };
  // Um template é compatível quando cada campo informado do perfil casa (ou o
  // template não restringe aquele campo).
  const combina = (t) => t.ativo !== false
    && (!perfil.segmento || !t.segmento || t.segmento === perfil.segmento)
    && (!perfil.uf || !t.uf || t.uf === perfil.uf)
    && (!perfil.regime || !t.regime || t.regime === perfil.regime);
  const compativeis = templates.filter(combina);
  const regrasDoTemplate = (tplId) => templateRegras.filter((tr) => tr.templateId === tplId)
    .map((tr) => regras.find((r) => r.id === tr.regraId)).filter((r) => r && r.status === "publicada");

  async function importarTemplate(tpl) {
    for (const r of regrasDoTemplate(tpl.id)) {
      const pub = publicadaDe(r.id); if (!pub) continue;
      await api.importar({ regraGlobalId: r.id, regraNome: r.nome, versao: pub.versao, snapshot: pub });
    }
  }
  const selCls = CAMPO_SELECT_CLS;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="sugestoes-segmento-segmento" className={CAMPO_LABEL_CLS}>Segmento</label>
          <select id="sugestoes-segmento-segmento" value={perfil.segmento} onChange={(e) => setP("segmento", e.target.value)} className={selCls}><option value="">Todos</option>{SEGMENTOS_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="sugestoes-segmento-uf" className={CAMPO_LABEL_CLS}>UF</label>
          <select id="sugestoes-segmento-uf" value={perfil.uf} onChange={(e) => setP("uf", e.target.value)} className={selCls}><option value="">Todas</option>{UFS_BR.map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="sugestoes-segmento-regime-tributario" className={CAMPO_LABEL_CLS}>Regime tributário</label>
          <select id="sugestoes-segmento-regime-tributario" value={perfil.regime} onChange={(e) => setP("regime", e.target.value)} className={selCls}><option value="">Todos</option>{REGIMES_FISCAIS.map((s) => <option key={s}>{s}</option>)}</select></div>
      </div>

      <p className="text-[13px] text-[var(--pp-text-muted)]">São conjuntos de regras para importar de uma vez, só como referência. Confirme o enquadramento com o contador antes de emitir.</p>

      {compativeis.length === 0 ? (
        <EmptyState titulo="Nenhuma sugestão para este perfil" dica="Ajuste o perfil acima ou aguarde a Central publicar sugestões para o seu segmento." />
      ) : (
        compativeis.map((t) => {
          const rs = regrasDoTemplate(t.id);
          return (
            <section key={t.id} className="space-y-3" aria-label={t.nome}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold text-[#012E46]">{t.nome}</h2>
                  <p className="text-[13px] text-[var(--pp-text-muted)]">{[t.segmento, t.regime, t.uf, rs.length === 1 ? "1 regra" : `${rs.length} regras`].filter(Boolean).join(" · ")}</p>
                </div>
                {rs.length > 0 && <PrimeButton onClick={() => importarTemplate(t)} variante="ghost" aria-label={`Importar todas de ${t.nome}`}>Importar todas</PrimeButton>}
              </div>
              {rs.length > 0 && (
                <ul className={CLASSE_LISTA}>
                  {rs.map((r) => {
                    const imp = importadaDe(r.id); const pub = publicadaDe(r.id);
                    return (
                      <li key={r.id} className={CLASSE_LINHA}>
                        <p className="min-w-0 flex-1 break-words text-sm font-medium text-[var(--pp-text)]">{r.nome}</p>
                        {imp ? <Situacao tom="ok">Importada</Situacao>
                          : <AcaoDaLinha onClick={() => pub && api.importar({ regraGlobalId: r.id, regraNome: r.nome, versao: pub.versao, snapshot: pub })} aria-label={`Importar ${r.nome}`}>Importar</AcaoDaLinha>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
