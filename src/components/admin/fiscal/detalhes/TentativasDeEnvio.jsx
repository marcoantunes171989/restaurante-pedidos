// Cartões do histórico agrupados por tentativa de envio à SEFAZ.
import { camposTecnicos } from "../../../../lib/fiscal/historicoTentativas";
import { CLASSE_TITULO_MINUSCULO, CORES_POR_RESULTADO, RESPONSAVEL_PELA_ACAO, dataHoraCurta, duracaoLegivel } from "./apoioDetalhes";

/** Uma linha da lista de preparo, que vem antes da tentativa: mostra a manutenção (quem, motivo e alterações), a data renovada ou o refeito. */
export function LinhaDePreparo({ linha }) {
  const evento = linha.bruto;
  const payload = evento?.payload || {};

  if (evento?.tipo === "MANUTENCAO_FISCAL") {
    const autor = payload.usuario?.nome || payload.usuario?.email || "usuário não identificado";
    const alteracoes = Array.isArray(payload.alteracoes) ? payload.alteracoes : [];
    return (
      <li
        className="rounded-lg border border-[#F8D9A8] bg-[#FEF3E2] px-2 py-1.5 text-[12px]"
        data-testid="evento-manutencao"
      >
        <span className="font-semibold text-[#8A5200]">Manutenção fiscal</span> · {dataHoraCurta(evento.criado_em)} · por <b>{autor}</b>
        <span className="block text-[var(--pp-text-body)]">Motivo: {payload.motivo || "—"}</span>
        {alteracoes.length > 0 && (
          <ul className="mt-0.5 list-disc pl-4 text-[11px] text-[var(--pp-text-body)]">
            {alteracoes.map((a, i) => <li key={i}>{a.campo}: “{a.de || "vazio"}” → “{a.para || "vazio"}”</li>)}
          </ul>
        )}
      </li>
    );
  }
  if (evento?.tipo === "DH_EMISSAO_RENOVADA") return (
    <li className="text-[12px] text-[var(--pp-text-body)]">{dataHoraCurta(evento.criado_em)} · Data/hora de emissão renovada para o reenvio ({dataHoraCurta(payload.dhEmi)}).</li>
  );
  return (
    <li className="text-[12px] text-[var(--pp-text-body)]">
      {dataHoraCurta(evento?.criado_em)} · <span className="font-semibold">{linha.titulo}</span>{linha.texto ? ` — ${linha.texto}` : ""}
    </li>
  );
}

export function EventosPorId({ eventos, linhasPorId }) {
  return eventos.map((e) => linhasPorId.get(e.id)).filter(Boolean).map((linha) => <LinhaDePreparo key={linha.id} linha={linha} />);
}

export function CausaEProximoPasso({ analise }) {
  const caixa = "rounded-lg bg-[var(--pp-bg)] px-2 py-1.5";
  return (
    <div
      className="mt-2 grid gap-2 sm:grid-cols-2"
      data-testid="analise-tentativa"
    >
      <div className={caixa}>
        <p className={CLASSE_TITULO_MINUSCULO}>Causa provável</p>
        <p className="text-[12px] text-[var(--pp-text-body)]">{analise.causa}</p>
      </div>
      <div className={caixa}>
        <p className={CLASSE_TITULO_MINUSCULO}>O que fazer · {RESPONSAVEL_PELA_ACAO[analise.quem] || "Cliente"}</p>
        <p className="text-[12px] font-semibold text-[var(--pp-text)]">{analise.acao}</p>
      </div>
    </div>
  );
}

export function CamposTecnicosDaTentativa({ eventos }) {
  return (
    <details
      className="mt-2"
      data-testid="detalhes-tecnicos"
    >
      <summary
        className="cursor-pointer text-[12px] font-semibold text-[#012E46]"
      >Detalhes técnicos</summary>
      <div
        className="mt-1 space-y-2"
      >
        {eventos.map((e) => (
          <div
            key={e.id}
            className="rounded-lg border border-[var(--pp-border)] px-2 py-1"
          >
            <p className="text-[11px] font-semibold text-[var(--pp-text)]">{dataHoraCurta(e.criado_em)} · {e.tipo}</p>
            <dl
              className="grid gap-x-3 sm:grid-cols-[auto_1fr]"
            >
              {camposTecnicos(e).filter(([nome]) => nome !== "Evento").map(([nome, valor]) => (
                <div key={nome} className="contents">
                  <dt className="text-[11px] text-[var(--pp-text-muted)]">{nome}</dt>
                  <dd className="break-all text-[11px] text-[var(--pp-text)]">{valor}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </details>
  );
}

export function CartaoDaTentativa({ t, linhasPorId, maisRecente, mostrarPreparo }) {
  const paletaDoResultado = CORES_POR_RESULTADO[t.resultado.tipo] || CORES_POR_RESULTADO.sem_confirmacao;
  const [corDoSelo, corDaBorda] = paletaDoResultado;
  const preparo = t.preparo.map((e) => linhasPorId.get(e.id)).filter(Boolean);
  const duracao = duracaoLegivel(t.duracaoMs);
  const { resultado } = t;

  return (
    <li className={`rounded-xl border bg-white p-3 ${corDaBorda}`} data-testid="tentativa" data-numero={t.numero} data-resultado={resultado.tipo}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-[var(--pp-text)]">
          {t.consulta ? "Consulta à SEFAZ" : `Tentativa ${t.numero}`}
          {maisRecente ? <span className="ml-1 text-[11px] font-semibold text-[var(--pp-text-muted)]">(mais recente)</span> : null}
        </p>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${corDoSelo}`}>{resultado.titulo}</span>
      </div>
      <p className="text-[12px] text-[var(--pp-text-muted)]">
        {dataHoraCurta(t.inicio)}{duracao ? ` · resposta em ${duracao}` : ""}{resultado.protocolo ? ` · protocolo ${resultado.protocolo}` : ""}
      </p>
      {resultado.xMotivo && <p className="mt-1 break-words text-[12px] font-semibold text-[var(--pp-text)]">“{resultado.xMotivo}”</p>}

      {resultado.tipo !== "autorizada" && <CausaEProximoPasso analise={t.analise} />}

      {!!mostrarPreparo && preparo.length > 0 && (
        <div
          className="mt-2"
          data-testid="preparo-tentativa"
        >
          <p className={CLASSE_TITULO_MINUSCULO}>Antes desta tentativa</p>
          <ul className="mt-1 space-y-1">{preparo.map((linha) => <LinhaDePreparo key={linha.id} linha={linha} />)}</ul>
        </div>
      )}

      <CamposTecnicosDaTentativa eventos={[...t.preparo, ...t.eventos]} />
    </li>
  );
}
