import { useEffect, useState } from "react";
import { Bike, X } from "lucide-react";
import { listarEntregadores, despacharPedido, mensagemDeErroEntrega } from "../../lib/entregadoresApi";

/**
 * Despacho da entrega (migration 289): o caixa escolhe o entregador; o sistema grava
 * a hora de saída e gera o código de 4 dígitos que o cliente vê no acompanhamento.
 * Não muda o status nem o pagamento do pedido.
 */
export default function PdvDespachar({ pedido, onFechar, onDespachado, notify = () => {} }) {
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(null);

  useEffect(() => {
    let vivo = true;
    listarEntregadores()
      .then((l) => { if (vivo) setLista(l.filter((e) => e.ativo)); })
      .catch((e) => { if (vivo) { setLista([]); setErro(mensagemDeErroEntrega(e)); } });
    return () => { vivo = false; };
  }, []);

  async function escolher(e) {
    if (enviando) return;
    setEnviando(e.id);
    try {
      const r = await despacharPedido(pedido.id, e.id);
      notify("success", `Pedido despachado com ${r.entregadorNome}. Código de entrega: ${r.codigo}.`);
      onDespachado?.(r);
      onFechar();
    } catch (er) {
      setErro(mensagemDeErroEntrega(er));
      setEnviando(null);
    }
  }

  const numero = String(pedido?.id || "").replace(/\D/g, "").slice(-4);
  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label="Despachar pedido" onClick={(ev) => ev.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--pp-text)]">Despachar pedido #{numero}</h2>
            <p className="text-[11px] text-[var(--pp-text-muted)]">Escolha quem vai levar. O cliente vê o nome e o código no acompanhamento.</p>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded-lg p-1 text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]"><X size={16} /></button>
        </div>
        {erro && <p role="alert" className="mb-2 text-[11px] font-semibold text-[#C81E4A]">{erro}</p>}
        {lista === null ? (
          <p className="py-4 text-center text-[12px] text-[var(--pp-text-muted)]">Carregando entregadores…</p>
        ) : lista.length === 0 ? (
          <p className="py-4 text-center text-[12px] text-[var(--pp-text-muted)]">Nenhum entregador ativo. Cadastre em Cardápio externo → Entrega e retirada.</p>
        ) : (
          <ul className="max-h-72 space-y-1.5 overflow-y-auto">
            {lista.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => escolher(e)} disabled={!!enviando}
                  className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-[var(--pp-border)] px-3 text-left text-[13px] font-semibold text-[var(--pp-text)] transition hover:border-[#012E46] disabled:opacity-60">
                  <Bike size={15} aria-hidden="true" className="shrink-0 text-[#012E46]" />
                  <span className="flex-1 truncate">{e.nome}</span>
                  {enviando === e.id && <span className="text-[11px] text-[var(--pp-text-muted)]">Despachando…</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
