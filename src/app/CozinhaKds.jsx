// Cozinha (KDS): layout enxuto para tablet/TV e celular.
// Só a camada visual — tempo real, setores, avanço de status, entrega com
// trava de pagamento e cancelamento seguem as regras do app.
// Paleta: azul-petróleo predominante; laranja só em detalhes (pedido
// atrasado, observações, aviso de pagamento).
import { useEffect, useMemo, useState } from "react";
import { LogoPP } from "../components/BrandLogo";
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

function IconeDoAtendimento({ tipo }) {
  const traco = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };
  if (tipo === "entrega") {
    return (
      <svg {...traco}>
        <circle cx="5.5" cy="17.5" r="3" />
        <circle cx="18.5" cy="17.5" r="3" />
        <path d="M15 6h2l3.5 11.5M5.5 17.5 9 10h6l-3 7.5" />
      </svg>
    );
  }
  if (tipo === "retirada" || tipo === "externo") {
    return (
      <svg {...traco}>
        <path d="M6 7h12l-1 13H7L6 7Z" />
        <path d="M9 7a3 3 0 0 1 6 0" />
      </svg>
    );
  }
  return (
    <svg {...traco}>
      <path d="M3 10h18M5 10v9M19 10v9M8 6h8" />
    </svg>
  );
}

// Prato pesado na balança (comida por quilo, item em kg) já saiu do buffet e
// não entra no preparo — o card chegou a mostrar "0.642 · Refeição por kg" para
// a cozinha preparar (achado em testes na homologação).
const itensDePreparo = (pedido) => (pedido.items || []).filter((it) => it?.unidade !== "kg");
const soTemPratosPesados = (pedido) => (pedido.items || []).length > 0 && itensDePreparo(pedido).length === 0;

const BOTAO_BASE =
  "flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";
const BOTAO_PETROLEO = `${BOTAO_BASE} bg-[#012E46] text-white hover:bg-[#023F5F]`;

function IconeFechar() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

