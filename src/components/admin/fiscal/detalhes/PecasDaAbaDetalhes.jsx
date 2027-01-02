// Blocos da aba "Detalhes": validação na SEFAZ, baixa do número, explicação e ações da tela.
import { linhaDoHistorico } from "../../../../lib/fiscal/notasFiscais";
import { CLASSE_TITULO_MINUSCULO, CLASSE_CAIXA_CLARA, CLASSE_COR_FALHA, CLASSE_COR_SUCESSO, dataHoraCurta } from "./apoioDetalhes";
import { CarregandoTexto } from "../../../Estados.jsx";
import { PrimeButton } from "../../../Prime.jsx";

export function ValidacaoNaSefaz({ ultimaConferencia, conferencia, onConferir }) {
  const linhaConferida = ultimaConferencia ? linhaDoHistorico(ultimaConferencia) : null;
  return (
    <div className={CLASSE_CAIXA_CLARA} data-testid="validacao-sefaz">
      <p className={CLASSE_TITULO_MINUSCULO}>Validação na base nacional da SEFAZ</p>
      <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">Esta nota é definitiva: o XML, a chave e o protocolo não podem ser alterados. Para confirmar que ela consta como válida na SEFAZ, confira abaixo (a conferência só lê e fica registrada no histórico).</p>
      {linhaConferida && (
        <p className={`mt-1 text-xs font-semibold ${linhaConferida.falha ? CLASSE_COR_FALHA : CLASSE_COR_SUCESSO}`} data-testid="ultima-conferencia">
          Última conferência {dataHoraCurta(linhaConferida.quando)}: {linhaConferida.texto}
        </p>
      )}
      {!linhaConferida && <p className="mt-1 text-xs text-[var(--pp-text-muted)]">Ainda não conferida nesta tela.</p>}
      {conferencia.texto && <p role="status" className={`mt-1 text-xs font-semibold ${conferencia.ok ? CLASSE_COR_SUCESSO : CLASSE_COR_FALHA}`} data-testid="resultado-conferencia">{conferencia.texto}</p>}
      <PrimeButton variante="ghost" compacto className="mt-2" carregando={!!conferencia.ocupado} onClick={onConferir} data-testid="btn-conferir-sefaz">
        {conferencia.ocupado ? "Consultando a SEFAZ…" : "Conferir na SEFAZ"}
      </PrimeButton>
    </div>
  );
}

export function BaixaDoNumero({ nota, baixa }) {
  return (
    <div className={CLASSE_CAIXA_CLARA} data-testid="baixa-numero">
      <p className={CLASSE_TITULO_MINUSCULO}>{nota.protocolo ? "Número inutilizado na SEFAZ" : "Número não usado"}</p>
      {baixa
        ? <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">{dataHoraCurta(baixa.criado_em)} · {linhaDoHistorico(baixa).texto}</p>
        : <CarregandoTexto rotulo="Carregando o registro…" className="mt-0.5" />}
    </div>
  );
}

export function ExplicacaoDoStatus({ explicacao }) {
  const erro = explicacao.tom === "erro";
  return (
    <div className={`mt-2 rounded-lg border px-3 py-2 ${erro ? "border-[var(--pp-danger-border)] bg-[var(--pp-danger-soft)]" : "border-[#F8D9A8] bg-[#FEF3E2]"}`} data-testid="explicacao-nota">
      <p className={`text-[13px] font-semibold ${erro ? CLASSE_COR_FALHA : "text-[#8A5200]"}`}>{explicacao.titulo}</p>
      <p className="mt-0.5 text-xs text-[var(--pp-text-body)]">{explicacao.causa}</p>
      {explicacao.passos.length > 0 && (
        <ul className="mt-1 list-disc pl-4 text-xs font-semibold text-[var(--pp-text)]">
          {explicacao.passos.map((passo) => <li key={passo}>{passo}</li>)}
        </ul>
      )}
    </div>
  );
}

export function AcoesDestaTela({ tentativas }) {
  return (
    <>
      <p className={`mt-3 ${CLASSE_TITULO_MINUSCULO}`}>Ações feitas nesta tela</p>
      <ol className="mt-1 space-y-1.5" data-testid="tentativas-lista">
        {tentativas.map((acao, i) => (
          <li key={`${acao.quando}-${i}`} className="flex gap-2 text-xs">
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${acao.ok ? "bg-[var(--pp-success)]" : "bg-[var(--pp-danger)]"}`} aria-hidden="true" />
            <span className="min-w-0">
              <span className="font-semibold text-[var(--pp-text)]">{acao.acao}</span>
              <span className="text-[var(--pp-text-muted)]"> · {dataHoraCurta(acao.quando)}</span>
              <span className="block break-words text-[var(--pp-text-body)]">{acao.texto}</span>
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}
