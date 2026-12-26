import {
  ABAS_DA_MANUTENCAO,
  CLASSE_ACAO_CLARA,
  CLASSE_ACAO_ESCURA,
  CLASSE_COR_ERRO,
  CLASSE_ROTULO_MINUSCULO,
  dataHoraBrasil,
} from "./apoioManutencao";
import { CarregandoTexto } from "../../../Estados.jsx";

export function AbaDoXml({ xml }) {
  return (
    <div
      className="mt-2"
      data-testid="manutencao-xml"
    >
      <p
        className="text-[11px] text-[var(--pp-text-muted)]"
      >Prévia do XML da nota com as suas alterações (sem assinatura; a assinatura é feita ao transmitir).</p>
      {xml.erro
        ? <p className={`mt-1 text-[12px] font-semibold ${CLASSE_COR_ERRO}`}>Com estas alterações o XML não pode ser montado: {xml.erro}</p>
        : (
          <pre className="mt-1 max-h-[380px] overflow-auto whitespace-pre rounded-lg border border-[var(--pp-border)] bg-white p-2 text-[11px] leading-snug text-[var(--pp-text)]">{xml.texto}</pre>
        )}
    </div>
  );
}

export function AbaDoLog({ log, carregando }) {
  const vazio = !carregando && !log.erro && log.linhas.length === 0;
  return (
    <div
      className="mt-2"
      data-testid="manutencao-log"
    >
      {carregando && <CarregandoTexto rotulo="Carregando o log…" />}
      {log.erro && <p className="text-[12px] text-[var(--pp-laranja)]">{log.erro}</p>}
      {vazio && <p className="text-[12px] text-[var(--pp-text-muted)]">Nenhuma manutenção registrada nesta nota.</p>}
      <ol
        className="space-y-2"
      >
        {log.linhas.map((linha) => (
          <li key={linha.id} className="rounded-lg border border-[var(--pp-border)] bg-white px-2 py-1.5 text-[12px]">
            <span className="font-semibold text-[var(--pp-text)]">{dataHoraBrasil(linha.quando)}</span>
            <span className="block break-words text-[var(--pp-text-body)]">{linha.texto}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ResultadoDaGravacao({ resultado }) {
  const cor = resultado.ok ? "text-[#1F7A3D]" : CLASSE_COR_ERRO;
  return <p role="status" data-testid="manutencao-resultado" className={`mt-2 text-[12px] font-semibold ${cor}`}>{resultado.texto}</p>;
}

export function EscolhaDeAba({ aba, onEscolher }) {
  return (
    <div
      className="inline-flex max-w-full flex-wrap overflow-hidden rounded-xl border border-[var(--pp-border)]"
      role="group"
      aria-label="Seções da manutenção"
    >
      {ABAS_DA_MANUTENCAO.map(([id, rotulo]) => (
        <button key={id} type="button" aria-pressed={aba === id} onClick={() => onEscolher(id)} className={`px-3 py-1.5 text-[12px] font-semibold max-[360px]:px-2 ${aba === id ? "bg-[#012E46] text-white" : "bg-white text-[var(--pp-text-body)]"}`}>{rotulo}</button>
      ))}
    </div>
  );
}

function ResumoDasAlteracoes({ aplicado, temErro }) {
  const total = aplicado.aplicadas.length;
  return (
    <>
      <p
        className="text-[12px] font-semibold text-[var(--pp-text)]"
        data-testid="manutencao-resumo"
      >
        {total ? `${total} alteração(ões) a gravar` : "Nenhuma alteração ainda."}
        {!temErro ? "" : ` · ${aplicado.erros.length} campo(s) com erro`}
      </p>
      {total > 0 && (
        <ul
          className="mt-1 list-disc pl-4 text-[11px] text-[var(--pp-text-body)]"
        >
          {aplicado.aplicadas.map((a) => (
            <li key={a.caminho}>{a.rotulo}: “{a.de || "vazio"}” → “{a.para || "vazio"}”</li>
          ))}
        </ul>
      )}
    </>
  );
}

// Rodapé: resumo das alterações, motivo e botões de gravação.
export function RodapeDaManutencao({ aplicado, temErro, motivo, onMotivo, salvando, pode, resultado, temEdicoes, onGravar, onDescartar }) {
  return (
    <div
      className="mt-3 rounded-lg border border-[var(--pp-border)] bg-white p-2"
      data-testid="manutencao-rodape"
    >
      <ResumoDasAlteracoes aplicado={aplicado} temErro={temErro} />
      <label className="mt-2 block">
        <span className={CLASSE_ROTULO_MINUSCULO}>Motivo da manutenção (obrigatório, fica no log)</span>
        <input type="text" value={motivo} onChange={(e) => onMotivo(e.target.value)} placeholder="Ex.: NCM do lanche estava errado (rejeição 778)" data-testid="manutencao-motivo"
          className="mt-0.5 min-h-9 w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 text-[13px] text-[var(--pp-text)] outline-none focus:border-[#012E46]"
        />
      </label>
      <div
        className="mt-2 flex flex-wrap gap-2"
      >
        <button type="button" className={CLASSE_ACAO_ESCURA} disabled={!pode} onClick={() => onGravar(true)} data-testid="manutencao-gravar-transmitir">{salvando === "transmitir" ? "Gravando e transmitindo…" : "Gravar e transmitir novamente"}</button>
        <button type="button" className={CLASSE_ACAO_CLARA} disabled={!pode} onClick={() => onGravar(false)} data-testid="manutencao-gravar">{salvando === "gravar" ? "Gravando…" : "Só gravar"}</button>
        <button type="button" className={CLASSE_ACAO_CLARA} disabled={!!salvando || !temEdicoes} onClick={onDescartar}>Descartar alterações</button>
      </div>
      {resultado && <ResultadoDaGravacao resultado={resultado} />}
    </div>
  );
}
