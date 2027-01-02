// Um recebimento por inteiro: valores, o que aconteceu em ordem e a validação do financeiro (migration 404).
import ModalCentral from "../../../components/ModalCentral.jsx";
import { PrimeButton } from "../../../components/Prime.jsx";
import { AvisoErro, Carregando, Cartao, Dado } from "../../../components/graficos/Graficos.jsx";
import { buscarRecebimento, mensagemDaAuditoria, resumoDosAlertas, textoDasFormas, textoDoTipo, trilhaDoRecebimento } from "../../../lib/auditoriaRecebimentos.js";
import { formatCurrency } from "../../../lib/formatCurrency.js";
import { dataHora } from "../../../lib/relatorios/historicos.js";
import { useConsulta } from "../relatorios/useConsulta.js";

const PONTOS = { feito: "bg-[#012E46]", ok: "bg-[var(--pp-success)]", perigo: "bg-[var(--pp-danger)]", falta: "border-2 border-[#F38525] bg-white" };
const SELOS = { validar: ["A validar", "bg-[#E8EDF0] text-[#012E46]"], aguarda: ["Aguarda tesouraria", "bg-[#FFF4E5] text-[#012E46]"], validado: ["Validado", "bg-[#ECFDF3] text-[var(--pp-success)]"] };

/** O resultado da última ação, sempre à vista: no pé da lista ou da janela. */
export function AvisoDaAuditoria({ aviso }) {
  const erro = aviso?.tipo === "erro";
  return (
    <>
      <div role="status">{aviso && !erro && <p className="rounded-xl border border-[#15803D]/30 bg-[#ECFDF3] px-4 py-2.5 text-[13px] font-semibold text-[var(--pp-success)]">{aviso.texto}</p>}</div>
      {erro && <p role="alert" className="rounded-xl border border-[#DC2626]/40 bg-[#FDF2F5] px-4 py-2.5 text-[13px] font-semibold text-[#7A1230]">{aviso.texto}</p>}
    </>
  );
}

export default function DetalheDoRecebimento({ supabase, lojaId, referencia, ocupado, aviso, onFechar, onValidar, onDesfazer }) {
  const { dados: d, erro, atualizar } = useConsulta(() => buscarRecebimento(supabase, lojaId, referencia), `${lojaId}|${referencia}`);
  const agir = (acao) => async () => { await acao(d); atualizar(); };
  const [selo, corDoSelo] = SELOS[d?.situacao] || [];
  const trilha = d ? trilhaDoRecebimento(d) : [];
  const v = d?.venda;
  return (
    <ModalCentral ariaLabel={`Recebimento ${referencia}`} titulo={referencia} subtitulo={d ? `Recebido em ${dataHora(d.quando)}` : null} tamanho="md" onFechar={onFechar}
      badges={selo ? <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${corDoSelo}`}>{selo}</span> : null}
      rodape={(
        <>
        <div className={aviso ? "mb-3" : ""}><AvisoDaAuditoria aviso={aviso} /></div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {d?.situacao === "validado" && d.gestao && <PrimeButton variante="danger" className="min-h-11 sm:mr-auto" disabled={ocupado} onClick={agir(onDesfazer)}>Desfazer a validação</PrimeButton>}
          <PrimeButton variante="ghost" className="min-h-11" onClick={onFechar}>Fechar</PrimeButton>
          {d?.situacao === "validar" && !d.proprio && <PrimeButton className="min-h-11" disabled={ocupado} onClick={agir(onValidar)}>Marcar como conferido</PrimeButton>}
        </div>
        </>
      )}>
      {erro ? <AvisoErro mensagem={mensagemDaAuditoria(erro)} onTentar={atualizar} /> : !d ? <Carregando rotulo="Carregando o recebimento…" /> : (
        <div className="space-y-3">
          <Cartao titulo={`${formatCurrency(d.valor)} em ${textoDasFormas(d.formas)}`} descricao={textoDoTipo(d)}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Dado rotulo="Conta">{d.mesa || "—"}</Dado>
              <Dado rotulo="Cliente">{d.cliente || "Não identificado"}</Dado>
              <Dado rotulo="Caixa">{d.caixa || "Sem caixa"}</Dado>
              <Dado rotulo="Quem recebeu">{d.operador || "—"}</Dado>
              {v && <Dado rotulo="Total da conta">{formatCurrency(v.total)}</Dado>}
              {v && Number(v.desconto) > 0 && <Dado rotulo="Desconto">{formatCurrency(v.desconto)}</Dado>}
              {v && Number(v.acrescimo) > 0 && <Dado rotulo="Acréscimo">{formatCurrency(v.acrescimo)}</Dado>}
            </dl>
            {d.alertas.length > 0 && <p className="mt-3 rounded-lg bg-[#FFF4E5] px-3 py-2 text-[13px] font-semibold text-[#012E46]">Atenção: {resumoDosAlertas(d)}</p>}
            {d.situacao === "validar" && d.proprio && <p className="mt-3 text-[13px] text-[var(--pp-text-muted)]">Você recebeu ou conferiu a tesouraria deste recebimento. Outra pessoa precisa validar.</p>}
          </Cartao>
          <Cartao titulo="O que aconteceu">
            <ol data-testid="trilha">
              {trilha.map((e, i) => (
                <li key={i} className="grid grid-cols-[0.75rem_minmax(0,1fr)] gap-x-3">
                  <span aria-hidden="true" className="flex flex-col items-center"><span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${PONTOS[e.tom]}`} />{i < trilha.length - 1 && <span className="w-0.5 flex-1 bg-[var(--pp-border)]" />}</span>
                  <div className={`min-w-0 break-words text-[13px] ${i < trilha.length - 1 ? "pb-4" : ""}`}>
                    <p className="font-semibold text-[var(--pp-text)]">{e.titulo}</p>
                    {e.quando && <p className="text-xs text-[var(--pp-text-muted)]">{dataHora(e.quando)}</p>}
                    {e.linhas.map((l) => <p key={l} className="text-[var(--pp-text-muted)]">{l}</p>)}
                  </div>
                </li>
              ))}
            </ol>
          </Cartao>
          {d.itens.length > 0 && (
            <Cartao titulo="Pedido da conta">
              <ul className="divide-y divide-[var(--pp-border)] text-[13px]">
                {d.itens.map((it, i) => <li key={i} className="flex justify-between gap-4 py-2"><span className="min-w-0 break-words">{Number(it.quantidade).toLocaleString("pt-BR", { maximumFractionDigits: 3 })} × {it.nome}</span><span className="shrink-0 tabular-nums">{formatCurrency(it.total)}</span></li>)}
              </ul>
            </Cartao>
          )}
        </div>
      )}
    </ModalCentral>
  );
}
