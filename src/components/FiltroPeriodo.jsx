/**
 * Filtro de período único do sistema: botões lado a lado em telas largas e,
 * no celular, um botão que abre as opções em uma folha na parte de baixo.
 * `opcoes` troca os períodos e `futuro` aceita datas depois de hoje (contas a vencer).
 */
import { useEffect, useId, useState } from "react";
import { CalendarDays, Check, ChevronDown, X } from "lucide-react";
import { PERIODOS, datasIniciais, hojeISO, rotuloPeriodoSelecionado } from "../lib/periodos.js";
import { useBodyScrollLock } from "../lib/useBodyScrollLock.js";

const CAMPO = "pdv-toque mt-1 block min-h-10 w-full min-w-0 rounded-xl border border-[#D8E0E5] bg-white px-3 text-sm font-semibold text-[#012E46] outline-none focus:border-[#012E46]";
const ROTULO = "block min-w-0 text-[11px] font-semibold uppercase tracking-wide text-[#667085]";

// Rótulo e campo como irmãos (mesmo padrão dos formulários do admin, ex.:
// LojaCadastroModal), não um dentro do outro — evita que o campo de data
// herde layout de texto em linha e "desconfigure" ao abrir o seletor nativo
// no celular.
function Datas({ ini, fim, onIni, onFim, futuro }) {
  const hoje = futuro ? undefined : hojeISO();
  const idIni = useId();
  const idFim = useId();
  return (
    // Uma coluna só no celular: o widget nativo de data (dia/mês/ano + ícone)
    // tem uma largura mínima própria que não encolhe — dividido em 2 colunas
    // numa tela estreita ele espremia e vazava da caixa, deixando a folha
    // "arrastável" de lado. Em telas ≥ sm (inclusive a caixa de 320px do
    // desktop, que só aparece em lg) sobra espaço de sobra para as 2 colunas.
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <div className="min-w-0">
        <label htmlFor={idIni} className={ROTULO}>De</label>
        <input id={idIni} type="date" value={ini} max={fim || hoje} onChange={(e) => e.target.value && onIni(e.target.value)} className={CAMPO} />
      </div>
      <div className="min-w-0">
        <label htmlFor={idFim} className={ROTULO}>Até</label>
        <input id={idFim} type="date" value={fim} min={ini || undefined} max={hoje} onChange={(e) => e.target.value && onFim(e.target.value)} className={CAMPO} />
      </div>
    </div>
  );
}

export default function FiltroPeriodo({ valor, onMudar, ini = "", fim = "", onIni = () => {}, onFim = () => {}, semDatas = false, className = "", opcoes = PERIODOS, futuro = false, rotulo = "Período" }) {
  const [aberto, setAberto] = useState(false);

  // Trava a rolagem do fundo enquanto a folha está aberta no celular (mesmo
  // padrão de OrderActionsMenu/NotificationBell) — sem isso, o fundo podia
  // rolar por baixo da folha ao tocar no campo de data, "desconfigurando"
  // a tela (o dado nativo de data disputa espaço com um fundo que ainda rola).
  useBodyScrollLock(aberto);

  useEffect(() => {
    if (!aberto) return undefined;
    const tecla = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [aberto]);

  // "Datas" abre já preenchido: campo vazio valeria como "desde sempre".
  function mudar(id) {
    if (id === "periodo" && !semDatas) {
      const [de, ate] = datasIniciais(futuro);
      if (!ini) onIni(de);
      if (!fim) onFim(ate);
    }
    onMudar(id);
  }

  function escolher(id) {
    mudar(id);
    if (id !== "periodo" || semDatas) setAberto(false);
  }

  return (
    <div className={`min-w-0 ${className}`}>
      <button type="button" onClick={() => setAberto(true)} aria-haspopup="dialog" aria-expanded={aberto} data-testid="filtro-periodo"
        className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-[#D8E0E5] bg-white px-3.5 text-left text-sm font-semibold text-[#012E46] lg:hidden">
        <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 pp-cabe"><span className="text-[#667085]">{rotulo}: </span>{rotuloPeriodoSelecionado(valor, ini, fim, opcoes)}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[#667085]" aria-hidden="true" />
      </button>

      <div className="hidden flex-col items-end gap-2 lg:flex">
        <div className="flex items-center gap-3">
        {rotulo !== "Período" && <span className="text-xs font-semibold text-[#667085]" aria-hidden="true">{rotulo}</span>}
        <div role="group" aria-label={rotulo} className="inline-flex flex-wrap items-center gap-0.5 rounded-2xl border border-[var(--pp-border)] bg-[#F4F7F8] p-1">
          {opcoes.map((p) => {
            const sel = valor === p.id;
            return (
              <button key={p.id} type="button" aria-pressed={sel} onClick={() => mudar(p.id)}
                className="inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-xs font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F38525]"
                style={{ background: sel ? "#012E46" : "transparent", color: sel ? "#FFFFFF" : "#475467" }}>
                {p.id === "periodo" && <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />}
                {p.rotulo}
              </button>
            );
          })}
        </div>
        </div>
        {valor === "periodo" && !semDatas && <div className="w-80"><Datas ini={ini} fim={fim} onIni={onIni} onFim={onFim} futuro={futuro} /></div>}
      </div>

      {aberto && (
        <div className="fixed inset-0 z-[130] flex items-end justify-center bg-[#012E46]/45 lg:hidden" onClick={() => setAberto(false)} role="presentation">
          <div role="dialog" aria-modal="true" aria-label="Escolher período" onClick={(e) => e.stopPropagation()}
            // overflow-x-hidden: trava lateral definitiva — mesmo que algum
            // widget nativo (ex.: campo de data) tente vazar da caixa, a
            // folha nunca fica arrastável/rolável para os lados (overflow-y
            // sozinho deixaria overflow-x como "auto" por padrão do CSS).
            className="pp-folha max-h-[85dvh] w-full max-w-md overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-base font-semibold text-[#012E46]">{rotulo}</p>
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--pp-border)] text-[#012E46]"><X className="h-4 w-4" aria-hidden="true" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {opcoes.map((p) => {
                const sel = valor === p.id;
                return (
                  <button key={p.id} type="button" aria-pressed={sel} onClick={() => escolher(p.id)}
                    className="flex min-h-12 items-center justify-between rounded-2xl border px-3.5 text-sm font-semibold"
                    style={{ borderColor: sel ? "#012E46" : "#E1E7EB", background: sel ? "#012E46" : "#FFFFFF", color: sel ? "#FFFFFF" : "#012E46" }}>
                    {p.rotulo}
                    {sel && <Check className="h-4 w-4" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            {valor === "periodo" && !semDatas && (
              <div className="mt-3 space-y-3">
                <Datas ini={ini} fim={fim} onIni={onIni} onFim={onFim} futuro={futuro} />
                <button type="button" onClick={() => setAberto(false)} className="min-h-12 w-full rounded-2xl text-sm font-semibold" style={{ background: "#012E46", color: "#FFFFFF" }}>Aplicar</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
