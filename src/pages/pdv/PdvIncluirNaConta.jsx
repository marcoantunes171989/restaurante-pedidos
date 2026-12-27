import { useMemo, useState } from "react";
import { ChefHat, Minus, Plus, Search, Trash2 } from "lucide-react";
import { formatCurrency, produtoPorPeso } from "./pdvHelpers";
import PdvOpcoesItem, { JanelaPdv } from "./PdvOpcoesItem";
import { montarItemComOpcoes, produtoTemOpcoes, somarItem } from "./pdvEscolhasItem";
import { somaDosItens } from "../../lib/valorDoItem.js";

/** Resumo das escolhas do item para a linha do carrinho. */
function detalhesDoItem(it) {
  return [
    ...(it.selectedOptions || []).map((o) => o.nome),
    ...(it.removedIngredients || []).map((n) => `Sem ${n}`),
    ...(it.extraIngredients || []).map((n) => `+ ${n}`),
    it.observation,
  ].filter(Boolean).join(" · ");
}

/**
 * Incluir produtos numa conta (mesa) já aberta, em rodada:
 * monta o carrinho com as opções de cada item e só então grava.
 *  - "Enviar à cozinha e sair": grava os itens como novo pedido da mesa (vai à cozinha) e volta ao mapa.
 *  - "Incluir na conta": ajuste de conta, sem ticket de cozinha.
 */
