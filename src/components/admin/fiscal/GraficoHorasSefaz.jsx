import { useEffect, useState } from "react";
import { DOCUMENTOS } from "../../../lib/fiscal/sefazMapa";
import { STATUS, SITUACOES_GRAFICO, barrasDaUf, resumoDasBarras } from "../../../lib/fiscal/monitorSefaz";

// ════════════════════════════════════════════════════════════
//  Últimas 27 horas da UF: uma faixa de barras por documento. Cada barra é
//  uma hora, dividida pela proporção das leituras em cada situação. Hora sem
//  leitura fica vazia (contorno) — nunca conta como "operando".
// ════════════════════════════════════════════════════════════

const COR = { operando: "#1F7A3D", instavel: "#E59A0B", indisponivel: "#C81E4A", sem_dados: "#9AA5AD" };

const horaCurta = (ms) => `${String(new Date(ms).getHours()).padStart(2, "0")}h`;
const diaHora = (ms) => `${new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${horaCurta(ms)}`;

const descreverHora = (b) => (b.total
  ? SITUACOES_GRAFICO.filter((s) => b.partes[s]).map((s) => `${STATUS[s].rotulo}: ${b.partes[s]}`).join(" · ") + ` (${b.total} leitura${b.total > 1 ? "s" : ""})`
  : "sem leitura");

export default function GraficoHorasSefaz({ uf, chamar, atualizadoEm }) {
  const [resposta, setResposta] = useState(null);
  const [marcada, setMarcada] = useState(null); // { documento, hora }
  const [tabela, setTabela] = useState(false);

  // Relê a cada atualização do monitor (tempo real).
  useEffect(() => {
    let vivo = true;
    chamar({ acao: "sefaz_monitor_horas", uf }).then((r) => { if (vivo) setResposta(r); });
    return () => { vivo = false; };
  }, [chamar, uf, atualizadoEm]);

  if (!resposta) return <p className="mt-3 text-[12px] text-[var(--pp-text-muted)]">Carregando o gráfico de {uf}…</p>;
  if (!resposta.ok) return <p className="mt-3 text-[12px] font-semibold text-[#8A5300]" data-testid="grafico-erro">{resposta.erro || "Não foi possível ler o gráfico."}</p>;

  const agoraMs = new Date(resposta.agora).getTime();
  const series = DOCUMENTOS.map((d) => {
    const barras = barrasDaUf(resposta.horas, uf, d.id, agoraMs);
    return { ...d, barras, resumo: resumoDasBarras(barras) };
  });

  return (
    <div className="mt-3 rounded-xl border border-[var(--pp-border)] bg-white p-3" data-testid="grafico-horas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[#012E46]">{uf} · últimas 27 horas</p>
        <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Legenda">
          {SITUACOES_GRAFICO.map((s) => (
            <li key={s} className="flex items-center gap-1 text-[11px] text-[var(--pp-text)]">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COR[s] }} aria-hidden="true" />{STATUS[s].rotulo}
            </li>
          ))}
          <li className="flex items-center gap-1 text-[11px] text-[var(--pp-text)]">
            <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-[#9AA5AD]" aria-hidden="true" />Sem leitura
          </li>
        </ul>
      </div>

      {series.map(({ id, nome, barras, resumo }) => {
        const escolhida = marcada?.documento === id ? barras.find((b) => b.hora === marcada.hora) : null;
        return (
          <div key={id} className="mt-3" data-testid={`grafico-${id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-[12px] font-semibold text-[var(--pp-text)]">{nome}</span>
              <span className="text-[11px] text-[var(--pp-text-muted)]">
                {resumo.total
                  ? SITUACOES_GRAFICO.filter((s) => resumo.percentuais[s]).map((s) => `${STATUS[s].rotulo} ${resumo.percentuais[s]}%`).join(" · ") + ` · ${resumo.horasComLeitura} de 27 h com leitura`
                  : "Nenhuma leitura no período"}
              </span>
            </div>
            <div className="mt-1 flex h-16 items-stretch gap-[2px]">
              {barras.map((b) => (
                <button key={b.hora} type="button" data-testid={`barra-${id}`} data-total={b.total}
                  onClick={() => setMarcada({ documento: id, hora: b.hora })} onMouseEnter={() => setMarcada({ documento: id, hora: b.hora })} onFocus={() => setMarcada({ documento: id, hora: b.hora })}
                  aria-label={`${nome}, ${diaHora(b.hora)}: ${descreverHora(b)}`} title={`${diaHora(b.hora)} — ${descreverHora(b)}`}
                  className={`flex min-w-0 flex-1 flex-col-reverse overflow-hidden rounded-t ${b.total ? "" : "border border-dashed border-[var(--pp-border)]"} ${escolhida?.hora === b.hora ? "ring-2 ring-[#012E46]" : ""}`}>
                  {SITUACOES_GRAFICO.filter((s) => b.partes[s]).map((s) => (
                    <span key={s} className="block w-full" data-situacao={s} style={{ height: `${(b.partes[s] / b.total) * 100}%`, background: COR[s] }} />
                  ))}
                </button>
              ))}
            </div>
            <div className="mt-0.5 flex justify-between text-[10px] text-[var(--pp-text-muted)]" aria-hidden="true">
              {[0, 9, 18, 26].map((i) => <span key={i}>{i === 26 ? "agora" : horaCurta(barras[i].hora)}</span>)}
            </div>
            {escolhida && <p className="text-[11px] font-semibold text-[#012E46]" data-testid="grafico-leitura">{diaHora(escolhida.hora)} — {descreverHora(escolhida)}</p>}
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
                  <td className="py-1 pr-2 whitespace-nowrap">{diaHora(series[0].barras[i].hora)}</td>
                  {series.map((s) => <td key={s.id} className="py-1 pr-2">{descreverHora(s.barras[i])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">Só há leitura nas horas em que o monitor coletou: com a tela aberta ou com a coleta agendada configurada.</p>
    </div>
  );
}
