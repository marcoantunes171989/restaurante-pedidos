// ════════════════════════════════════════════════════════════
//  LojaHorarioFuncionamento — editor da grade semanal (Operação)
//
//  Fonte única: tab_lojas.funcionamento. Suporta grade unificada (interno =
//  externo) ou separada por canal, múltiplos intervalos por dia e virada de
//  meia-noite. Validação via horarioFuncionamentoService (não recalcula no JSX).
//  Paleta light oficial. Sem dependências novas.
// ════════════════════════════════════════════════════════════

import { Circle, CircleDot, Copy, Plus, X } from "lucide-react";
import { useState } from "react";
import { DIAS, DIAS_ROTULO, validarGrade, gradeVazia } from "../../../lib/horarioFuncionamentoService";
import { PrimeButton, BotaoIcone } from "../../Prime.jsx";

const TIME = "rounded-lg border border-[var(--pp-border)] bg-white px-2 py-1.5 text-sm text-[var(--pp-text)] outline-none focus:border-[#012E46]";
const TIME_ERR = "border-[var(--pp-danger)] focus:border-[var(--pp-danger)]";

const gradeIgual = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});

// Uma linha (dia) — módulo-escopo para não criar componente durante o render.
function DiaLinha({ dia, intervalos, erros, readOnly, onToggle, onSetIv, onAddIv, onRemoveIv, onCopiar }) {
  const aberto = intervalos.length > 0;
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="min-w-[72px] text-[13px] font-semibold text-[#012E46]">{DIAS_ROTULO[dia]}</span>
          <button type="button" disabled={readOnly} onClick={() => onToggle(dia, !aberto)} aria-pressed={aberto}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${aberto ? "border-[#012E46] bg-[rgba(1,46,70,0.06)] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]"} ${readOnly ? "opacity-60" : ""}`}>
            {aberto ? "Aberto" : "Fechado"}
          </button>
        </div>
        {aberto && !readOnly && (
          <PrimeButton onClick={() => onCopiar(dia)} variante="ghost" compacto><Copy className="h-3.5 w-3.5" aria-hidden="true" />Copiar para todos</PrimeButton>
        )}
      </div>
      {aberto && (
        <div className="mt-2 space-y-2">
          {intervalos.map((iv, idx) => {
            const erro = erros[`${dia}:${idx}`];
            return (
              <div key={idx}>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor={`h-${dia}-${idx}-a`}>Abertura {DIAS_ROTULO[dia]} intervalo {idx + 1}</label>
                  <input id={`h-${dia}-${idx}-a`} type="time" disabled={readOnly} aria-invalid={!!erro} value={iv.abre} onChange={(e) => onSetIv(dia, idx, "abre", e.target.value)} className={`${TIME}${erro ? " " + TIME_ERR : ""}`} />
                  <span className="text-[var(--pp-text-muted)]">às</span>
                  <label className="sr-only" htmlFor={`h-${dia}-${idx}-f`}>Fechamento {DIAS_ROTULO[dia]} intervalo {idx + 1}</label>
                  <input id={`h-${dia}-${idx}-f`} type="time" disabled={readOnly} aria-invalid={!!erro} value={iv.fecha} onChange={(e) => onSetIv(dia, idx, "fecha", e.target.value)} className={`${TIME}${erro ? " " + TIME_ERR : ""}`} />
                  {!readOnly && intervalos.length > 1 && (
                    <BotaoIcone perigo onClick={() => onRemoveIv(dia, idx)} aria-label="Remover intervalo"><X className="h-4 w-4" aria-hidden="true" /></BotaoIcone>
                  )}
                </div>
                {erro && <p className="mt-1 text-xs font-semibold text-[var(--pp-danger)]">{erro}</p>}
              </div>
            );
          })}
          {!readOnly && <PrimeButton onClick={() => onAddIv(dia)} variante="ghost" compacto><Plus className="h-3.5 w-3.5" aria-hidden="true" />Adicionar intervalo</PrimeButton>}
        </div>
      )}
    </div>
  );
}

function GradeSemanal({ grade, erros, readOnly, canal, onChange }) {
  const setDia = (dia, intervalos) => onChange({ ...grade, [dia]: intervalos });
  const toggle = (dia, aberto) => setDia(dia, aberto ? [{ abre: "18:00", fecha: "23:00" }] : []);
  const setIv = (dia, idx, campo, valor) => setDia(dia, (grade[dia] || []).map((iv, i) => i === idx ? { ...iv, [campo]: valor } : iv));
  const addIv = (dia) => setDia(dia, [...(grade[dia] || []), { abre: "18:00", fecha: "23:00" }]);
  const removeIv = (dia, idx) => setDia(dia, (grade[dia] || []).filter((_, i) => i !== idx));
  const copiar = (dia) => { const base = grade[dia] || []; const nova = {}; for (const d of DIAS) nova[d] = base.map((iv) => ({ ...iv })); onChange(nova); };
  return (
    <div className="space-y-2" role="group" aria-label={`Grade ${canal}`}>
      {DIAS.map((dia) => (
        <DiaLinha key={dia} dia={dia} intervalos={grade[dia] || []} erros={erros} readOnly={readOnly}
          onToggle={toggle} onSetIv={setIv} onAddIv={addIv} onRemoveIv={removeIv} onCopiar={copiar} />
      ))}
    </div>
  );
}

function LojaHorarioFuncionamento({ value, onChange, modoUso = "ambos", readOnly = false }) {
  const f = value || {};
  const [subaba, setSubaba] = useState(modoUso === "externo" ? "externo" : "interno");
  const [confirmarUnificar, setConfirmarUnificar] = useState(false);

  const setF = (patch) => onChange({ ...f, ...patch });
  const errInterno = validarGrade(f.interno || {}).erros;
  const errExterno = validarGrade(f.externo || {}).erros;

  function escolherUnificado(unificado) {
    if (!unificado) {
      // Separado: parte da grade atual (interna) copiada para os dois (FASE 37).
      const base = f.interno && Object.keys(f.interno).length ? f.interno : f.externo;
      onChange({ ...f, unificado: false, interno: JSON.parse(JSON.stringify(base || gradeVazia())), externo: JSON.parse(JSON.stringify(base || gradeVazia())) });
      return;
    }
    // Unificar: se as grades divergem, pedir qual usar (FASE 38 — sem perda silenciosa).
    if (!gradeIgual(f.interno, f.externo)) { setConfirmarUnificar(true); return; }
    setF({ unificado: true });
  }
  function aplicarUnificado(fonte) {
    const base = fonte === "externo" ? f.externo : f.interno;
    onChange({ ...f, unificado: true, interno: JSON.parse(JSON.stringify(base || gradeVazia())), externo: JSON.parse(JSON.stringify(base || gradeVazia())) });
    setConfirmarUnificar(false);
  }

  // Regra de canal por modo de uso:
  //   INTERNO → só Interno ativo (Externo desativado)
  //   EXTERNO → só Externo ativo (Interno desativado)
  //   AMBOS   → os dois ativos (permite iguais ou diferentes)
  const soUmCanal = modoUso === "interno" || modoUso === "externo";
  const canalUnico = modoUso === "externo" ? "externo" : "interno";

  return (
    <section className="rounded-xl border border-[var(--pp-border)] bg-white p-4">
      <h4 className="text-[13px] font-semibold uppercase tracking-wide text-[#012E46]">Horário de funcionamento</h4>
      <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Fonte única do horário da empresa. O cardápio externo e o atendimento interno consultam esta configuração.</p>

      {soUmCanal ? (
        <div className="mt-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold text-[var(--pp-text)]">{canalUnico === "externo" ? "Atendimento Externo" : "Atendimento Interno"}</p>
            <span className="rounded-full bg-[rgba(21,128,61,0.12)] px-2 py-0.5 text-xs font-semibold text-[var(--pp-success-text)]">Ativo</span>
            <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-xs font-semibold text-[var(--pp-text-muted)]">{canalUnico === "externo" ? "Interno desativado" : "Externo desativado"}</span>
          </div>
          <p className="mb-2 text-xs text-[var(--pp-text-muted)]">No modo <b>{modoUso === "externo" ? "Externo" : "Interno"}</b>, apenas o atendimento {canalUnico} está ativo. Para configurar os dois canais, mude o Modo de uso para <b>Ambos</b>.</p>
          {canalUnico === "externo"
            ? <GradeSemanal grade={f.externo || {}} erros={errExterno} readOnly={readOnly} canal="externo" onChange={(g) => setF({ externo: g })} />
            : <GradeSemanal grade={f.interno || {}} erros={errInterno} readOnly={readOnly} canal="interno" onChange={(g) => setF({ interno: g })} />}
        </div>
      ) : (
        <>
          {/* Unificado x separado — só no modo Ambos (os dois canais ativos) */}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row" role="radiogroup" aria-label="Modo dos horários">
            {[["true", "Usar os mesmos horários para Interno e Externo"], ["false", "Configurar horários diferentes"]].map(([v, rot]) => {
              const sel = String(f.unificado === true) === v;
              return (
                <button key={v} type="button" role="radio" aria-checked={sel} disabled={readOnly} onClick={() => escolherUnificado(v === "true")}
                  className={`flex-1 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition ${sel ? "border-[#012E46] bg-[rgba(1,46,70,0.06)] text-[#012E46]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text)] hover:bg-[#F9FAFB]"} ${readOnly ? "opacity-60" : ""}`}>
                  {sel ? <CircleDot className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" /> : <Circle className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}{rot}
                </button>
              );
            })}
          </div>

          {/* Confirmação ao unificar grades divergentes (FASE 38) */}
          {confirmarUnificar && (
            <div className="mt-3 rounded-xl border border-[rgba(243,133,37,0.4)] bg-[rgba(243,133,37,0.08)] p-3">
              <p className="text-xs font-semibold text-[#012E46]">Qual horário deseja usar como padrão?</p>
              <p className="text-xs text-[var(--pp-text-muted)]">As grades Interno e Externo estão diferentes. Escolha qual será aplicada aos dois.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <PrimeButton onClick={() => aplicarUnificado("interno")} compacto>Usar Interno</PrimeButton>
                <PrimeButton onClick={() => aplicarUnificado("externo")} compacto>Usar Externo</PrimeButton>
                <PrimeButton onClick={() => setConfirmarUnificar(false)} variante="ghost" compacto>Cancelar</PrimeButton>
              </div>
            </div>
          )}

          {/* Grades */}
          {f.unificado ? (
            <div className="mt-3">
              <p className="mb-2 text-xs font-semibold text-[var(--pp-text)]">Funcionamento geral</p>
              <GradeSemanal grade={f.interno || {}} erros={errInterno} readOnly={readOnly} canal="geral" onChange={(g) => setF({ interno: g, externo: g })} />
            </div>
          ) : (
            <div className="mt-3">
              <div role="tablist" aria-label="Canais" className="mb-2 flex gap-1 border-b border-[var(--pp-border)]">
                {[["interno", "Atendimento Interno"], ["externo", "Atendimento Externo"]].map(([id, rot]) => (
                  <button key={id} role="tab" aria-selected={subaba === id} type="button" onClick={() => setSubaba(id)}
                    className={`border-b-2 px-3 py-2 text-xs font-semibold transition ${subaba === id ? "border-[#012E46] text-[#012E46]" : "border-transparent text-[var(--pp-text-muted)] hover:text-[var(--pp-text)]"}`}>{rot}</button>
                ))}
              </div>
              {subaba === "interno"
                ? <GradeSemanal grade={f.interno || {}} erros={errInterno} readOnly={readOnly} canal="interno" onChange={(g) => setF({ interno: g })} />
                : <GradeSemanal grade={f.externo || {}} erros={errExterno} readOnly={readOnly} canal="externo" onChange={(g) => setF({ externo: g })} />}
            </div>
          )}
        </>
      )}
      <p className="mt-2 text-xs text-[var(--pp-text-muted)]">Fuso: {f.timezone || "America/Sao_Paulo"}. Intervalos que viram a meia-noite (ex.: 18:00 às 02:00) são suportados.</p>
    </section>
  );
}

export default LojaHorarioFuncionamento;
