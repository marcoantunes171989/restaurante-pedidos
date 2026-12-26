// Pacotes externos
import {
  cloneElement,
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Plus,
  Printer,
  Search,
  X,
  Scale,
} from "lucide-react";

// Bibliotecas, hooks e componentes compartilhados
import { pedidoCombinaBusca } from "../../lib/numeroPedido";
import {
  ehBuscaPorNumero,
  pedidoCombinaBuscaCompleta,
} from "../../lib/buscaPedido";
import { mascaraTelefone } from "../../lib/masks";
import { parciaisDaConta } from "../../lib/contaParcial";

// Módulos do PDV
import {
  categoriaDaConta,
  combinaBusca,
  contaCombinaNumero,
  formatCurrency,
  MESA_STATUS_META,
  tempoAbertoISO,
  textoBuscaConta,
} from "./pdvHelpers";

/**
 * Coluna esquerda reescrita (mockup enviado pelo usuário): uma LISTA ÚNICA de
 * todos os pedidos/mesas/comandas/delivery em aberto, com busca e filtros por
 * origem — substitui a central de atendimento em abas (Mesas/Delivery/
 * Comandas/Em aberto/Clientes) das etapas anteriores. A aba "Clientes" (busca
 * por nome/telefone/CPF e histórico) não tinha equivalente no mockup e fica
 * registrada como pendência em docs/dev/pdv-premium-v3-comparativo-e-plano.md.
 *
 * Categoria de cada conta: Mesas (`!externo` com mesa numerada), Comandas
 * (`!externo` com comanda, sem mesa numerada — ex. venda avulsa por comanda),
 * Balcão (`!externo`, sem comanda), Delivery (`externo`). O mockup também
 * mostra um chip "Pedidos por link" separado de "Delivery" — o projeto não
 * distingue hoje a origem externa (link/WhatsApp/marketplace) por pedido, só
 * "pedido externo" de forma genérica; os dois foram agrupados em "Delivery",
 * registrado como simplificação consciente (não um dado inventado).
 */
const FILTROS = [
  { id: "todos", label: "Todos", vazio: "Nenhum pedido em aberto." },
  { id: "mesa", label: "Mesas", vazio: "Nenhuma mesa com conta aberta." },
  { id: "comanda", label: "Comandas", vazio: "Nenhuma comanda aberta." },
  { id: "balcao", label: "Balcão", vazio: "Nenhuma venda de balcão aberta." },
  { id: "delivery", label: "Delivery", vazio: "Nenhum delivery em aberto." },
];

/** Recorte da grade de mesas: todas, só as disponíveis ou só as que têm conta. */
const SITUACOES_MESA = [
  { id: "todas", label: "Todas" },
  { id: "livres", label: "Disponíveis" },
  { id: "ocupadas", label: "Ocupadas" },
];

const mesaEstaLivre = (mesa) => mesa.status === "livre";

/**
 * Ficha de uma mesa na grade. Livre: quadro baixo, só número e lugares (cor verde; a situação e a
 * área seguem no título e no rótulo de acessibilidade), para caber mais mesas. Ocupada: mesma
 * altura, com o tempo aberto ao lado do número e o total embaixo. Só os avisos (conta pedida,
 * chamando, pago em parte) ganham a situação escrita e um quadro mais alto. Toque abre a conta (ocupada) ou a ficha da mesa (disponível).
 */
