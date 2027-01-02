import { brl, hora, prazoDeAceite, rotuloEntrega, rotuloPagamento } from "../../lib/ifood";
import { botao, botaoLeve, campo, chip } from "./estilosIfood";

function Vinculo({ item, produtos, onVincular, ocupado }) {
  return (
    <label className="mt-1 block text-[11px] font-semibold text-[#8A5200]">
      Sem produto na loja (nota e estoque não funcionam)
      <select className={campo} disabled={ocupado} value="" onChange={(e) => e.target.value && onVincular(Number(e.target.value))} aria-label={`Vincular ${item.name}`}>
        <option value="">Vincular a um produto…</option>
        {produtos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  );
}

export default function CartaoIfood({ pedido: p, coluna, agora, produtos, ocupado, temNota, podeReceber, emissaoLigada, situacao, onAceitar, onRecusar, onPronto, onDespachar, onVincular, onNota, onEstornoResolvido }) {
  const prazo = coluna === "novos" ? prazoDeAceite(p.confirmar_ate, agora) : null;
  const cancelado = p.status === "cancelado";
  const nomeDoBotao = p.tipo === "DELIVERY" ? (p.entregue_por === "MERCHANT" ? "Saiu para entrega" : "Entregue ao motoboy") : "Entregue ao cliente";
  return (
    <article className={`rounded-xl border bg-white p-3 ${p.estorno_pendente ? "border-[var(--pp-danger)]" : "border-[var(--pp-border)]"}`} data-testid="cartao-ifood">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-[#012E46]">#{p.numero_ifood || p.id}{p.teste && <span className={`${chip} ml-1.5`}>teste</span>}</p>
          <p className="break-words text-[13px] text-[var(--pp-text)]">{p.cliente}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[14px] font-semibold tabular-nums text-[var(--pp-text)]">{brl(p.total)}</p>
          {prazo
            ? <p className={`text-[12px] font-semibold tabular-nums ${prazo.urgente ? "text-[var(--pp-danger)]" : "text-[var(--pp-text-muted)]"}`}>aceitar em {prazo.texto}</p>
            : <p className="text-[12px] text-[var(--pp-text-muted)]">{hora(p.criado_em)}</p>}
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        {situacao && <span className={`${chip} !border-[#012E46] !text-[#012E46]`}>{situacao}</span>}
        <span className={chip}>{rotuloEntrega(p)}</span>
        {p.codigo_retirada && <span className={chip}>código {p.codigo_retirada}</span>}
        {p.agendado_para && <span className={chip}>agendado {hora(p.agendado_para)}</span>}
        {cancelado && <span className={`${chip} !border-[var(--pp-danger)] !text-[var(--pp-danger)]`}>cancelado</span>}
      </div>
      <ul className="mt-2 space-y-1 border-t border-[var(--pp-border)] pt-2">
        {(p.itens || []).map((it, i) => (
          <li key={i} className="text-[13px] text-[var(--pp-text)]">
            <span className="font-semibold">{it.quantity}×</span> {it.name}
            {it.selectedOptions?.length > 0 && <span className="block pl-5 text-[12px] text-[var(--pp-text-body)]">{it.selectedOptions.map((o) => o.nome).join(", ")}</span>}
            {it.observation && <span className="block pl-5 text-[12px] font-semibold text-[#8A5200]">{it.observation}</span>}
            {it.semVinculo && !cancelado && <Vinculo item={it} produtos={produtos} ocupado={ocupado} onVincular={(id) => onVincular(p, i, id)} />}
          </li>
        ))}
      </ul>
      {p.observacao && <p className="mt-2 text-[12px] font-semibold text-[#8A5200]">{p.observacao}</p>}
      <p className={`mt-2 text-[12px] font-semibold ${p.pagamento_tipo === "online" ? "text-[var(--pp-success)]" : "text-[#8A5200]"}`}>{rotuloPagamento(p)}</p>
      {p.aviso && <p role="status" className="mt-1 text-[12px] font-semibold text-[var(--pp-danger)]">{p.aviso}</p>}
      {p.estorno_pendente && (
        <div className="mt-1.5">
          <p className="text-[12px] font-semibold text-[var(--pp-danger)]">A venda já estava fechada: faça o estorno em Vendas e cancele a nota, se houver.</p>
          <button type="button" className={`${botaoLeve} mt-1`} disabled={ocupado || !podeReceber} onClick={() => onEstornoResolvido(p)}>Já estornei</button>
        </div>
      )}

      {coluna === "novos" && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${botao} flex-1`} disabled={ocupado} onClick={() => onAceitar(p)}>Aceitar</button>
          <button type="button" className={botaoLeve} disabled={ocupado} onClick={() => onRecusar(p)}>Recusar</button>
        </div>
      )}
      {coluna === "preparo" && (
        <div className="mt-3 flex gap-2">
          {p.pedido_id
            ? onPronto && <button type="button" className={`${botao} flex-1`} disabled={ocupado} onClick={() => onPronto(p)}>Marcar pronto</button>
            : <p className="flex-1 self-center text-[12px] text-[var(--pp-text-muted)]">Entra na cozinha {p.preparar_em ? `às ${hora(p.preparar_em)}` : "em instantes"}.</p>}
          {p.pedido_id && !onPronto && <p className="flex-1 self-center text-[12px] text-[var(--pp-text-muted)]">Aguardando a cozinha.</p>}
          <button type="button" className={botaoLeve} disabled={ocupado} onClick={() => onRecusar(p)}>Cancelar</button>
        </div>
      )}
      {coluna === "prontos" && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${botao} flex-1`} disabled={ocupado || !podeReceber} onClick={() => onDespachar(p)}>{nomeDoBotao}</button>
          <button type="button" className={botaoLeve} disabled={ocupado} onClick={() => onRecusar(p)}>Cancelar</button>
        </div>
      )}
      {coluna === "finalizados" && !cancelado && p.pago_em && (
        temNota
          ? <p className="mt-2 text-[12px] font-semibold text-[var(--pp-success)]">Nota fiscal registrada</p>
          : emissaoLigada && <button type="button" className={`${botaoLeve} mt-3 w-full`} disabled={ocupado} onClick={() => onNota(p)}>Emitir NFC-e / NF-e</button>
      )}
    </article>
  );
}
