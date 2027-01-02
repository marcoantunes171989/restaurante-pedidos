import { useEffect, useState } from "react";
import { PrimeButton, CAMPO_INPUT_CLS, CAMPO_LABEL_CLS } from "../Prime";
import { TURNOS_PADRAO, buscarTurnos, erroDosTurnos, motivoDosTurnos, salvarTurnos } from "../../lib/turnosDoDia.js";
import { GrupoConfig, LinhaConfig } from "./LayoutConfig";

// Parâmetros › Análise de vendas: horários de almoço, tarde e noite, por empresa (migration 419).
const iguais = (a, b) => a.every((t, i) => t.inicio === b[i].inicio && t.fim === b[i].fim);

export default function TurnosDoDia({ supabase, lojaId, podeEditar = false }) {
  const [salvos, setSalvos] = useState(null); // null = carregando ou banco sem a 419
  const [turnos, setTurnos] = useState(TURNOS_PADRAO);
  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    let ativo = true;
    buscarTurnos(supabase, lojaId)
      .then((t) => { if (!ativo) return; setFalhou(false); setSalvos(t); if (t) setTurnos(t); })
      .catch(() => { if (ativo) setFalhou(true); });
    return () => { ativo = false; };
  }, [supabase, lojaId, tentativa]);

  if (!salvos && !falhou) return null;

  const mudar = (i, campo, valor) => { setTurnos((lista) => lista.map((t, j) => (j === i ? { ...t, [campo]: valor } : t))); setAviso(null); };
  const trocar = (lista) => { setTurnos(lista); setAviso(null); };

  async function salvar(e) {
    e.preventDefault();
    const erro = erroDosTurnos(turnos);
    if (erro) { setAviso({ erro: true, texto: erro }); return; }
    setSalvando(true);
    try {
      const novos = await salvarTurnos(supabase, lojaId, turnos);
      setSalvos(novos); setTurnos(novos);
      setAviso({ texto: "Turnos salvos. A Análise Gerencial já usa os novos horários." });
    } catch (falha) {
      setAviso({ erro: true, texto: motivoDosTurnos(falha) });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar} data-testid="turnos-do-dia">
      <GrupoConfig titulo="Análise de vendas">
        <LinhaConfig titulo="Turnos do dia" descricao="Horários usados em “Turnos do dia”, na Análise Gerencial."
          detalhe="O turno pode passar da meia-noite, como 18:00 às 02:00. Venda fora dos três turnos aparece em “Outros horários”. Só muda o relatório: nada muda nas vendas nem no caixa.">
          {!salvos ? (
            <p role="alert" className="text-[13px] text-[var(--pp-text-body)]">Não foi possível ler os turnos.{" "}
              <button type="button" onClick={() => setTentativa((n) => n + 1)} className="min-h-[44px] font-semibold text-[#012E46] underline">Tentar novamente</button>
            </p>
          ) : (
            <>
              {turnos.map((t, i) => (
                <fieldset key={t.id} disabled={!podeEditar || salvando} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[88px_1fr_1fr]">
                  <legend className="sr-only">{t.nome}</legend>
                  <span aria-hidden="true" className="col-span-2 text-sm font-semibold text-[#012E46] sm:col-span-1 sm:pb-3">{t.nome}</span>
                  {[["inicio", "Início"], ["fim", "Fim"]].map(([campo, rotulo]) => (
                    <label key={campo} className="block min-w-0">
                      <span className={CAMPO_LABEL_CLS}>{rotulo}</span>
                      <input type="time" required className={CAMPO_INPUT_CLS} value={t[campo]} data-testid={`turno-${t.id}-${campo}`}
                        onChange={(e) => mudar(i, campo, e.target.value)} />
                    </label>
                  ))}
                </fieldset>
              ))}
              {aviso && <p role={aviso.erro ? "alert" : "status"} className={`text-[13px] font-semibold ${aviso.erro ? "text-[var(--pp-danger)]" : "text-[var(--pp-success)]"}`}>{aviso.texto}</p>}
              {podeEditar ? (
                <div className="flex flex-wrap items-center justify-end gap-3">
                  {!iguais(turnos, TURNOS_PADRAO) && <PrimeButton variante="ghost" className="mr-auto" disabled={salvando} onClick={() => trocar(TURNOS_PADRAO)}>Usar horários padrão</PrimeButton>}
                  {!iguais(turnos, salvos) && <PrimeButton variante="ghost" disabled={salvando} onClick={() => trocar(salvos)}>Descartar</PrimeButton>}
                  <PrimeButton type="submit" disabled={salvando || iguais(turnos, salvos)}>{salvando ? "Salvando…" : "Salvar turnos"}</PrimeButton>
                </div>
              ) : <p className="text-[13px] text-[var(--pp-text-muted)]">Só o administrador altera os turnos.</p>}
            </>
          )}
        </LinhaConfig>
      </GrupoConfig>
    </form>
  );
}