export default function PdvIncluirNaConta({
  products = [],
  grupos = [],
  opcoes = [],
  rotuloConta = "",
  permiteCozinha = true,
  fidelidadeAtiva = false,
  clienteIdentificado = false,
  processando = false,
  onPesarProduto,
  onEnviarCozinha,
  onIncluirNaConta,
  onFechar,
}) {
  const [busca, setBusca] = useState("");
  const [carrinho, setCarrinho] = useState([]); // [{ key, item }]
  const [configurando, setConfigurando] = useState(null); // { produto, quantidade }
  const [pontuar, setPontuar] = useState(false);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (products || [])
      .filter((p) => p.active !== false && p.disponivelHoje !== false)
      .filter((p) => !q || String(p.name || "").toLowerCase().includes(q) || String(p.category || "").toLowerCase().includes(q))
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR"));
  }, [products, busca]);

  function colocarNoCarrinho(item) {
    setCarrinho((cur) => {
      const { itens } = somarItem(cur.map((l) => l.item), item);
      // Mantém as chaves das linhas existentes; só a linha nova ganha chave.
      return itens.map((it, i) => ({ key: cur[i]?.key || `${Date.now()}-${i}`, item: it }));
    });
  }

  function escolherProduto(produto, quantidade = 1) {
    // Produto por peso: o peso vem da balança, em janela própria (o lançamento em andamento é descartado).
    if (produtoPorPeso(produto) && onPesarProduto) {
      if (carrinho.length && !window.confirm("Para pesar o prato, os itens ainda não enviados serão descartados. Continuar?")) return;
      onPesarProduto(produto, { comanda: "" });
      return;
    }
    if (produtoTemOpcoes(produto, grupos)) {
      setConfigurando({ produto, quantidade });
      return;
    }
    colocarNoCarrinho(montarItemComOpcoes(produto, { grupos, opcoes }, { quantidade }));
  }

  /** `QTD*código ou nome` (ex.: "2*0401") lança direto. */
  function tentarAtalho(valor) {
    const m = String(valor || "").trim().match(/^(\d+)\s*\*\s*(.+)$/);
    if (!m) return false;
    const qtd = Math.max(1, parseInt(m[1], 10) || 1);
    const alvo = m[2].trim().toLowerCase();
    const achado = lista.find((p) => String(p.id) === alvo || String(p.name || "").toLowerCase() === alvo)
      || lista.find((p) => String(p.name || "").toLowerCase().includes(alvo));
    if (!achado) return false;
    escolherProduto(achado, qtd);
    return true;
  }

  function mudarQtd(key, delta) {
    setCarrinho((cur) => cur
      .map((l) => (l.key === key ? { ...l, item: { ...l.item, quantity: (Number(l.item.quantity) || 1) + delta } } : l))
      .filter((l) => l.item.quantity > 0));
  }

  const total = somaDosItens(carrinho.map((l) => l.item));
  const qtdItens = carrinho.reduce((s, l) => s + (Number(l.item.quantity) || 0), 0);
  const perguntaPontos = fidelidadeAtiva && !clienteIdentificado;
  const podeEnviar = carrinho.length > 0 && !processando;

  function fechar() {
    if (carrinho.length && !window.confirm("Descartar os itens que ainda não foram enviados?")) return;
    onFechar?.();
  }

  const itens = () => carrinho.map((l) => l.item);

  if (configurando) {
    return (
      <PdvOpcoesItem
        produto={configurando.produto}
        grupos={grupos}
        opcoes={opcoes}
        inicial={{ quantidade: configurando.quantidade, escolhas: {}, extras: [], removidos: [], observacao: "" }}
        rotuloConfirmar="Adicionar ao lançamento"
        onConfirmar={(item) => { colocarNoCarrinho(item); setConfigurando(null); setBusca(""); }}
        onFechar={() => setConfigurando(null)}
      />
    );
  }

  return (
    <JanelaPdv
      titulo="Incluir produtos"
      subtitulo={rotuloConta ? `Lançamento em ${rotuloConta}` : "Lançamento na conta"}
      onFechar={fechar}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (tentarAtalho(busca)) setBusca("");
        }}
      >
        <label className="relative mb-1 block">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar produto… ou QTD*código (ex.: 2*0401)"
            data-testid="campo-produto-busca"
            autoFocus
            className="min-h-12 w-full rounded-xl border border-[var(--pp-border)] bg-white py-2 pl-10 pr-3 text-base font-semibold text-[var(--pp-text)] outline-none focus:border-[var(--pp-primary)] sm:min-h-11 sm:text-sm"
          />
        </label>
      </form>
      <p className="mb-3 px-1 text-[10px] text-[var(--pp-text-muted)]">
        Produtos com opções, adicionais ou ingredientes abrem as escolhas antes de entrar no lançamento.
      </p>

      <ul className="max-h-[34dvh] divide-y divide-[var(--pp-border)] overflow-y-auto rounded-xl border border-[var(--pp-border)] bg-white">
        {lista.map((p) => {
          const preco = p.precoPromocional != null ? Number(p.precoPromocional) : Number(p.price) || 0;
          return (
            <li key={p.id}>
              <button
                type="button"
                disabled={processando}
                onClick={() => escolherProduto(p)}
                className="flex min-h-14 w-full items-center justify-between gap-3 bg-white px-3 py-2.5 text-left transition hover:bg-[#FFF7EF] active:bg-[var(--pp-primary-soft)]"
              >
                <span className="min-w-0">
                  <span className="block pp-cabe text-sm font-semibold text-[var(--pp-text)]">{p.name}</span>
                  <span className="text-xs font-semibold text-[var(--pp-text-muted)]">
                    {p.category}{produtoTemOpcoes(p, grupos) ? `${p.category ? " · " : ""}com opções` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-primary-text)]">{formatCurrency(preco)}</span>
              </button>
            </li>
          );
        })}
        {lista.length === 0 && (
          <li className="px-3 py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum produto encontrado.</li>
        )}
      </ul>

      <section className="mt-4" aria-label="Itens deste lançamento" data-testid="lancamento-carrinho">
        <h3 className="mb-1.5 text-sm font-semibold text-[var(--pp-text)]">Neste lançamento</h3>
        {carrinho.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--pp-border)] px-3 py-4 text-center text-xs text-[var(--pp-text-muted)]">
            Nenhum item ainda. Toque num produto para incluir.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white">
            {carrinho.map((l) => (
              <li key={l.key} className="flex flex-wrap items-start justify-end gap-2 px-3 py-2" data-testid="lancamento-linha">
                <div className="min-w-0 flex-[1_1_8rem]">
                  <p className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">{l.item.name}</p>
                  {detalhesDoItem(l.item) && <p className="text-[11px] text-[var(--pp-text-muted)]">{detalhesDoItem(l.item)}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button type="button" aria-label="Diminuir quantidade" onClick={() => mudarQtd(l.key, -1)}
                    className="grid h-9 w-9 place-items-center rounded-md border border-[var(--pp-border)] bg-white">
                    {l.item.quantity <= 1 ? <Trash2 size={13} aria-hidden="true" /> : <Minus size={13} aria-hidden="true" />}
                  </button>
                  <span className="min-w-5 text-center text-xs font-semibold tabular-nums">{l.item.quantity}</span>
                  <button type="button" aria-label="Aumentar quantidade" onClick={() => mudarQtd(l.key, 1)}
                    className="grid h-9 w-9 place-items-center rounded-md border border-[var(--pp-border)] bg-white">
                    <Plus size={13} aria-hidden="true" />
                  </button>
                </div>
                <span className="w-20 shrink-0 text-right text-sm font-semibold tabular-nums text-[var(--pp-text)]">
                  {formatCurrency((Number(l.item.price) || 0) * (Number(l.item.quantity) || 0))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {perguntaPontos && carrinho.length > 0 && (
        <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-[#1F7A3D]">
          <input type="checkbox" checked={pontuar} onChange={(e) => setPontuar(e.target.checked)} />
          Identificar o cliente para pontuar nesta compra
        </label>
      )}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {permiteCozinha && (
          <button
            type="button"
            disabled={!podeEnviar}
            onClick={() => onEnviarCozinha?.(itens(), { pontuar })}
            data-testid="lancamento-enviar-cozinha"
            className="btn-laranja flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-semibold text-[#012E46] disabled:opacity-50"
          >
            <ChefHat size={16} aria-hidden="true" />
            Enviar à cozinha e sair{qtdItens ? ` · ${formatCurrency(total)}` : ""}
          </button>
        )}
        <button
          type="button"
          disabled={!podeEnviar}
          onClick={() => onIncluirNaConta?.(itens(), { pontuar })}
          data-testid="lancamento-so-conta"
          className="min-h-12 flex-1 rounded-2xl border border-[var(--pp-border)] bg-white px-4 text-sm font-semibold text-[var(--pp-text-body)] disabled:opacity-50"
        >
          Incluir na conta (sem cozinha)
        </button>
      </div>
      {permiteCozinha && (
        <p className="mt-2 text-[11px] text-[var(--pp-text-muted)]">
          “Enviar à cozinha” grava os itens na mesa, imprime o ticket só deles e volta ao mapa. “Sem cozinha” é só ajuste de valor na conta.
        </p>
      )}
    </JanelaPdv>
  );
}