function FichaDaMesa({ mesa, selecionada, agora, onAbrir }) {
  const meta = MESA_STATUS_META[mesa.status] || MESA_STATUS_META.ocupada;
  const livre = mesaEstaLivre(mesa);
  const aviso = !livre && mesa.status !== "ocupada";
  const lugares = mesa.capacidade ? `${mesa.capacidade} lugares` : null;
  const total = !livre && mesa.conta ? formatCurrency(mesa.conta.total || 0) : null;
  const tempo = !livre && mesa.conta ? tempoAbertoISO(mesa.conta.aberturaISO, agora) : null;
  const apoio = (livre ? [lugares, mesa.localizacao] : [total, tempo]).filter(Boolean).join(" · ");
  // Uma informação por linha: em coluna estreita nada é cortado no meio ("R$ 36,19 · 0…").
  const linha = livre ? lugares : total;
  return (
    <button
      type="button"
      onClick={() => onAbrir(mesa)}
      data-testid="lista-unica-mesa"
      data-status={mesa.status}
      aria-pressed={selecionada}
      aria-label={`${mesa.label} · ${meta.label}${apoio ? ` · ${apoio}` : ""}`}
      title={`${mesa.label} · ${meta.label}${livre && mesa.localizacao ? ` · ${mesa.localizacao}` : ""}`}
      className={`flex h-full ${aviso ? "min-h-[76px]" : "min-h-[52px]"} py-1.5 w-full min-w-0 flex-col justify-start gap-1 rounded-xl border px-2.5 text-left transition active:scale-[0.98] ${meta.border} ${meta.card} ${selecionada ? "ring-2 ring-[#012E46]" : "hover:brightness-[0.98]"}`}
    >
      <span className="flex items-center justify-between gap-1">
        <span className={`pp-mesa-numero text-[20px] font-semibold leading-none tabular-nums ${meta.texto}`}>{String(mesa.numero).padStart(2, "0")}</span>
        {tempo ? (
          <span className={`pp-cabe text-[10px] font-semibold tabular-nums ${meta.texto}`}>{tempo.replace(/h (\d\d)min$/, "h$1")}</span>
        ) : (
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
        )}
      </span>
      <span className="min-w-0">
        {aviso && <span className={`block rounded px-1 text-[10px] font-semibold leading-tight ${meta.chip}`}>{meta.curto}</span>}
        {linha && <span className={`mt-0.5 block pp-cabe text-[10px] font-semibold tabular-nums ${livre ? "text-[var(--pp-text-muted)]" : meta.texto}`}>{linha}</span>}
      </span>
    </button>
  );
}

/** Uma linha do card da conta: texto à esquerda e valor/etiqueta à direita. */
function LinhaDoCard({ children }) {
  return <div className="flex items-center justify-between gap-2">{children}</div>;
}

/**
 * Ponte imperativa para os atalhos Alt+M/D/C/A/L (seção 6 — CashierPdv.jsx):
 * o filtro é estado interno deste componente (não tinha prop pra ser
 * controlado de fora), então os atalhos globais ficaram sem efeito até esse
 * `ref` existir — achado testando os 5 atalhos um por um em homologação.
 */
