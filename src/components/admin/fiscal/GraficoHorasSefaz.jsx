import { useEffect, useState } from "react";
import { DOCUMENTOS } from "../../../lib/fiscal/sefazMapa";
import { STATUS, SITUACOES_GRAFICO, leiturasDaUf, trechosDaLinha, resumoDaLinha, barrasDaUf } from "../../../lib/fiscal/monitorSefaz";

// ════════════════════════════════════════════════════════════
//  Últimas 24 horas da UF, um quadro por documento.
//   - Linha: situação minuto a minuto (degraus). Trecho sem leitura fica em
//     branco — nunca é desenhado como "operando".
//   - Barras: uma por hora, dividida pelos minutos lidos em cada situação.
// ════════════════════════════════════════════════════════════

const COR = { operando: "#1F7A3D", instavel: "#E59A0B", indisponivel: "#C81E4A", sem_dados: "#9AA5AD" };
// Altura de cada situação no desenho (0 = topo, 100 = base).
const NIVEL = { operando: 16, instavel: 50, indisponivel: 84 };
const NIVEIS = [["operando", "Opera"], ["instavel", "Instável"], ["indisponivel", "Fora"]];
const MIN_MS = 60 * 1000;
const JANELA = 24 * 60 * MIN_MS;

const hm = (ms) => new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaHm = (ms) => `${new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${hm(ms)}`;
const duracao = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`);
const descreverHora = (b) => (b.total ? SITUACOES_GRAFICO.filter((s) => b.partes[s]).map((s) => `${STATUS[s].rotulo} ${b.partes[s]} min`).join(" · ") : "sem leitura");

function Eixo({ agoraMs }) {
  return (
    <div className="mt-0.5 flex justify-between text-[10px] text-[var(--pp-text-muted)]" aria-hidden="true">
      {[24, 18, 12, 6].map((h) => <span key={h}>{hm(agoraMs - h * 60 * MIN_MS)}</span>)}
      <span>agora</span>
    </div>
  );
}

function Linha({ nome, leituras, trechos, agoraMs }) {
  const [ponteiro, setPonteiro] = useState(null); // instante apontado
  const inicio = agoraMs - JANELA;
  const x = (ms) => Math.min(1440, Math.max(0, ((ms - inicio) / JANELA) * 1440));
  const ultimo = leituras.at(-1);
  const sob = ponteiro == null ? null : trechos.find((t) => ponteiro >= t.de && ponteiro < t.ate) || null;
  const apontar = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width) setPonteiro(inicio + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * JANELA);
  };
  return (
    <div>
      <div className="mt-1 flex gap-1.5">
        <div className="relative h-24 w-12 shrink-0 text-[10px] text-[var(--pp-text-muted)]" aria-hidden="true">
          {NIVEIS.map(([s, rotulo]) => <span key={s} className="absolute right-0 -translate-y-1/2" style={{ top: `${NIVEL[s]}%` }}>{rotulo}</span>)}
        </div>
        <div className="relative h-24 min-w-0 flex-1 touch-pan-y" onPointerMove={apontar} onPointerDown={apontar} onPointerLeave={() => setPonteiro(null)} data-testid="linha-area">
          <svg viewBox="0 0 1440 100" preserveAspectRatio="none" className="h-full w-full" role="img"
            aria-label={`${nome}: linha da situação nas últimas 24 horas. ${ultimo ? `Último minuto lido ${hm(ultimo.t)}: ${STATUS[ultimo.status].rotulo}.` : "Sem leitura."}`}>
            {NIVEIS.map(([s]) => <line key={s} x1="0" x2="1440" y1={NIVEL[s]} y2={NIVEL[s]} stroke="#E7E9EC" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
            {trechos.map((t) => (
              <g key={t.de} data-testid="trecho" data-situacao={t.status}>
                <rect x={x(t.de)} y={NIVEL[t.status]} width={Math.max(0, x(t.ate) - x(t.de))} height={100 - NIVEL[t.status]} fill={COR[t.status]} opacity="0.12" />
                {t.emenda && <line x1={x(t.de)} x2={x(t.de)} y1={NIVEL[t.emenda]} y2={NIVEL[t.status]} stroke={COR[t.status]} strokeWidth="2" vectorEffect="non-scaling-stroke" />}
                <line x1={x(t.de)} x2={x(t.ate)} y1={NIVEL[t.status]} y2={NIVEL[t.status]} stroke={COR[t.status]} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
              </g>
            ))}
          </svg>
          {ultimo && NIVEL[ultimo.status] != null && (
            <span className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
              style={{ left: `${x(ultimo.t) / 14.4}%`, top: `${NIVEL[ultimo.status]}%`, background: COR[ultimo.status] }} aria-hidden="true" />
          )}
          {ponteiro != null && <span className="pointer-events-none absolute inset-y-0 w-px bg-[#012E46]" style={{ left: `${x(ponteiro) / 14.4}%` }} aria-hidden="true" />}
        </div>
      </div>
      <div className="pl-[54px]"><Eixo agoraMs={agoraMs} /></div>
      {ponteiro != null && (
        <p className="text-[11px] font-semibold text-[#012E46]" data-testid="grafico-leitura">{diaHm(ponteiro)} — {sob ? STATUS[sob.status].rotulo : "sem leitura"}</p>
      )}
    </div>
  );
}

function Barras({ id, nome, barras, agoraMs }) {
  const [marcada, setMarcada] = useState(null);
  const escolhida = barras.find((b) => b.hora === marcada);
  return (
    <div>
      <div className="mt-1 flex h-24 items-stretch gap-[2px]">
        {barras.map((b) => (
          <button key={b.hora} type="button" data-testid={`barra-${id}`} data-total={b.total}
            onClick={() => setMarcada(b.hora)} onMouseEnter={() => setMarcada(b.hora)} onFocus={() => setMarcada(b.hora)}
            aria-label={`${nome}, ${diaHm(b.hora)}: ${descreverHora(b)}`} title={`${diaHm(b.hora)} — ${descreverHora(b)}`}
            className={`flex min-w-0 flex-1 flex-col-reverse overflow-hidden rounded-t ${b.total ? "" : "border border-dashed border-[var(--pp-border)]"} ${marcada === b.hora ? "ring-2 ring-[#012E46]" : ""}`}>
            {SITUACOES_GRAFICO.filter((s) => b.partes[s]).map((s) => (
              <span key={s} className="block w-full" data-situacao={s} style={{ height: `${(b.partes[s] / b.total) * 100}%`, background: COR[s] }} />
            ))}
          </button>
        ))}
      </div>
      <Eixo agoraMs={agoraMs} />
      {escolhida && <p className="text-[11px] font-semibold text-[#012E46]" data-testid="grafico-leitura">{diaHm(escolhida.hora)} — {descreverHora(escolhida)}</p>}
    </div>
  );
}

function Numero({ valor, rotulo, cor }) {
  return (
    <div>
      <p className="text-[20px] font-semibold leading-tight" style={{ color: cor || "var(--pp-text)" }}>{valor}</p>
      <p className="text-[11px] text-[var(--pp-text-muted)]">{rotulo}</p>
    </div>
  );
}

export default function GraficoHorasSefaz({ uf, chamar, atualizadoEm }) {
  const [resposta, setResposta] = useState(null);
  const [formato, setFormato] = useState("linha");
  const [tabela, setTabela] = useState(false);

  // Relê a cada atualização do monitor (minuto a minuto).
  useEffect(() => {
    let vivo = true;
    chamar({ acao: "sefaz_monitor_horas", uf }).then((r) => { if (vivo) setResposta(r); });
    return () => { vivo = false; };
  }, [chamar, uf, atualizadoEm]);

  if (!resposta) return <p className="mt-3 text-[12px] text-[var(--pp-text-muted)]">Carregando o gráfico de {uf}…</p>;
  if (!resposta.ok) return <p className="mt-3 text-[12px] font-semibold text-[#8A5300]" data-testid="grafico-erro">{resposta.erro || "Não foi possível ler o gráfico."}</p>;

  const agoraMs = new Date(resposta.agora).getTime();
  const series = DOCUMENTOS.map((d) => {
    const leituras = leiturasDaUf(resposta.horas, uf, d.id, agoraMs);
    const trechos = trechosDaLinha(leituras, agoraMs);
    return { ...d, leituras, trechos, resumo: resumoDaLinha(trechos), barras: barrasDaUf(leituras, agoraMs) };
  });

  return (
    <div className="mt-2" data-testid="grafico-horas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Legenda">
          {NIVEIS.map(([s]) => (
            <li key={s} className="flex items-center gap-1 text-[11px] text-[var(--pp-text)]">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR[s] }} aria-hidden="true" />{STATUS[s].rotulo}
            </li>
          ))}
          <li className="flex items-center gap-1 text-[11px] text-[var(--pp-text)]">
            <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-[#9AA5AD]" aria-hidden="true" />Sem leitura
          </li>
        </ul>
        <div className="flex gap-1" role="group" aria-label="Tipo de gráfico">
          {[["linha", "Linha"], ["barras", "Barras"]].map(([id, rotulo]) => (
            <button key={id} type="button" aria-pressed={formato === id} onClick={() => setFormato(id)}
              className={`min-h-9 rounded-xl border px-3 text-[12px] font-semibold ${formato === id ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[#012E46]"}`}>
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {series.map(({ id, nome, leituras, trechos, resumo, barras }) => {
        const ultimo = leituras.at(-1);
        return (
          <div key={id} className="mt-3 rounded-xl border border-[var(--pp-border)] p-3" data-testid={`grafico-${id}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#012E46]">{nome}</span>
              <span className="text-[12px] text-[var(--pp-text)]" data-testid={`ultimo-${id}`}>
                {ultimo
                  ? <>Último minuto lido <strong className="font-semibold">{hm(ultimo.t)}</strong> · <strong className="font-semibold" style={{ color: ultimo.status === "instavel" ? "#8A5300" : COR[ultimo.status] }}>{STATUS[ultimo.status].rotulo}</strong></>
                  : "Nenhuma leitura nas últimas 24 h"}
              </span>
            </div>
            {resumo.total > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Numero valor={`${String(resumo.disponibilidade).replace(".", ",")}%`} rotulo="disponível no tempo lido" />
                <Numero valor={duracao(resumo.instavel)} rotulo="instável" cor={resumo.instavel ? "#8A5300" : null} />
                <Numero valor={duracao(resumo.indisponivel)} rotulo="indisponível" cor={resumo.indisponivel ? COR.indisponivel : null} />
                <Numero valor={duracao(resumo.total)} rotulo="acompanhado de 24 h" />
              </div>
            )}
            {formato === "linha"
              ? <Linha nome={nome} leituras={leituras} trechos={trechos} agoraMs={agoraMs} />
              : <Barras id={id} nome={nome} barras={barras} agoraMs={agoraMs} />}
          </div>
        );
      })}

      <button type="button" onClick={() => setTabela((v) => !v)} aria-expanded={tabela}
        className="mt-3 min-h-9 rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[12px] font-semibold text-[#012E46]">
        {tabela ? "Ocultar tabela" : "Ver em tabela"}
      </button>
      {tabela && (
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left text-[11px] text-[var(--pp-text)]">
            <thead><tr><th className="py-1 font-semibold">Hora</th>{series.map((s) => <th key={s.id} className="py-1 font-semibold">{s.nome}</th>)}</tr></thead>
            <tbody>
              {series[0].barras.map((b, i) => i).reverse().map((i) => (
                <tr key={series[0].barras[i].hora} className="border-t border-[var(--pp-border)]">
                  <td className="py-1 pr-2 whitespace-nowrap">{diaHm(series[0].barras[i].hora)}</td>
                  {series.map((s) => <td key={s.id} className="py-1 pr-2">{descreverHora(s.barras[i])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">Só há leitura nos minutos em que o monitor coletou: com a tela aberta ou com a coleta agendada configurada.</p>
    </div>
  );
}
