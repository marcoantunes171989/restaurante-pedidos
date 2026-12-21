// Aba "Histórico": resumo, filtros e listas por tipo de evento.
import { fraseDaTentativa } from "../../../../lib/fiscal/historicoTentativas";
import { CLASSE_TITULO_MINUSCULO, OPCOES_DE_FILTRO } from "./apoioDetalhes";
import { CartaoDaTentativa, EventosPorId } from "./TentativasDeEnvio";

export function ResumoDasTentativas({ resumo }) {
  return (
    <p
      className="rounded-lg bg-white px-3 py-2 text-[12px] text-[var(--pp-text)]"
      data-testid="historico-resumo"
    >
      <b>{resumo.envios}</b> tentativa(s) de envio
      {resumo.rejeicoes
        ? <> · <b>{resumo.rejeicoes}</b> rejeição(ões) da SEFAZ</>
        : null}
      {resumo.falhasTecnicas
        ? <> · <b>{resumo.falhasTecnicas}</b> falha(s) técnica(s)</>
        : null}
      {resumo.consultas
        ? <> · <b>{resumo.consultas}</b> consulta(s)</>
        : null}
      {resumo.manutencoes
        ? <> · <b>{resumo.manutencoes}</b> manutenção(ões) fiscal(is)</>
        : null}
      {resumo.ultima
        ? <span className="block text-[var(--pp-text-muted)]">Última: {fraseDaTentativa(resumo.ultima)}</span>
        : null}
    </p>
  );
}

export function SeletorDeFiltro({ filtro, onEscolher }) {
  return (
    <div
      className="mt-2 flex flex-wrap gap-1"
      role="group"
      aria-label="Filtrar o histórico por tipo"
    >
      {OPCOES_DE_FILTRO.map(([id, rotulo]) => (
        <button key={id} type="button" aria-pressed={filtro === id} data-testid={`filtro-${id}`} onClick={() => onEscolher(id)}
          className={`rounded-full border px-3 py-1 text-[12px] font-semibold ${filtro === id ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)]"}`}>{rotulo}</button>
      ))}
    </div>
  );
}

export function ListaDeEventosSimples({ testid, espaco, eventos, linhasPorId, vazio }) {
  return (
    <ul className={`mt-2 ${espaco}`} data-testid={testid}>
      <EventosPorId eventos={eventos} linhasPorId={linhasPorId} />
      {eventos.length === 0 && <li className="text-[12px] text-[var(--pp-text-muted)]">{vazio}</li>}
    </ul>
  );
}

export function ConteudoDoHistorico({ filtro, onEscolherFiltro, grupo, resumo, manutencoes, sistema, linhasPorId }) {
  const mostrarTentativas = filtro === "tudo" || filtro === "envios";
  const mostrarDepoisDoEnvio = filtro === "tudo" && grupo.depois.length > 0;
  return (
    <>
      <ResumoDasTentativas resumo={resumo} />
      <SeletorDeFiltro filtro={filtro} onEscolher={onEscolherFiltro} />

      {mostrarTentativas && (
        <ol
          className="mt-2 space-y-2"
          data-testid="historico-tentativas"
        >
          {[...grupo.tentativas].reverse().map((t, i) => <CartaoDaTentativa key={t.numero} t={t} linhasPorId={linhasPorId} maisRecente={i === 0} mostrarPreparo={filtro === "tudo"} />)}
          {grupo.tentativas.length === 0
            ? <li className="text-[12px] text-[var(--pp-text-muted)]">Nenhuma tentativa de envio à SEFAZ registrada ainda.</li>
            : null}
        </ol>
      )}
      {mostrarDepoisDoEnvio && (
        <div
          className="mt-2"
          data-testid="historico-depois"
        >
          <p className={CLASSE_TITULO_MINUSCULO}>Depois da última tentativa (preparando a próxima)</p>
          <ul className="mt-1 space-y-1"><EventosPorId eventos={grupo.depois} linhasPorId={linhasPorId} /></ul>
        </div>
      )}
      {filtro === "manutencoes" && <ListaDeEventosSimples testid="historico-manutencoes" espaco="space-y-1.5" eventos={manutencoes} linhasPorId={linhasPorId} vazio="Nenhuma manutenção fiscal registrada nesta nota." />}
      {filtro === "sistema" && <ListaDeEventosSimples testid="historico-sistema" espaco="space-y-1" eventos={sistema} linhasPorId={linhasPorId} vazio="Nenhum evento do sistema." />}
    </>
  );
}