const PdvListaUnica = forwardRef(function PdvListaUnica({
  contas = [],
  busca = "",
  onBuscaChange,
  onBuscar,
  selecionadaKey,
  onSelecionar,
  onNovaVendaBalcao,
  onPesagemComanda,
  agora,
  deliveryMultiAtivo = false,
  deliveryIdsSel = [],
  onToggleDeliveryMulti,
  onSelecionarDelivery,
  parciais = [],
  onPreConta,
  blocoIfood,
  mesas = [],
  mesaLivreKey = null,
  onSelecionarMesaLivre,
  filtroInicial = "todos",
}, ref) {
  const [filtro, setFiltro] = useState(() => (FILTROS.some((f) => f.id === filtroInicial) ? filtroInicial : "todos"));
  const [situacaoMesa, setSituacaoMesa] = useState("todas");
  const buscaInputRef = useRef(null);
  useImperativeHandle(ref, () => ({
    irParaFiltro: (id) => setFiltro(id),
    focarBusca: () => buscaInputRef.current?.focus(),
  }), []);
  const categorizadas = contas.map((c) => ({ conta: c, categoria: categoriaDaConta(c) }));
  const contagens = FILTROS.reduce((acc, f) => {
    acc[f.id] = f.id === "todos" ? categorizadas.length : categorizadas.filter((x) => x.categoria === f.id).length;
    return acc;
  }, {});
  // Quantas contas de cada tipo pediram a conta: o filtro avisa sem precisar ser aberto.
  const pedindoConta = FILTROS.reduce((acc, f) => {
    acc[f.id] = categorizadas.filter((x) => x.conta.solicitada && (f.id === "todos" || x.categoria === f.id)).length;
    return acc;
  }, {});
  const filtroAtual = FILTROS.find((f) => f.id === filtro) || FILTROS[0];
  const totalVisivel = (lista) => lista.reduce((s, x) => s + (Number(x.conta.total) || 0), 0);
  function aoClicarConta(c, categoria) {
    if (categoria === "delivery" && deliveryMultiAtivo && typeof onSelecionarDelivery === "function") {
      onSelecionarDelivery(c.pedidos?.[0] || { id: c.pedidosIds?.[0], command: c.comandas?.[0] });
      return;
    }
    onSelecionar?.(c);
  }
  // Campo de busca (seção 5 da V3, "Localizar pedido") — achado testando em
  // homologação: a lista nunca filtrava pelo texto digitado, só os chips de
  // categoria funcionavam (o campo era puramente visual, sem lógica ligada).
  const porCategoria = filtro === "todos" ? categorizadas : categorizadas.filter((x) => x.categoria === filtro);
  const buscaNormalizada = busca.trim();
  // "Pedido Nº 5", "#5", "Nº 5" ou a senha "R5": só acha pelo número do pedido (sem casar dígitos de telefone/id).
  const buscaPorNumero = ehBuscaPorNumero(buscaNormalizada);
  const visiveis = buscaNormalizada
    ? porCategoria.filter((x) => {
        const pedidos = x.conta?.pedidos || [];
        // Só dígitos ("2", "02", "mesa 5", "comanda 2", "HAM-2"): acha pelo NÚMERO do pedido, da mesa ou da comanda.
        const porNumeroDaConta = contaCombinaNumero(x.conta, pedidos, buscaNormalizada);
        if (porNumeroDaConta !== null) return porNumeroDaConta;
        if (buscaPorNumero) return pedidos.some((o) => pedidoCombinaBusca(o, buscaNormalizada));
        return combinaBusca(textoBuscaConta(x.conta, pedidos), buscaNormalizada) || pedidos.some((o) => pedidoCombinaBuscaCompleta(o, buscaNormalizada));
      })
    : porCategoria;

  // Salão: mesas cadastradas (já filtradas pela busca) com situação. Sem cadastro, a lista fica como era.
  const temSalao = mesas.length > 0;
  const mesasLivres = mesas.filter(mesaEstaLivre);
  const mesasOcupadas = mesas.length - mesasLivres.length;
  const visaoMesas = temSalao && filtro === "mesa";
  const mesasDaGrade = situacaoMesa === "livres" ? mesasLivres : situacaoMesa === "ocupadas" ? mesas.filter((m) => !mesaEstaLivre(m)) : mesas;
  // Em "Todos", as disponíveis aparecem depois das contas abertas, para abrir uma mesa sem trocar de filtro.
  const livresNoTodos = temSalao && filtro === "todos" ? mesasLivres : [];
  function abrirMesa(mesa) {
    if (!mesaEstaLivre(mesa)) return aoClicarConta(mesa.conta, "mesa");
    onSelecionarMesaLivre?.(mesa);
  }
  const grade = (lista) => (
    <ul className="grid grid-cols-2 gap-1.5 p-0.5 lg:grid-cols-3">
      {lista.map((mesa) => (
        <li key={mesa.key} className="min-w-0">
          <FichaDaMesa mesa={mesa} agora={agora} onAbrir={abrirMesa}
            selecionada={mesaEstaLivre(mesa) ? mesaLivreKey === mesa.key : selecionadaKey === mesa.conta?.key} />
        </li>
      ))}
    </ul>
  );

  return (
    <section data-testid="lista-unica" className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      <h2 className="sr-only">Localizar pedido</h2>
      <form
        className="flex shrink-0 items-center"
        onSubmit={(evento) => {
          evento.preventDefault();
          onBuscar?.();
        }}
      >
        <label htmlFor="pdv-busca-global" className="sr-only">Localizar pedido</label>
        <div className="relative w-full">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
          <input
            id="pdv-busca-global"
            ref={buscaInputRef}
            value={busca}
            onChange={(evento) => onBuscaChange?.(evento.target.value)}
            placeholder="Pedido Nº, mesa, comanda ou cliente…"
            title="Localizar pedido (F2)"
            className="h-11 w-full rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] pl-8 pr-8 text-[12px] font-semibold text-[var(--pp-text)] outline-none transition placeholder:font-normal placeholder:text-[var(--pp-text-muted)] focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)]"
          />
          {busca && (
            <button type="button" onClick={() => onBuscaChange?.("")} aria-label="Limpar busca" className="absolute right-0 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-md text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]">
              <X size={13} />
            </button>
          )}
        </div>
      </form>

      {/* Grade fixa (3 colunas; 2 na coluna estreita de 768 a 1023 px): cada tipo no mesmo lugar, com a quantidade alinhada à direita. */}
      <div className="grid shrink-0 grid-cols-3 gap-1 md:grid-cols-2 lg:grid-cols-3" role="tablist" aria-label="Filtrar pedidos por origem">
        {FILTROS.map((f) => {
          const ativo = filtro === f.id;
          const mesasComTotal = f.id === "mesa" && temSalao;
          const quantidade = mesasComTotal ? `${mesasOcupadas}/${mesas.length}` : contagens[f.id];
          const temItens = mesasComTotal ? mesasOcupadas > 0 : contagens[f.id] > 0;
          const avisos = pedindoConta[f.id];
          const descricao = mesasComTotal ? `${mesasOcupadas} de ${mesas.length} mesas ocupadas` : `${f.label}: ${quantidade} em aberto`;
          return (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={ativo}
              data-testid={`lista-filtro-${f.id}`}
              onClick={() => setFiltro(f.id)}
              title={avisos > 0 ? `${descricao} · ${avisos} ${avisos === 1 ? "pediu" : "pediram"} a conta` : descricao}
              className={`relative flex min-h-11 min-w-0 items-center gap-1 rounded-lg border px-1.5 text-[11px] lg:text-[12px] font-semibold transition ${f.id === "todos" ? "md:col-span-2 lg:col-span-1" : ""} ${
                ativo ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text)] hover:border-[#012E46]"
              }`}
            >
              <span className="pp-cabe">{f.label}</span>{" "}
              <span className={`ml-auto shrink-0 rounded-full px-0.5 text-[11px] leading-5 tabular-nums ${ativo ? "bg-white/20 text-white" : temItens ? "bg-[var(--pp-bg)] text-[var(--pp-text)]" : "text-[var(--pp-text-muted)]"}`}>{quantidade}</span>
              {avisos > 0 && (
                <span data-testid={`lista-filtro-aviso-${f.id}`} className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-white bg-[#E0A100]">
                  <span className="sr-only">, {avisos} {avisos === 1 ? "pediu" : "pediram"} a conta</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      {filtro === "delivery" && typeof onToggleDeliveryMulti === "function" && (
        <button
          type="button"
          data-testid="btn-pagar-varios"
          onClick={() => onToggleDeliveryMulti(!deliveryMultiAtivo)}
          className={`min-h-11 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold ${deliveryMultiAtivo ? "bg-[#012E46] text-white" : "border border-[var(--pp-border)] text-[var(--pp-text-muted)]"}`}
        >
          {deliveryMultiAtivo ? `Pagar vários (${deliveryIdsSel.length})` : "Pagar vários"}
        </button>
      )}

      {/* Resumo do que está na lista: quantidade e valor em aberto do tipo escolhido. */}
      {!visaoMesas && visiveis.length > 0 && (
        <p className="flex shrink-0 items-center justify-between gap-2 px-0.5 text-[11px] font-semibold text-[var(--pp-text-muted)]" data-testid="lista-resumo-filtro">
          <span className="pp-cabe">{visiveis.length} {visiveis.length === 1 ? "conta aberta" : "contas abertas"}</span>
          <span className="shrink-0 tabular-nums text-[var(--pp-text)]">{formatCurrency(totalVisivel(visiveis))}</span>
        </p>
      )}

      {visaoMesas && (
        <div className="flex shrink-0 items-center gap-1.5" data-testid="lista-resumo-salao">
            <div className="flex w-full gap-1 rounded-lg bg-[var(--pp-bg)] p-0.5" role="group" aria-label="Situação das mesas">
              {SITUACOES_MESA.map((s) => {
                const n = s.id === "livres" ? mesasLivres.length : s.id === "ocupadas" ? mesasOcupadas : mesas.length;
                const ativo = situacaoMesa === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={ativo}
                    data-testid={`mesas-situacao-${s.id}`}
                    onClick={() => setSituacaoMesa(s.id)}
                    className={`flex min-h-11 flex-1 flex-col items-center justify-center gap-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-tight transition md:max-lg:px-0.5 lg:flex-row lg:gap-1 ${ativo ? "bg-[#012E46] text-white" : "text-[var(--pp-text-muted)] hover:text-[var(--pp-text)]"}`}
                  >
                    <span>{s.label}</span> <span className="tabular-nums">{n}</span>
                  </button>
                );
              })}
            </div>
        </div>
      )}

      <div className="group min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
        {/* Pedidos do iFood: ficam fora das contas (não se cobra de novo). Montado sempre, para avisar pedido novo. */}
        {blocoIfood && cloneElement(blocoIfood, { busca, oculto: filtro !== "todos" && filtro !== "delivery" })}
        {visaoMesas ? (
          mesasDaGrade.length === 0 ? (
            <div className="grid min-h-[120px] place-items-center rounded-xl border border-dashed border-[var(--pp-border)] bg-[var(--pp-surface)] px-4 py-6 text-center">
              <p className="text-[12px] font-semibold text-[var(--pp-text-muted)]">
                {situacaoMesa === "livres" ? "Nenhuma mesa disponível agora." : situacaoMesa === "ocupadas" ? "Nenhuma mesa ocupada agora." : "Nenhuma mesa encontrada."}
              </p>
            </div>
          ) : grade(mesasDaGrade)
        ) : visiveis.length === 0 && livresNoTodos.length === 0 ? (
          <div className="group-has-[[data-testid=ifood-fluxo]]:hidden grid h-full min-h-[120px] place-items-center rounded-xl border border-dashed border-[var(--pp-border)] bg-[var(--pp-surface)] px-4 py-6 text-center">
            <p className="text-[12px] font-semibold text-[var(--pp-text-muted)]">{buscaNormalizada ? "Nada encontrado para essa busca." : filtroAtual.vazio}</p>
          </div>
        ) : (
          <>
          {visiveis.length > 0 && (
          <ul className="space-y-1.5">
            {visiveis.map(({ conta: c, categoria }) => {
              const emMultiDelivery = categoria === "delivery" && deliveryMultiAtivo;
              const marcada = emMultiDelivery && c.pedidos?.[0] && deliveryIdsSel.includes(c.pedidos[0].id);
              const selecionada = emMultiDelivery ? marcada : selecionadaKey === c.key;
              const titulo = c.externo ? (c.mesa || "Delivery") : (c.comandas?.[0] && !/^mesa\b/i.test(c.mesa || "") ? (c.comandas[0].length <= 6 && /^\d+$/.test(c.comandas[0]) ? `Comanda ${c.comandas[0]}` : c.comandas[0]) : (c.mesa || "Balcão"));
              // Linha de detalhe do card (mockup, 04/12/2026): pedido + garçom (campo real,
              // quando existe) + tempo aberto; delivery mostra cliente/telefone + situação
              // de pagamento. "Nº de pessoas" seguiria aqui (seção 3.2 do mockup), mas o
              // projeto não guarda quantas pessoas estão na mesa — pendência real, não
              // inventada (ver docs/dev/pdv-premium-v3-comparativo-e-plano.md).
              // Card selecionado: cliente/telefone já estão no cabeçalho da venda — só a situação.
              const situacaoEntrega = c.solicitada ? null : "em rota"; // "a receber" já aparece no selo "Pediu a conta"
              const detalhe = c.externo
                ? (selecionada && !emMultiDelivery
                  ? [situacaoEntrega]
                  : [c.cliente || "Cliente", c.telefone ? mascaraTelefone(c.telefone) : null, situacaoEntrega]).filter(Boolean).join(" · ")
                : [
                    c.pedidosIds?.length ? `#${String(c.pedidosIds[0]).slice(-4)}` : null,
                    c.garcom ? `Garçom ${c.garcom}` : null,
                    tempoAbertoISO(c.aberturaISO, agora),
                  ].filter(Boolean).join(" · ");
              const pago = parciaisDaConta(parciais, c.pedidosIds).reduce((s, p) => s + (Number(p.valor) || 0), 0);
              return (
                <li key={c.key} className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    title={`${titulo} · ${c.solicitada ? "Pediu a conta" : "Em consumo"}`}
                                        onClick={() => aoClicarConta(c, categoria)}
                    data-testid="lista-unica-card"
                    className={`flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition ${
                      selecionada ? "border-[var(--pp-primary)] bg-[var(--pp-primary-soft)]" : "border-[var(--pp-border)] bg-[var(--pp-surface)] hover:border-[var(--pp-primary)]/40"
                    }`}
                  >
                    <LinhaDoCard>
                      <span className="pp-cabe text-[13px] font-semibold text-[var(--pp-text)]">{titulo}</span>
                      <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--pp-text)]">{formatCurrency(c.total || 0)}</span>
                    </LinhaDoCard>
                    <LinhaDoCard>
                      <span className="pp-cabe text-[10px] font-semibold text-[var(--pp-text-muted)]">{detalhe}</span>
                      {c.solicitada && (
                        <span className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#012E46]" style={{ background: "#FBEFC4" }}>Pediu a conta</span>
                      )}
                    </LinhaDoCard>
                    {pago > 0 && (
                      <span data-testid="lista-unica-parcial" className="block text-[10px] font-semibold text-[#1F7A3D]">Pago {formatCurrency(pago)} · parte em aberto</span>
                    )}
                  </button>
                  {typeof onPreConta === "function" && !emMultiDelivery && (
                    <button
                      type="button"
                      onClick={() => onPreConta(c)}
                      aria-label={`Imprimir pré-conta · ${titulo}`}
                      title="Imprimir pré-conta"
                      data-testid="lista-unica-preconta"
                      className="grid w-11 shrink-0 place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[#012E46] hover:border-[#012E46]"
                    >
                      <Printer size={17} aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          )}
          {livresNoTodos.length > 0 && (
            <div className={visiveis.length > 0 ? "mt-3" : ""} data-testid="lista-mesas-livres">
              <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]">
                <span className="h-2 w-2 rounded-full bg-[#2F9E52]" aria-hidden="true" /> Mesas disponíveis · {livresNoTodos.length}
              </h3>
              {grade(livresNoTodos)}
            </div>
          )}
          </>
        )}
      </div>

      {/* "Nova comanda" (mockup, 04/12/2026): o mockup só tem este botão de venda
          avulsa no rodapé — "Nova comanda" continua disponível pela paleta de
          funções (Ctrl+K → código 07), sem duplicar espaço com dois botões aqui. */}
      {/* Lado a lado para sobrar altura para as mesas; empilhados na coluna estreita. */}
      <div className="flex shrink-0 gap-1.5 empty:hidden md:flex-col lg:flex-row">
        {typeof onNovaVendaBalcao === "function" && (
          <button
            type="button"
            onClick={onNovaVendaBalcao}
            title="Nova venda balcão (F4)"
            data-testid="btn-nova-venda-balcao"
            className="flex h-11 min-w-0 flex-1 items-center md:flex-none lg:flex-1 justify-center gap-1.5 rounded-xl border border-dashed border-[var(--pp-border)] text-[12px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)]"
          >
            <Plus size={14} aria-hidden="true" /> Nova venda balcão
          </button>
        )}
        {/* Loja com comida por quilo: atalho para a tela própria de pesagem por comanda. */}
        {typeof onPesagemComanda === "function" && (
          <button
            type="button"
            onClick={onPesagemComanda}
            title="Pesagem por comanda (Ctrl+K → 09)"
            data-testid="btn-pesagem-comanda"
            className="flex h-11 min-w-0 flex-1 items-center md:flex-none lg:flex-1 justify-center gap-1.5 rounded-xl bg-[#012E46] text-[12px] font-semibold text-white transition hover:opacity-95"
          >
            <Scale size={14} aria-hidden="true" /> Pesagem por comanda
          </button>
        )}
      </div>
    </section>
  );
});

export default PdvListaUnica;
