// Cozinha (KDS): layout enxuto para tablet/TV e celular.
// Só a camada visual — tempo real, setores, avanço de status, entrega com
// trava de pagamento e cancelamento seguem as regras do app.
// Paleta: azul-petróleo predominante; laranja só em detalhes (pedido
// atrasado, observações, aviso de pagamento).
import { Bike, Check, Maximize, MessageCircle, Minimize, ShoppingBag, Timer, Utensils, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { LogoPP } from "../components/BrandLogo";
import { CAMPO_INPUT_CLS, PrimeButton, PrimeModal } from "../components/Prime.jsx";
import OrdersBusca from "../components/orders/OrdersBusca";
import SeloIfood from "../components/orders/SeloIfood";
import SeloWhatsapp from "../components/orders/SeloWhatsapp";
import { pedidoCombinaBuscaCompleta } from "../lib/buscaPedido";
import {
  identificacaoPedido,
  pedidoDoWhatsapp,
  rotuloComanda,
  rotuloComandaOuContato,
  rotuloMesa,
  rotuloNumeroPedido,
} from "../lib/numeroPedido";
import { useBuscaPersistida } from "../lib/useBuscaPersistida";
import { whatsappAutomaticoApi } from "../lib/whatsappAutomatico";
import { MOTIVOS_DE_CANCELAMENTO } from "../lib/motivosCancelamento.js";
import { nomesDasOpcoes, pedidoAguardandoPagamento } from "./pedidoUtil";
import { entrarTelaCheia, sairTelaCheia } from "./telaCheia";

const MINUTOS_PARA_ATRASO = 20; // sem finalizar: o pedido é marcado como atrasado
const MINUTOS_PARA_ALERTA = 10; // a partir daqui o cronômetro já avisa (laranja claro)
const MINUTOS_COMO_NOVO = 2; // pedido que acabou de chegar ganha o selo "Novo"

const chaveDoSetorSalvo = (lojaId) => `pp-cozinha-setor:${lojaId ?? "geral"}`;

// Último setor escolhido neste aparelho (null = todos).
function lerSetorSalvo(lojaId) {
  try {
    const salvo = window.localStorage.getItem(chaveDoSetorSalvo(lojaId));
    return salvo ? JSON.parse(salvo) : null;
  } catch {
    return null;
  }
}

function salvarSetor(lojaId, setorId) {
  try {
    if (setorId == null) window.localStorage.removeItem(chaveDoSetorSalvo(lojaId));
    else window.localStorage.setItem(chaveDoSetorSalvo(lojaId), JSON.stringify(setorId));
  } catch {
    /* armazenamento indisponível */
  }
}

const ETAPAS_DA_COZINHA = [
  { key: "received", label: "Na fila", vazio: "Nenhum pedido na fila" },
  { key: "preparing", label: "Preparando", vazio: "Nada em preparo" },
  { key: "ready", label: "Prontos", vazio: "Nenhum pedido pronto" },
];

// Tipo de atendimento (mesa, retirada, entrega, externo) a partir do texto da mesa.
function tipoDeAtendimento(pedido) {
  const mesa = String(pedido?.table || "");
  if (/entrega|delivery/i.test(mesa)) return "entrega";
  if (/retirada|balc/i.test(mesa)) return "retirada";
  if (mesa === "Externo" || /^EXT-/.test(pedido?.command || "")) return "externo";
  return "mesa";
}

const ICONE_DO_ATENDIMENTO = { mesa: Utensils, entrega: Bike, retirada: ShoppingBag, externo: ShoppingBag };

function IconeDoAtendimento({ tipo }) {
  const Icone = ICONE_DO_ATENDIMENTO[tipo] || Utensils;
  return <Icone className="h-4 w-4" aria-hidden="true" />;
}

// Prato pesado na balança (comida por quilo, item em kg) já saiu do buffet e
// não entra no preparo — o card chegou a mostrar "0.642 · Refeição por kg" para
// a cozinha preparar (achado em testes na homologação).
const itensDePreparo = (pedido) => (pedido.items || []).filter((it) => it?.unidade !== "kg");
const soTemPratosPesados = (pedido) => (pedido.items || []).length > 0 && itensDePreparo(pedido).length === 0;

const BOTAO_BASE =
  "flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_PETROLEO = `${BOTAO_BASE} bg-[#012E46] text-white hover:bg-[#0B4561]`;

// Lista de itens do cartão, com observações e remoções em destaque laranja.
function ItensDoCartao({ pedido, itens, outrosSetores }) {
  return (
    <ul className="space-y-2 border-t border-[var(--pp-border)] py-2.5 pl-4 pr-3">
      {itens.map((item, idx) => {
        const retirados = item.removedIngredients?.length ? item.removedIngredients.join(", ") : "";
        const adicionados = item.extraIngredients?.length ? item.extraIngredients.join(", ") : "";
        const opcoes = nomesDasOpcoes(item);
        const temDetalhe = opcoes || retirados || adicionados || item.observation;
        return (
          <li key={`${pedido.id}-${idx}`} className="flex gap-2.5">
            <span className="flex h-6 min-w-[1.5rem] shrink-0 items-center justify-center rounded-md bg-[#012E46] px-1 text-[12px] font-semibold tabular-nums text-white">
              {item.quantity}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold leading-6 text-[#012E46]">{item.name}</p>
              {temDetalhe && (
                <div className="mt-1 space-y-0.5 break-words rounded-md border-l-[3px] border-[#F38525] bg-[#FFF4E5] px-2 py-1 text-[12px] leading-snug text-[#012E46]">
                  {opcoes && (
                    <p>
                      <span className="font-semibold">Opções:</span> {opcoes}
                    </p>
                  )}
                  {retirados && (
                    <p>
                      <span className="font-semibold">Sem:</span> {retirados}
                    </p>
                  )}
                  {adicionados && (
                    <p>
                      <span className="font-semibold">Adicionar:</span> {adicionados}
                    </p>
                  )}
                  {item.observation && (
                    <p>
                      <span className="font-semibold">Obs.:</span> {item.observation}
                    </p>
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
      {outrosSetores > 0 && (
        <li className="pl-[34px] text-[11px] font-medium text-[var(--pp-text-muted)]">
          + {outrosSetores} {outrosSetores > 1 ? "itens" : "item"} de outros setores
        </li>
      )}
    </ul>
  );
}

export default function CozinhaKds({
  groupedOrders,
  updateOrderStatus,
  marcarEntregue,
  entregandoId = null,
  statusAtualizandoIds = null,
  cancelarPedido,
  currentUser,
  lojaInfo,
  setores = [],
  produtos = [],
  setorInicial = null,
}) {
  const [cancelando, setCancelando] = useState(null); // pedido que será cancelado
  // Pedido de retirada/entrega bloqueado por falta de pagamento.
  const [avisoPagamentoPendente, setAvisoPagamentoPendente] = useState(null);
  // null = todos. Sem setor vindo da tela de Setores, usa o último escolhido neste aparelho.
  const [setorFiltro, setSetorFiltroState] = useState(() => setorInicial ?? lerSetorSalvo(lojaInfo?.id));
  const escolherSetor = (id) => {
    setSetorFiltroState(id);
    salvarSetor(lojaInfo?.id, id);
  };
  const [buscaKds, setBuscaKds] = useBuscaPersistida("kds");
  const [telaCheia, setTelaCheia] = useState(false);
  const [colunaMobile, setColunaMobile] = useState("received"); // no celular, uma coluna por vez

  // "Filtrar cozinha" (vindo da tela de Setores) define o setor inicial.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- aplica o setor pedido por outra tela; depois o filtro é do usuário
    if (setorInicial != null) setSetorFiltroState(setorInicial);
  }, [setorInicial]);
  useEffect(() => {
    const atualizarEstado = () => setTelaCheia(!!(document.fullscreenElement || document.webkitFullscreenElement));
    document.addEventListener("fullscreenchange", atualizarEstado);
    document.addEventListener("webkitfullscreenchange", atualizarEstado);
    return () => {
      document.removeEventListener("fullscreenchange", atualizarEstado);
      document.removeEventListener("webkitfullscreenchange", atualizarEstado);
    };
  }, []);

  // Os itens do pedido referenciam o produto pelo nome: mapa nome -> setor.
  const setorDoProduto = useMemo(() => {
    const mapa = {};
    produtos.forEach((p) => {
      if (p.setorId) mapa[p.name] = p.setorId;
    });
    return mapa;
  }, [produtos]);
  const setoresAtivos = setores.filter((s) => s.ativo !== false);
  // Setor salvo que não existe mais (ou ainda não carregou) não esconde pedidos.
  const setorAtual =
    setorFiltro != null && setoresAtivos.some((s) => s.id === setorFiltro) ? setorFiltro : null;
  const nomeSetorAtual = setoresAtivos.find((s) => s.id === setorAtual)?.nome || "";
  const pedidoNoSetor = (pedido) =>
    setorAtual == null || itensDePreparo(pedido).some((it) => setorDoProduto[it.name] === setorAtual);

  // Filtra as colunas já agrupadas por setor, busca e prato pesado.
  const colunas = useMemo(() => {
    const filtradas = {};
    for (const etapa of Object.keys(groupedOrders || {})) {
      filtradas[etapa] = (groupedOrders[etapa] || []).filter(
        (o) => !soTemPratosPesados(o) && pedidoNoSetor(o) && pedidoCombinaBuscaCompleta(o, buscaKds),
      );
    }
    return filtradas;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupedOrders, setorAtual, setorDoProduto, buscaKds]);

  // "Agora" em estado: atualiza o relógio e os cronômetros dos cartões.
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  const hora = new Date(agoraMs).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  useEffect(() => {
    const atualizar = () => setAgoraMs(Date.now());
    const ateProximoSegundo = 1000 - new Date().getMilliseconds();
    let intervalo;
    const primeiro = setTimeout(() => {
      atualizar();
      intervalo = setInterval(atualizar, 1000);
    }, ateProximoSegundo);
    return () => {
      clearTimeout(primeiro);
      clearInterval(intervalo);
    };
  }, []);

  // Sai da tela cheia ao trocar de tela.
  useEffect(() => () => sairTelaCheia(), []);

  const minutosDesdeEntrada = (pedido) =>
    pedido.createdAtISO ? Math.max(0, Math.floor((agoraMs - new Date(pedido.createdAtISO).getTime()) / 60000)) : null;
  const emAndamento = (pedido) => pedido.status === "received" || pedido.status === "preparing";
  const estaAtrasado = (pedido) => {
    const minutos = minutosDesdeEntrada(pedido);
    return minutos != null && minutos >= MINUTOS_PARA_ATRASO && emAndamento(pedido);
  };
  const totalAtrasados = [...(colunas.received || []), ...(colunas.preparing || [])].filter(estaAtrasado).length;

  // Tentou entregar com pagamento pendente: abre o aviso e, se a loja tem
  // WhatsApp, lembra o cliente (no máximo 1 lembrete a cada 15 min).
  async function entregar(pedido) {
    const resposta = await marcarEntregue(pedido.id);
    if (!(resposta?.blocked && resposta.motivo === "pagamento")) return;
    const alvo = resposta.pedido || pedido;
    setAvisoPagamentoPendente({ ...alvo, whatsapp: lojaInfo?.id ? "enviando" : null });
    if (!lojaInfo?.id) return;
    const atualizarWhatsapp = (valor) =>
      setAvisoPagamentoPendente((atual) => (atual?.id === alvo.id ? { ...atual, whatsapp: valor } : atual));
    whatsappAutomaticoApi
      .lembrarPagamento(lojaInfo.id, alvo.id)
      .then((res) => atualizarWhatsapp(res?.enviado ? "enviado" : res?.jaAvisado ? "recente" : null))
      .catch(() => atualizarWhatsapp(null));
  }

  // Função de render (e não componente): evita remontar o cartão a cada
  // segundo do relógio.
  function renderCartao(pedido) {
    const minutos = minutosDesdeEntrada(pedido);
    const atrasado = estaAtrasado(pedido);
    const tipo = tipoDeAtendimento(pedido);
    const alterando = statusAtualizandoIds?.has(pedido.id);
    const aguardandoPagamento = pedidoAguardandoPagamento(pedido);
    const titulo =
      tipo === "mesa"
        ? rotuloMesa(pedido.table) || "Balcão"
        : tipo === "entrega"
          ? "Entrega"
          : tipo === "retirada"
            ? "Retirada"
            : pedido.table || "Externo";
    // "Pedido Nº 12" (pedido antigo sem número: 4 últimos dígitos do id)
    const numeroCurto = rotuloNumeroPedido(pedido) || null;
    const alerta = !atrasado && minutos != null && minutos >= MINUTOS_PARA_ALERTA && emAndamento(pedido);
    const novo = pedido.status === "received" && minutos != null && minutos < MINUTOS_COMO_NOVO;
    // Com setor escolhido, o cartão mostra só os itens dele (o resto vira um aviso).
    const todosItens = itensDePreparo(pedido);
    const itens = setorAtual == null ? todosItens : todosItens.filter((it) => setorDoProduto[it.name] === setorAtual);
    const outrosSetores = todosItens.length - itens.length;

    return (
      <article
        key={pedido.id}
        className={`relative overflow-hidden rounded-xl border bg-white ${atrasado ? "border-[#F38525] ring-1 ring-[#F38525]" : "border-[var(--pp-border)]"}`}
      >
        {/* Faixa lateral: laranja quando atrasado */}
        <span
          aria-hidden
          className={`absolute inset-y-0 left-0 w-1.5 ${atrasado ? "bg-[#F38525]" : pedido.status === "ready" ? "bg-[#012E46]" : "bg-[#012E46]/15"}`}
        />

        {/* Topo: onde vai + número, cronômetro e cancelar */}
        <header className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1 py-2.5 pl-4 pr-2">
          <div className="min-w-0 flex-[1_1_9rem]">
            <div className="flex items-start gap-1.5 text-[#012E46]">
              <span className="mt-0.5 shrink-0">
                <IconeDoAtendimento tipo={tipo} />
              </span>
              <h3 className="pp-titulo-item min-w-0 break-words text-[15px] font-semibold leading-snug">
                {titulo}
                {numeroCurto && (
                  <span className="block whitespace-nowrap text-[13px] font-medium tabular-nums text-[#012E46]/70">
                    {numeroCurto}
                  </span>
                )}
              </h3>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words text-[12px] text-[var(--pp-text-muted)]">
              <span className="pp-cabe">{rotuloComandaOuContato(pedido)}</span>
              {pedidoDoWhatsapp(pedido) && <SeloWhatsapp />}
              {pedido.origem === "ifood" && <SeloIfood />}
              {novo && (
                <span className="rounded-full bg-[#FFF4E5] px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider text-[#012E46] ring-1 ring-[#F38525]/50">
                  Novo
                </span>
              )}
            </p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {minutos != null && (
              <span
                title={`Entrou às ${pedido.createdAt || ""}`}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums ${atrasado ? "bg-[#F38525] text-[#012E46]" : alerta ? "bg-[#FFF4E5] text-[#012E46] ring-1 ring-[#F38525]/60" : "bg-[#012E46]/[0.07] text-[#012E46]"}`}
              >
                <Timer className="h-3 w-3" aria-hidden="true" />
                {minutos} min
              </span>
            )}
            {pedido.status !== "delivered" && (
              <button
                type="button"
                onClick={() => setCancelando(pedido)}
                aria-label={`Cancelar pedido ${numeroCurto || pedido.command || ""}`}
                title="Cancelar pedido"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--pp-text-muted)] transition hover:bg-[#012E46]/[0.06] hover:text-[#012E46]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        <ItensDoCartao pedido={pedido} itens={itens} outrosSetores={outrosSetores} />

        {/* Ação: uma principal por etapa */}
        <footer className="space-y-2 border-t border-[var(--pp-border)] px-3 py-2.5">
          {aguardandoPagamento && (
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#012E46]">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#F38525]" aria-hidden /> Aguardando pagamento no caixa
            </p>
          )}
          {pedido.status === "received" && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => updateOrderStatus(pedido.id, "preparing")}
                disabled={alterando}
                className={BOTAO_PETROLEO}
              >
                {alterando ? "Alterando…" : "Iniciar preparo"}
              </button>
              <button
                type="button"
                onClick={() => updateOrderStatus(pedido.id, "ready")}
                disabled={alterando}
                className="min-h-[44px] rounded-xl border border-[var(--pp-border)] bg-white px-3 text-sm font-semibold text-[#012E46] transition hover:bg-[#012E46]/[0.05] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Pronto
              </button>
            </div>
          )}
          {pedido.status === "preparing" && (
            <button
              type="button"
              onClick={() => updateOrderStatus(pedido.id, "ready")}
              disabled={alterando}
              className={`${BOTAO_PETROLEO} w-full`}
            >
              {alterando ? (
                "Alterando…"
              ) : (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Marcar pronto
                </>
              )}
            </button>
          )}
          {pedido.status === "ready" && (
            <button
              type="button"
              onClick={() => entregar(pedido)}
              disabled={entregandoId === pedido.id}
              className={
                aguardandoPagamento
                  ? `${BOTAO_BASE} w-full border-2 border-[#F38525] bg-white text-[#012E46] hover:bg-[#FFF4E5]`
                  : `${BOTAO_PETROLEO} w-full`
              }
            >
              {entregandoId === pedido.id ? "Enviando…" : "Entregue"}
            </button>
          )}
        </footer>
      </article>
    );
  }

  return (
    <div
      className="pdv-toque pp-cozinha fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#012E46]"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 24px)" }}
    >
      {/* Cabeçalho petróleo */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pb-2.5 pt-1 text-white sm:px-6">
        <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-2.5">
          <LogoPP size={30} />
          <div className="min-w-0">
            <p className="break-words text-base font-semibold leading-tight">
              Cozinha
              {lojaInfo && <span className="ml-1.5 text-[13px] font-medium text-white/70">· {lojaInfo.nome}</span>}
            </p>
            <p className="break-words text-[11px] text-white/60">
              {[currentUser?.name, nomeSetorAtual && `Setor: ${nomeSetorAtual}`].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {totalAtrasados > 0 && (
            <span
              className="inline-flex items-center whitespace-nowrap rounded-full bg-[#F38525] px-2.5 py-1 text-[12px] font-semibold text-[#012E46]"
              role="status"
            >
              {totalAtrasados} atrasado{totalAtrasados > 1 ? "s" : ""}
            </span>
          )}
          <p className="text-lg font-semibold tabular-nums">{hora}</p>
          <button
            type="button"
            onClick={() => (telaCheia ? sairTelaCheia() : entrarTelaCheia())}
            aria-label={telaCheia ? "Sair da tela cheia" : "Tela cheia"}
            title={telaCheia ? "Sair da tela cheia" : "Tela cheia (TV)"}
            className="hidden h-11 w-11 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white md:flex"
          >
            {telaCheia ? <Minimize className="h-4 w-4" aria-hidden="true" /> : <Maximize className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </header>

      {/* Área de pedidos */}
      <div className="flex min-h-0 flex-1 flex-col rounded-t-2xl bg-[#F2F5F7]">
        {/* Barra: busca, setores (se houver) e abas no celular */}
        <div className="shrink-0 space-y-2 px-3 pt-3 sm:px-5">
          <OrdersBusca valor={buscaKds} onChange={setBuscaKds} className="" />
          {setoresAtivos.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2" role="group" aria-label="Filtrar por setor">
              {[{ id: null, nome: "Todos os setores" }, ...setoresAtivos].map((setor) => {
                const ativo = setorAtual === setor.id || (setor.id == null && setorAtual == null);
                return (
                  <button
                    key={setor.id ?? "todos"}
                    type="button"
                    onClick={() => escolherSetor(setor.id)}
                    aria-pressed={ativo}
                    className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-[13px] font-semibold transition ${ativo ? "bg-[#012E46] text-white" : "bg-white text-[#012E46] ring-1 ring-[var(--pp-border)] hover:bg-[#012E46]/[0.05]"}`}
                  >
                    {setor.nome}
                  </button>
                );
              })}
            </div>
          )}
          {/* Celular: escolhe a coluna */}
          <div
            className="grid grid-cols-3 gap-1 rounded-xl bg-white p-1 ring-1 ring-[var(--pp-border)] md:hidden"
            role="tablist"
            aria-label="Etapa"
          >
            {ETAPAS_DA_COZINHA.map(({ key, label }) => {
              const ativo = colunaMobile === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={ativo}
                  onClick={() => setColunaMobile(key)}
                  className={`flex min-h-11 flex-col items-center justify-center gap-x-1 whitespace-nowrap min-[360px]:flex-row rounded-xl px-0.5 text-[13px] font-semibold transition ${ativo ? "bg-[#012E46] text-white" : "text-[#012E46]"}`}
                >
                  {label}
                  <span
                    className={`min-w-[1.25rem] rounded-full px-1 text-[11px] min-[360px]:px-1.5 tabular-nums ${ativo ? "bg-white/15" : "bg-[#012E46]/[0.07]"}`}
                  >
                    {colunas[key]?.length || 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Colunas: 3 lado a lado (tablet/TV) ou 1 por vez (celular) */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 px-3 pb-2 pt-3 sm:px-5 md:grid-cols-3 lg:gap-4">
          {ETAPAS_DA_COZINHA.map(({ key, label, vazio }) => {
            const lista = colunas[key] || [];
            const corDoPonto =
              key === "preparing" ? "bg-[#F38525]" : key === "ready" ? "bg-[#012E46]" : "bg-[#012E46]/35";
            return (
              <section
                key={key}
                aria-label={label}
                className={`min-h-0 flex-col ${colunaMobile === key ? "flex" : "hidden"} md:flex`}
              >
                <h2 className="mb-2 hidden items-center gap-2 px-1 md:flex">
                  <span className={`h-2.5 w-2.5 rounded-full ${corDoPonto}`} aria-hidden />
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-[#012E46]">{label}</span>
                  <span className="ml-auto rounded-full bg-[#012E46] px-2 py-0.5 text-[12px] font-semibold tabular-nums text-white">
                    {lista.length}
                  </span>
                </h2>
                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain pb-6 pr-0.5">
                  {lista.length === 0 && (
                    <p className="mt-10 text-center text-sm font-medium text-[var(--pp-text-muted)]">{vazio}</p>
                  )}
                  {lista.map((pedido) => renderCartao(pedido))}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* Cancelamento com justificativa */}
      {cancelando && (
        <CancelarPedidoModal
          pedido={cancelando}
          onConfirmar={(motivo) => {
            cancelarPedido(cancelando.id, motivo);
            setCancelando(null);
          }}
          onFechar={() => setCancelando(null)}
        />
      )}

      {avisoPagamentoPendente && (
        <AvisoPagamentoPendenteModal pedido={avisoPagamentoPendente} onFechar={() => setAvisoPagamentoPendente(null)} />
      )}
    </div>
  );
}

// Janela de cancelamento: o operador escolhe uma justificativa (ou descreve
// o motivo em "Outro").
function CancelarPedidoModal({ pedido, onConfirmar, onFechar }) {
  const [motivo, setMotivo] = useState("DESISTÊNCIA");
  const [descricao, setDescricao] = useState("");
  const motivoFinal = motivo === "Outro" ? descricao.trim() || "Outro" : motivo;

  return (
    <PrimeModal
      titulo="Cancelar pedido"
      subtitulo={identificacaoPedido(pedido)}
      onFechar={onFechar}
      maxWidth="max-w-md"
      footer={(
        <>
          <PrimeButton onClick={onFechar} variante="ghost">Voltar</PrimeButton>
          <PrimeButton onClick={() => onConfirmar(motivoFinal)} variante="danger">Confirmar cancelamento</PrimeButton>
        </>
      )}
    >
      <div className="space-y-3">
        <p className="text-[13px] font-medium text-[var(--pp-text-muted)]">Justificativa do cancelamento</p>
        <div className="grid grid-cols-2 gap-2">
          {MOTIVOS_DE_CANCELAMENTO.map((opcao) => (
            <button
              key={opcao}
              type="button"
              aria-pressed={motivo === opcao}
              onClick={() => setMotivo(opcao)}
              className={`min-h-11 rounded-xl border px-3 py-2 text-[13px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46] ${motivo === opcao ? "border-[#012E46] bg-[#012E46] text-white" : "border-[var(--pp-border)] bg-white text-[#012E46] hover:border-[#012E46]"}`}
            >
              {opcao}
            </button>
          ))}
        </div>
        {motivo === "Outro" && (
          <input
            aria-label="Descreva o motivo"
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder="Descreva o motivo..."
            className={CAMPO_INPUT_CLS}
          />
        )}
      </div>
    </PrimeModal>
  );
}

const PASSOS_PAGAMENTO_PENDENTE = [
  "Leve o pedido ao Caixa",
  "Caixa confirma o pagamento",
  "Toque em Entregue de novo",
];

function textoDoAvisoWhatsapp(situacao) {
  if (situacao === "enviando") return "Avisando o cliente pelo WhatsApp…";
  if (situacao === "enviado") return "Cliente avisado pelo WhatsApp.";
  return situacao ? "Cliente já foi lembrado pelo WhatsApp há poucos minutos." : "";
}

// Aviso ao tentar "Entregue" com pagamento pendente (retirada/entrega ainda
// não paga): orienta o operador em vez de deixar só um aviso passageiro.
// Visual no padrão da cozinha: petróleo, laranja só no destaque, texto curto.
function AvisoPagamentoPendenteModal({ pedido, onFechar }) {
  const tipo = tipoDeAtendimento(pedido);
  const rotuloTipo = tipo === "entrega" ? "Entrega" : tipo === "retirada" ? "Retirada" : "";
  const avisoWhatsapp = textoDoAvisoWhatsapp(pedido.whatsapp);

  return (
    <PrimeModal
      titulo="Falta o pagamento"
      subtitulo={[rotuloNumeroPedido(pedido), rotuloTipo, rotuloComanda(pedido.command)].filter(Boolean).join(" · ")}
      onFechar={onFechar}
      maxWidth="max-w-sm"
      footer={<PrimeButton onClick={onFechar} autoFocus className="w-full">Entendi</PrimeButton>}
    >
      <div className="space-y-3">
        <p className="text-[13px] leading-relaxed text-[var(--pp-text-muted)]">
          Entrega e retirada só saem depois do pagamento confirmado no{" "}
          <span className="font-semibold text-[#012E46]">Caixa</span>.
          {pedido.pagamentoForma && (
            <>
              {" "}
              Forma escolhida: <span className="font-semibold text-[#012E46]">{pedido.pagamentoForma}</span>.
            </>
          )}
        </p>

        {avisoWhatsapp && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-xl bg-[#012E46]/[0.05] px-3 py-2 text-[12px] font-medium text-[#012E46]"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {avisoWhatsapp}
          </p>
        )}

        <ol className="space-y-1.5">
          {PASSOS_PAGAMENTO_PENDENTE.map((passo, i) => (
            <li key={passo} className="flex items-center gap-2.5 text-[13px] text-[#012E46]">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${i === 0 ? "bg-[#F38525] text-[#012E46]" : "bg-[#012E46]/[0.08] text-[#012E46]"}`}
              >
                {i + 1}
              </span>
              {passo}
            </li>
          ))}
        </ol>
      </div>
    </PrimeModal>
  );
}