// Lista de itens do cartão, com observações e remoções em destaque laranja.
function ItensDoCartao({ pedido, itens, outrosSetores }) {
  return (
    <ul className="space-y-2 border-t border-[#012E46]/[0.08] py-2.5 pl-4 pr-3">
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
        <li className="pl-[34px] text-[11px] font-medium text-[#7B8794]">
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
        className={`relative overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgba(1,46,70,0.06),0_6px_18px_rgba(1,46,70,0.06)] ring-1 ${atrasado ? "ring-2 ring-[#F38525]" : "ring-[#012E46]/10"}`}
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
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 break-words text-[12px] text-[#52606D]">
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
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                  <circle cx="12" cy="13" r="8" />
                  <path d="M12 9v4l2 2M10 2h4" />
                </svg>
                {minutos} min
              </span>
            )}
            {pedido.status !== "delivered" && (
              <button
                type="button"
                onClick={() => setCancelando(pedido)}
                aria-label={`Cancelar pedido ${numeroCurto || pedido.command || ""}`}
                title="Cancelar pedido"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#7B8794] transition hover:bg-[#012E46]/[0.06] hover:text-[#012E46]"
              >
                <IconeFechar />
              </button>
            )}
          </div>
        </header>

        <ItensDoCartao pedido={pedido} itens={itens} outrosSetores={outrosSetores} />

        {/* Ação: uma principal por etapa */}
        <footer className="space-y-2 border-t border-[#012E46]/[0.08] px-3 py-2.5">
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
                className="min-h-[44px] rounded-xl border border-[#012E46]/20 bg-white px-3 text-sm font-semibold text-[#012E46] transition hover:bg-[#012E46]/[0.05] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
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
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="m5 12 5 5L20 7" />
                  </svg>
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
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#012E46]"
      style={{ paddingTop: "calc(env(safe-area-inset-top) + 24px)" }}
    >
      {/* Cabeçalho petróleo */}
      <header className="flex shrink-0 items-center justify-between gap-3 px-4 pb-2.5 pt-1 text-white sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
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
            className="hidden h-9 w-9 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white md:flex"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {telaCheia ? (
                <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
              ) : (
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              )}
            </svg>
          </button>
        </div>
      </header>

      {/* Área de pedidos */}
      <div className="flex min-h-0 flex-1 flex-col rounded-t-[24px] bg-[#F2F5F7]">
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
                    className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-[13px] font-semibold transition ${ativo ? "bg-[#012E46] text-white" : "bg-white text-[#012E46] ring-1 ring-[#012E46]/15 hover:bg-[#012E46]/[0.05]"}`}
                  >
                    {setor.nome}
                  </button>
                );
              })}
            </div>
          )}
          {/* Celular: escolhe a coluna */}
          <div
            className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 ring-1 ring-[#012E46]/10 md:hidden"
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
                  className={`flex min-h-[40px] flex-col items-center justify-center gap-x-1 whitespace-nowrap min-[360px]:flex-row rounded-xl px-0.5 text-[13px] font-semibold transition ${ativo ? "bg-[#012E46] text-white" : "text-[#012E46]"}`}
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
                    <p className="mt-10 text-center text-sm font-medium text-[#7B8794]">{vazio}</p>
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
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onFechar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-[24px] border border-[var(--pp-border)] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--pp-border)] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--pp-text)]">✕ Cancelar pedido</h2>
            <p className="text-xs text-[var(--pp-text-muted)]">{identificacaoPedido(pedido)}</p>
          </div>
          <button
            onClick={onFechar}
            className="rounded-full border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-2 text-sm font-semibold text-[var(--pp-text-body)] hover:bg-[var(--pp-border)]/40 transition duration-200"
          >
            ✕
          </button>
        </div>
        <div className="px-6 py-4 space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">
            Justificativa do cancelamento
          </p>
          <div className="grid grid-cols-2 gap-2">
            {MOTIVOS_DE_CANCELAMENTO.map((opcao) => (
              <button
                key={opcao}
                onClick={() => setMotivo(opcao)}
                className={`rounded-2xl border px-3 py-2.5 text-xs font-semibold transition duration-200 ${motivo === opcao ? "border-[var(--pp-danger)] bg-[var(--pp-danger-soft)] text-[var(--pp-danger)]" : "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"}`}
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
              className="w-full rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-4 py-3 text-[var(--pp-text)] outline-none focus:border-[var(--pp-danger)] focus:ring-2 focus:ring-[var(--pp-danger)]/15"
            />
          )}
          <button
            onClick={() => onConfirmar(motivoFinal)}
            className="mt-1 w-full rounded-2xl bg-[var(--pp-danger)] py-4 text-sm font-semibold text-white hover:brightness-90 transition duration-200 active:scale-95"
          >
            Confirmar cancelamento
          </button>
        </div>
      </div>
    </div>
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
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[#012E46]/45 p-4 backdrop-blur-sm"
      onClick={onFechar}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="aviso-pagto-titulo"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[22rem] overflow-hidden rounded-2xl bg-white shadow-[0_20px_50px_rgba(1,46,70,0.25)]"
      >
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF4E5] text-[#F38525]"
            aria-hidden
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="6" width="18" height="13" rx="2" />
              <path d="M3 10h18M7 15h3" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 id="aviso-pagto-titulo" className="text-base font-semibold leading-snug text-[#012E46]">
              Falta o pagamento
            </h2>
            <p className="mt-0.5 break-words text-[12px] text-[#52606D]">
              {[rotuloNumeroPedido(pedido), rotuloTipo, rotuloComanda(pedido.command)].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>

        <div className="space-y-3 px-5 pb-4">
          <p className="text-[13px] leading-relaxed text-[#52606D]">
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
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
                <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />
              </svg>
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

        <div className="px-5 pb-5">
          <button
            type="button"
            onClick={onFechar}
            autoFocus
            className="min-h-[44px] w-full rounded-xl bg-[#012E46] text-sm font-semibold text-white transition hover:bg-[#023F5F] active:scale-[0.98]"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}
