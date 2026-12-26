// Pacotes externos
import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Search,
} from "lucide-react";

// Módulos do PDV
import { formatCurrency } from "./pdvHelpers";
import { Janela } from "../../components/caixa/ui.jsx";
import { CAMPO } from "../../components/caixa/estilos.js";

// Consulta de preço (F3), conforme o mockup de 04/12/2026. É só leitura: jamais coloca item na
// conta (para isso existe o botão "Adicionar item" em PdvVendaCentro.jsx). O operador confere
// preço, estoque e disponibilidade sem mexer na venda em andamento, e a janela abre até sem
// conta selecionada.

const norm = (v) => String(v ?? "").toLowerCase();
const LIMITE_RESULTADOS = 30;

/** Produtos ativos que combinam com a busca (nome, categoria ou código); sem busca, ordem alfabética. */
function produtosDaConsulta(produtos, busca) {
  const termo = norm(busca).trim();
  const ativos = (produtos || []).filter((produto) => produto.active !== false);
  const porNome = (a, b) => norm(a.name).localeCompare(norm(b.name), "pt-BR");
  if (!termo) return [...ativos].sort(porNome).slice(0, LIMITE_RESULTADOS);
  const posicaoDoTermo = (produto) => {
    const posicao = norm(produto.name).indexOf(termo);
    return posicao === -1 ? 999 : posicao;
  };
  return ativos
    .filter((p) => norm(p.name).includes(termo) || norm(p.category).includes(termo) || String(p.id).includes(termo))
    .sort((a, b) => (posicaoDoTermo(a) - posicaoDoTermo(b)) || porNome(a, b))
    .slice(0, LIMITE_RESULTADOS);
}

function precoDe(p) {
  return p?.precoPromocional != null ? Number(p.precoPromocional) : Number(p?.price) || 0;
}

function estoqueTexto(p) {
  if (!p?.controlaEstoque) return null;
  return `Estoque: ${Number(p.estoque) || 0}`;
}

function adicionaisTexto(p) {
  const itens = Array.isArray(p?.adicionais) ? p.adicionais.filter((a) => a?.nome) : [];
  if (itens.length === 0) return null;
  const primeiro = itens[0];
  const precoAd = Number(primeiro.preco) || 0;
  const rotulo = `${primeiro.nome} ${precoAd > 0 ? formatCurrency(precoAd) : "grátis"}`;
  return `Adicionais: ${rotulo}${itens.length > 1 ? ` +${itens.length - 1}` : ""}`;
}

function cardapioTexto(p) {
  return p?.visivelExterno || p?.visivelQr || p?.visivelTablet
    ? "Disponível no cardápio digital"
    : "Só venda interna";
}

export default function PdvConsultaPreco({ products = [], onFechar }) {
  const [busca, setBusca] = useState("");
  const [selecionado, setSelecionado] = useState(0);
  const inputRef = useRef(null);

  // Toda vez que a busca muda, a seleção volta pro primeiro resultado — feito
  // aqui, junto da troca do texto (nunca num efeito reagindo a ela), pra não
  // disparar uma renderização em cascata.
  function mudarBusca(valor) {
    setBusca(valor);
    setSelecionado(0);
  }

  const lista = useMemo(() => produtosDaConsulta(products, busca), [products, busca]);

  useEffect(() => { inputRef.current?.focus(); }, []);

  useEffect(() => {
    const tratarTecla = (evento) => {
      const { key } = evento;
      if (key === "Escape") { evento.preventDefault(); onFechar?.(); return; }
      if (key === "ArrowDown") { evento.preventDefault(); setSelecionado((i) => Math.min(lista.length - 1, i + 1)); return; }
      if (key === "ArrowUp") { evento.preventDefault(); setSelecionado((i) => Math.max(0, i - 1)); return; }
      if (key === "Enter") { evento.preventDefault(); mudarBusca(""); inputRef.current?.focus(); }
    };
    window.addEventListener("keydown", tratarTecla);
    return () => window.removeEventListener("keydown", tratarTecla);
  }, [lista.length, onFechar]);

  const atual = lista[selecionado] || null;
  const outros = lista.filter((_, i) => i !== selecionado);

  return (
    <Janela titulo="Consulta de preço" tecla="F3" camada="z-[120]" onFechar={onFechar} rodape={(
        <div className="hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[var(--pp-text-muted)] sm:flex">
          <span className="inline-flex items-center gap-1"><kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 py-0.5 font-semibold">↑↓</kbd> navega</span>
          <span className="inline-flex items-center gap-1"><kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 py-0.5 font-semibold">Enter</kbd> nova consulta</span>
          <span className="inline-flex items-center gap-1"><kbd className="rounded border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 py-0.5 font-semibold">Esc</kbd> fecha</span>
        </div>
    )}
      badges={<span className="rounded-full border border-[#F38525] bg-white px-2.5 py-0.5 text-xs font-semibold text-[var(--pp-laranja)]">Só consulta · não entra na venda</span>}>
      <div>
          <label className="relative mb-2 block">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
            <input
              ref={inputRef}
              autoFocus
              value={busca}
              onChange={(evento) => mudarBusca(evento.target.value)}
              placeholder="Buscar produto por nome, código ou categoria…"
              data-testid="consulta-preco-busca"
              className={`${CAMPO} !border-2 !border-[#012E46]/30 !pl-10`}
            />
          </label>

          {atual ? (
            <div className="rounded-xl bg-[#EEF4F7] p-3">
              <div className="flex gap-3">
                {/* Sem foto, não reserva o quadrado: o espaço fica para o texto. */}
                {atual.imageUrl && (
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[var(--pp-border)] bg-white">
                    <img src={atual.imageUrl} alt={atual.name} className="h-full w-full object-cover" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="pp-cabe text-xs font-semibold text-[var(--pp-text-muted)]">
                    Cód. {String(atual.id).padStart(4, "0")}{atual.category ? ` · ${atual.category}` : ""}
                  </p>
                  <h3 className="pp-titulo-item pp-cabe text-base font-semibold text-[var(--pp-text)]">{atual.name}</h3>
                  <p className="text-3xl font-semibold tabular-nums text-[#012E46]">{formatCurrency(precoDe(atual))}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {estoqueTexto(atual) && (
                      <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[var(--pp-text-body)]">{estoqueTexto(atual)}</span>
                    )}
                    {adicionaisTexto(atual) && (
                      <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[var(--pp-text-body)]">{adicionaisTexto(atual)}</span>
                    )}
                    <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[var(--pp-text-body)]">{cardapioTexto(atual)}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <p className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-8 text-center text-sm text-[var(--pp-text-muted)]">
              {busca.trim() ? `Nenhum produto encontrado para "${busca.trim()}".` : "Nenhum produto cadastrado."}
            </p>
          )}

          {outros.length > 0 && (
            <ul className="mt-2 divide-y divide-[var(--pp-border)] rounded-xl border border-[var(--pp-border)] bg-white">
              {outros.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setSelecionado(lista.indexOf(p))}
                    className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-1.5 text-left hover:bg-[#FFF7EF]"
                  >
                    <span className="pp-cabe text-sm font-semibold text-[var(--pp-text)]">
                      {p.name} <span className="font-normal text-[var(--pp-text-muted)]">· {String(p.id).padStart(4, "0")}</span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(precoDe(p))}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </Janela>
  );
}
