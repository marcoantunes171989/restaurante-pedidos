import { useEffect, useState } from "react";
import { ArrowLeft, Bike, ChevronRight, X } from "lucide-react";
import { listarEntregadores, despacharPedido, mensagemDeErroEntrega, resumoDespacho } from "../../lib/entregadoresApi";
import { numeroPedido } from "../../lib/numeroPedido";
import { rotuloStatusPedido } from "./pdvHelpers";
import OrdersBusca from "../../components/orders/OrdersBusca";
import { pedidoCombinaBuscaCompleta } from "../../lib/buscaPedido";

/** "2x Burger, 1x Coca" — resumo curto dos itens para reconhecer o pedido. */
function resumoItens(pedido) {
  return (pedido?.items || [])
    .map((it) => `${Number(it.quantity) || 0}x ${it.name}`)
    .join(", ");
}

/**
 * Despacho da entrega (migration 289): o caixa escolhe o entregador; o sistema grava
 * a hora de saída e gera o código de 4 dígitos que o cliente vê no acompanhamento.
 * Não muda o status nem o pagamento do pedido.
 *
 * O despacho é por PEDIDO. Quando a conta tem mais de um pedido de entrega pronto
 * (mesmo cliente pediu duas vezes → mesma comanda EXT-…), primeiro o caixa escolhe
 * o pedido e depois o entregador — cada pedido sai com o seu entregador e código.
 */
export default function PdvDespachar({ pedido, pedidos, onFechar, onDespachado, notify = () => {} }) {
  const listaPedidos = pedidos?.length ? pedidos : pedido ? [pedido] : [];
  const varios = listaPedidos.length > 1;
  const [escolhidoId, setEscolhidoId] = useState(varios ? null : listaPedidos[0]?.id ?? null);
  // Resultado do despacho feito nesta janela, até o pedido voltar atualizado do banco.
  const [feitos, setFeitos] = useState({});
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [enviando, setEnviando] = useState(null);

  useEffect(() => {
    let vivo = true;
    listarEntregadores()
      .then((l) => { if (vivo) setLista(l.filter((e) => e.ativo)); })
      .catch((e) => { if (vivo) { setLista([]); setErro(mensagemDeErroEntrega(e)); } });
    return () => { vivo = false; };
  }, []);

  const escolhido = listaPedidos.find((p) => p.id === escolhidoId) || null;

  async function escolher(e) {
    if (enviando || !escolhido) return;
    setEnviando(e.id);
    try {
      const r = await despacharPedido(escolhido.id, e.id);
      notify("success", `Pedido ${numeroPedido(escolhido)} despachado com ${r.entregadorNome}. Código de entrega: ${r.codigo}.`);
      onDespachado?.(r, escolhido);
      if (varios) {
        // Volta para a lista: o caixa já pode despachar o próximo pedido.
        setFeitos((f) => ({ ...f, [escolhido.id]: { entregadorNome: r.entregadorNome, codigo: r.codigo } }));
        setEscolhidoId(null);
        setEnviando(null);
        setErro("");
      } else {
        onFechar();
      }
    } catch (er) {
      setErro(mensagemDeErroEntrega(er));
      setEnviando(null);
    }
  }

  const despachoDe = (p) => feitos[p.id] || resumoDespacho(p);
  const titulo = escolhido ? `Despachar pedido ${numeroPedido(escolhido)}` : "Qual pedido vai sair?";
  const ajuda = escolhido
    ? "Escolha quem vai levar. O cliente vê o nome e o código no acompanhamento."
    : `Esta conta tem ${listaPedidos.length} pedidos de entrega prontos. Cada um sai com o seu entregador e o seu código.`;

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4" onClick={onFechar}>
      <div role="dialog" aria-modal="true" aria-label="Despachar pedido" onClick={(ev) => ev.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 shadow-xl">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-1.5">
            {varios && escolhido && (
              <button type="button" onClick={() => { setEscolhidoId(null); setErro(""); }} disabled={!!enviando}
                aria-label="Voltar para os pedidos" data-testid="despacho-voltar"
                className="mt-0.5 rounded-lg p-1 text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)] disabled:opacity-60">
                <ArrowLeft size={16} />
              </button>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--pp-text)]">{titulo}</h2>
              <p className="text-[11px] text-[var(--pp-text-muted)]">{ajuda}</p>
            </div>
          </div>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="rounded-lg p-1 text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]"><X size={16} /></button>
        </div>
        {erro && <p role="alert" className="mb-2 text-[11px] font-semibold text-[#C81E4A]">{erro}</p>}

        {!escolhido && listaPedidos.length >= 4 && <OrdersBusca valor={busca} onChange={setBusca} chips={false} className="mb-2" placeholder="Buscar pedido por Pedido Nº, cliente, item…" />}

        {!escolhido ? (
          <ul className="max-h-80 space-y-1.5 overflow-y-auto" data-testid="despacho-lista-pedidos">
            {listaPedidos.filter((p) => pedidoCombinaBuscaCompleta(p, busca)).map((p) => {
              const d = despachoDe(p);
              const st = rotuloStatusPedido(p.status);
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => { setEscolhidoId(p.id); setErro(""); }} data-testid="despacho-pedido"
                    className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-[var(--pp-border)] px-3 py-2 text-left transition hover:border-[#012E46]">
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="text-[13px] font-semibold tabular-nums text-[var(--pp-text)]">{numeroPedido(p)}</span>
                        <span className={`rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase ${st.chip}`}>{st.label}</span>
                      </span>
                      <span className="block truncate text-[11px] text-[var(--pp-text-body)]">{resumoItens(p) || "Sem itens"}</span>
                      {d && (
                        <span className="block truncate text-[11px] font-semibold text-[#012E46]" data-testid="despacho-pedido-saiu">
                          Saiu com {d.entregadorNome}{d.codigo ? ` · código ${d.codigo}` : ""}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-[var(--pp-text-muted)]">{d ? "Trocar" : "Despachar"}</span>
                    <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-[var(--pp-text-muted)]" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : lista === null ? (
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
