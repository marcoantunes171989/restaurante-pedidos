import React, { useState } from "react";
import { CheckCircle2, Download, FileText } from "lucide-react";
import PainelDetalhe from "../../../ModalCentral.jsx";
import { mascaraNcm } from "../../../../lib/fiscal/ncm.js";
import { soDigitos } from "../../../../lib/soDigitosTexto.js";

// Modal de importação da Tabela TIPI (XLSX) para o cadastro de NCM.
// Lê o arquivo no navegador (SheetJS via import dinâmico), valida linha a
// linha e insere só NCMs completos (8 dígitos) com descrição e tipo.
export default function ImportarNcmModal({ existentes = [], importar, onFechar }) {
  const fileRef = React.useRef(null);
  const [nomeArq, setNomeArq] = useState("");
  const [analisando, setAnalisando] = useState(false);
  const [resultado, setResultado] = useState(null); // { total, validos:[], incompleto, semCampos, duplicados }
  const [erro, setErro] = useState("");
  const [importando, setImportando] = useState(false);
  const [progresso, setProgresso] = useState({ feito: 0, total: 0 });
  const [concluido, setConcluido] = useState(null);

  async function analisar(file) {
    setErro(""); setResultado(null); setConcluido(null); setNomeArq(file.name); setAnalisando(true);
    try {
      const buf = await file.arrayBuffer();
      const XLSX = await import("xlsx");
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
      let hi = aoa.findIndex((r) => r.some((c) => String(c).trim().toUpperCase() === "NCM"));
      if (hi < 0) hi = 0;
      const head = (aoa[hi] || []).map((c) => String(c).trim().toUpperCase());
      const iN = head.findIndex((h) => h === "NCM"); const cN = iN < 0 ? 0 : iN;
      const iD = head.findIndex((h) => h.startsWith("DESCRI")); const cD = iD < 0 ? 2 : iD;
      const iT = head.findIndex((h) => h.startsWith("AL")); const cT = iT < 0 ? 3 : iT;
      const existSet = new Set(existentes.map((x) => soDigitos(x.codigo)));
      const vistos = new Set();
      let total = 0, incompleto = 0, semCampos = 0, duplicados = 0; const validos = [];
      for (let i = hi + 1; i < aoa.length; i++) {
        const r = aoa[i]; if (!r || r.every((c) => String(c).trim() === "")) continue;
        total++;
        const dig = soDigitos(r[cN]); const desc = String(r[cD] || "").trim(); const tipo = String(r[cT] || "").trim();
        if (dig.length !== 8) { incompleto++; continue; }
        if (!desc || !tipo) { semCampos++; continue; }
        if (existSet.has(dig) || vistos.has(dig)) { duplicados++; continue; }
        vistos.add(dig);
        validos.push({ codigo: mascaraNcm(dig), descricao: desc, tipo });
      }
      setResultado({ total, validos, incompleto, semCampos, duplicados });
    } catch (e) { setErro("Não foi possível ler o arquivo. Confirme que é a planilha TIPI (.xlsx). " + (e.message || "")); }
    finally { setAnalisando(false); }
  }

  async function fazerImport() {
    if (!resultado?.validos.length) return;
    setImportando(true); setProgresso({ feito: 0, total: resultado.validos.length });
    const n = await importar(resultado.validos, (feito, total) => setProgresso({ feito, total }));
    setImportando(false); setConcluido(n ?? 0);
  }

  const pct = progresso.total ? Math.round((progresso.feito / progresso.total) * 100) : 0;

  return (
    <PainelDetalhe ariaLabel="Importar Tabela TIPI" icone={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true"><Download className="h-[18px] w-[18px]" /></span>}
      titulo="Importar Tabela TIPI" subtitulo="Arquivo .xlsx com colunas NCM · Descrição · Alíquota (tipo)." onFechar={onFechar}
      rodape={(
        <div className="flex gap-2 sm:justify-end">
          <button type="button" onClick={onFechar} className="h-11 rounded-xl border border-[var(--pp-border)] bg-white px-5 text-[13px] font-semibold text-[#012E46] transition hover:bg-[#F7F9FA] disabled:opacity-40">{concluido != null ? "Fechar" : "Cancelar"}</button>
          {concluido == null && (
            <button type="button" onClick={fazerImport} disabled={!resultado?.validos.length || importando || analisando} className="flex-1 h-11 rounded-xl border border-[#012E46] bg-[#012E46] px-5 text-[13px] font-semibold text-white transition hover:bg-[#0B4561] disabled:cursor-not-allowed disabled:border-[#CBD5DA] disabled:bg-[#E8EDF0] disabled:text-[#8798A1] sm:flex-none sm:min-w-[12rem]">
              {importando ? `Importando… ${pct}%` : `Importar ${resultado?.validos.length || 0} NCM(s)`}
            </button>
          )}
        </div>
      )}>
          {/* Seletor de arquivo */}
          <input ref={fileRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) analisar(f); }} />
          <button type="button" onClick={() => fileRef.current?.click()} disabled={importando}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[rgba(1, 46, 70,0.25)] bg-[rgba(1, 46, 70,0.03)] py-6 text-sm font-semibold text-[#012E46] transition hover:bg-[rgba(1, 46, 70,0.06)] disabled:opacity-50">
            <FileText className="h-4 w-4" aria-hidden="true" /> {nomeArq || "Escolher arquivo TIPI (.xlsx)"}
          </button>

          {analisando && <p className="text-sm font-semibold text-[#012E46]">Lendo e validando a planilha…</p>}
          {erro && <p className="rounded-xl border border-[rgba(200,30,74,0.24)] bg-[rgba(200,30,74,0.06)] px-3 py-2 text-xs font-semibold text-[#C81E4A]">{erro}</p>}

          {/* Análise */}
          {resultado && !concluido && (<>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.06)] p-4">
                <p className="text-2xl font-semibold text-[#2F9E52]">{resultado.validos.length}</p>
                <p className="text-xs font-semibold text-[var(--pp-text-body)]">NCM(s) válidos para importar</p>
              </div>
              <div className="rounded-xl border border-[var(--pp-border)] bg-white p-4">
                <p className="text-sm text-[var(--pp-text-muted)]">De <b className="text-[var(--pp-text)]">{resultado.total}</b> linhas no arquivo.</p>
                <ul className="mt-1 space-y-0.5 text-[12px] text-[var(--pp-text-muted)]">
                  <li>• {resultado.incompleto} ignorado(s) — NCM incompleto (capítulo/posição)</li>
                  <li>• {resultado.semCampos} ignorado(s) — sem tipo ou descrição</li>
                  <li>• {resultado.duplicados} ignorado(s) — já cadastrado / repetido</li>
                </ul>
              </div>
            </div>
            {resultado.validos.length > 0 && (
              <div className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">Prévia (primeiros 6)</p>
                <div className="space-y-1">
                  {resultado.validos.slice(0, 6).map((v) => (
                    <div key={v.codigo} className="flex items-center gap-2 text-[12px]">
                      <span className="rounded bg-[rgba(1, 46, 70,0.08)] px-1.5 py-0.5 font-semibold text-[#012E46]">{v.codigo}</span>
                      <span className="rounded bg-[rgba(243, 133, 37,0.1)] px-1.5 py-0.5 font-semibold text-[#F38525]">{v.tipo}</span>
                      <span className="min-w-0 flex-1 pp-cabe text-[var(--pp-text-body)]">{v.descricao}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {importando && (
              <div>
                <div className="mb-1 flex justify-between text-[12px] font-semibold text-[var(--pp-text-body)]"><span>Importando…</span><span>{progresso.feito} / {progresso.total} ({pct}%)</span></div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-[rgba(1, 46, 70,0.1)]"><div className="h-full rounded-full bg-[#2F9E52] transition-all duration-200" style={{ width: `${pct}%` }} /></div>
              </div>
            )}
          </>)}

          {concluido != null && (
            <div className="rounded-2xl border border-[rgba(47,158,82,0.3)] bg-[rgba(47,158,82,0.06)] p-5 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[#1F7A3D]" aria-hidden="true" />
              <p className="mt-1 text-lg font-semibold text-[#2F9E52]">{concluido} NCM(s) importado(s)!</p>
              <p className="text-[13px] text-[var(--pp-text-muted)]">Já disponíveis no cadastro de NCM e para vincular aos produtos.</p>
            </div>
          )}
    </PainelDetalhe>
  );
}
