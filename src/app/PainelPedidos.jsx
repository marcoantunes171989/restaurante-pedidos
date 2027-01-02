// Painel público de pedidos (TV do salão): três colunas — Aguardando,
// Preparando e Pronto — com relógio, contadores de preparo e senha do pedido.
import { ChefHat, CircleCheck, Clock, Hourglass, MessageCircle, Timer, User } from "lucide-react";
import { useEffect, useState } from "react";
import { LogoPP } from "../components/BrandLogo";
import { formatarDuracaoMin } from "../lib/duracaoMin.js";
import { comandaVisivel, numeroComCanal, pedidoDoWhatsapp } from "../lib/numeroPedido";
import { BARRA_RECEBIDO_PAINEL, FUNDO_LARANJA, TEXTO_PETROLEO } from "../lib/estilosAdmin.js";
import { entrarTelaCheia, sairTelaCheia } from "./telaCheia";

const COLUNAS_DO_PAINEL = [
  { key: "received", titulo: "Aguardando", sub: "Na fila para preparo" },
  { key: "preparing", titulo: "Preparando", sub: "Em produção na cozinha" },
  { key: "ready", titulo: "Pronto!", sub: "Retire no balcão" },
];

// Aparência de cada coluna (a cor semântica vem do fluxo de pedidos).
const VISUAL_DA_COLUNA = {
  received: { col: "border-[#9BB4C0] bg-[#E8EDF0]", text: TEXTO_PETROLEO, num: "bg-[#012E46] text-white", bar: "bg-[#012E46]", Icone: Hourglass, progress: 25 },
  preparing: { col: "border-[#F4D27A] bg-[#FFF7E0]", text: "text-[#7A5200]", num: "bg-[#F38525] text-[#012E46]", bar: FUNDO_LARANJA, Icone: ChefHat, progress: 65 },
  ready: { col: "border-[#86EFAC] bg-[#ECFDF3]", text: "text-[#047857]", num: "bg-[var(--pp-success)] text-white", bar: "bg-[var(--pp-success)]", Icone: CircleCheck, progress: 100 },
};

const horaAgora = () =>
  new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// Formata milissegundos como mm:ss e, a partir de 1h, como h:mm:ss (nunca "90:23").
function formatarCronometro(ms) {
  const totalSeg = Math.max(0, Math.floor(ms / 1000));
  const horas = Math.floor(totalSeg / 3600);
  const minutos = Math.floor((totalSeg % 3600) / 60);
  const segundos = totalSeg % 60;
  const mm = String(minutos).padStart(2, "0");
  const ss = String(segundos).padStart(2, "0");
  return horas > 0 ? `${horas}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Relógio do cabeçalho + "agora" que alimenta os contadores, ambos a cada
// segundo cheio (o primeiro tick espera o próximo segundo do relógio).
function useRelogioDoPainel() {
  const [hora, setHora] = useState(() => horaAgora());
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    const atualizar = () => {
      setHora(horaAgora());
      setAgora(Date.now());
    };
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

  return { hora, agora };
}

// Entra em tela cheia sozinho quando aberto como app (PWA standalone/fullscreen).
// A Fullscreen API exige gesto do usuário, então a primeira interação também
// tenta. Em aba comum do navegador não força nada (use F11).
function useTelaCheiaAutomatica() {
  useEffect(() => {
    const comoApp = !!(
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      window.matchMedia?.("(display-mode: fullscreen)")?.matches ||
      window.navigator.standalone
    );
    if (!comoApp) return;
    entrarTelaCheia();
    const tentarNovamente = () => {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) entrarTelaCheia();
    };
    window.addEventListener("pointerdown", tentarNovamente);
    window.addEventListener("keydown", tentarNovamente);
    return () => {
      window.removeEventListener("pointerdown", tentarNovamente);
      window.removeEventListener("keydown", tentarNovamente);
    };
  }, []);

  // Ao trocar de aba (desmontar) sai do modo tela cheia.
  useEffect(() => {
    return () => sairTelaCheia();
  }, []);
}

// Tempo médio (min) de um produto a partir do campo "time" (ex.: "25-35 min").
function tempoMedioDoProduto(produtos, nome) {
  const produto = produtos.find((p) => p.name === nome);
  if (!produto || !produto.time) return 0;
  const numeros = String(produto.time).match(/\d+/g);
  if (!numeros) return 0;
  return numeros.length >= 2 ? (Number(numeros[0]) + Number(numeros[1])) / 2 : Number(numeros[0]);
}

function CabecalhoDoPainel({ nomeLoja, hora, total }) {
  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--pp-border)] bg-white px-[2vw] py-[1vh]">
      <div className="flex items-center gap-[1vw]">
        <div
          className="flex items-center justify-center"
          style={{ width: "clamp(36px,4vw,60px)", height: "clamp(36px,4vw,60px)" }}
        >
          <LogoPP size={60} className="!h-full !w-full" />
        </div>
        <div>
          <p
            className="font-semibold uppercase tracking-[0.25em] text-[#012E46] leading-none"
            style={{ fontSize: "clamp(13px,1.2vw,18px)" }}
          >
            Painel de Pedidos
          </p>
          <h1
            className="font-semibold tracking-tight text-[var(--pp-text)] leading-tight"
            style={{ fontSize: "clamp(18px,2.2vw,34px)" }}
          >
            {nomeLoja || "Pedido Prime"}
          </h1>
          <p className="text-[var(--pp-text-muted)] font-semibold" style={{ fontSize: "clamp(14px,1.25vw,18px)" }}>
            Acompanhe o status do seu pedido em tempo real
          </p>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-[2vw]">
        {/* Legenda das senhas (some só nas telas muito estreitas) */}
        <p
          className="hidden sm:block min-w-0 text-right text-[var(--pp-text-muted)] font-semibold"
          style={{ fontSize: "clamp(12px,0.9vw,16px)" }}
        >
          Senha = letra + número do pedido · R retirada · D entrega · M mesa · L no local · B balcão
        </p>
        <div
          className="shrink-0 rounded-xl border border-[var(--pp-border)] bg-white text-right"
          style={{ padding: "clamp(4px,0.6vw,10px) clamp(8px,1vw,16px)" }}
        >
          <p
            className="font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]"
            style={{ fontSize: "clamp(12px,1vw,16px)" }}
          >
            Horário
          </p>
          <p className="font-semibold tabular-nums text-[var(--pp-text)]" style={{ fontSize: "clamp(18px,3vw,42px)" }}>
            {hora}
          </p>
        </div>
        <div
          className="shrink-0 whitespace-nowrap rounded-[1vw] border border-[#86EFAC] bg-[#ECFDF3] text-center"
          style={{ padding: "clamp(4px,0.8vw,12px) clamp(8px,1.2vw,20px)" }}
        >
          <p className="font-semibold text-[#047857]" style={{ fontSize: "clamp(12px,1vw,16px)" }}>
            Total ativo
          </p>
          <p className="font-semibold text-[var(--pp-success)]" style={{ fontSize: "clamp(18px,2.5vw,36px)" }}>
            {total}
          </p>
        </div>
      </div>
    </header>
  );
}

// Faixa de tempo do cartão: depende da coluna em que o pedido está.
function FaixaDeTempo({ coluna, pedido, agora, estimativaMin }) {
  const estimativaMs = estimativaMin * 60000;

  if (coluna === "preparing" && pedido.preparoEmISO) {
    const decorrido = agora - new Date(pedido.preparoEmISO).getTime();
    const noPrazo = decorrido <= estimativaMs;
    const restante = estimativaMs - decorrido;
    const corTexto = noPrazo ? "#7A5200" : "#DC2626";
    return (
      <div
        className={`mb-[0.8vh] flex items-center justify-between rounded-[0.8vw] px-[1vw] py-[0.5vh] border ${noPrazo ? "bg-[#FFF7E0] border-[#F4D27A]" : "bg-[#FFF1F2] border-[#FDA4AF]"}`}
      >
        <span
          className="font-semibold uppercase tracking-widest"
          style={{ fontSize: "clamp(12px,0.9vw,14px)", color: corTexto }}
        >
          <Timer className="inline h-[1em] w-[1em] align-[-0.14em]" aria-hidden="true" /> {noPrazo ? "No prazo" : "Atrasado"} {estimativaMin > 0 && `• média ${formatarDuracaoMin(estimativaMin)}`}
        </span>
        <span
          className="font-semibold tabular-nums"
          style={{ fontSize: "clamp(16px,1.9vw,30px)", color: corTexto }}
        >
          {noPrazo && restante > 0 ? `falta ${formatarCronometro(restante)}` : formatarCronometro(decorrido)}
        </span>
      </div>
    );
  }

  if (coluna === "received") {
    return (
      <div className={BARRA_RECEBIDO_PAINEL}>
        <span
          className="font-semibold uppercase tracking-widest text-[#012E46]"
          style={{ fontSize: "clamp(12px,0.9vw,14px)" }}
        >
          <Hourglass className="inline h-[1em] w-[1em] align-[-0.14em]" aria-hidden="true" /> Na fila
        </span>
        {estimativaMin > 0 && (
          <span className="font-semibold text-[#012E46]" style={{ fontSize: "clamp(14px,1.35vw,20px)" }}>
            ~{estimativaMin}min preparo
          </span>
        )}
      </div>
    );
  }

  if (coluna === "ready" && pedido.preparoEmISO && pedido.prontoEmISO) {
    const gastoMs = new Date(pedido.prontoEmISO).getTime() - new Date(pedido.preparoEmISO).getTime();
    const noPrazo = gastoMs <= estimativaMs;
    return (
      <div className="mb-[0.8vh] flex items-center justify-between rounded-[0.8vw] border border-[#86EFAC] bg-[#ECFDF3] px-[1vw] py-[0.5vh]">
        <span
          className="font-semibold uppercase tracking-widest text-[#047857]"
          style={{ fontSize: "clamp(12px,0.9vw,14px)" }}
        >
          <CircleCheck className="inline h-[1em] w-[1em] align-[-0.14em]" aria-hidden="true" /> Pronto em {formatarCronometro(gastoMs)} {estimativaMin > 0 && (noPrazo ? "• no prazo" : "• acima da média")}
        </span>
      </div>
    );
  }

  return null;
}

function CartaoDoPedido({ pedido, coluna, visual, agora, estimativaMin }) {
  const prontoParaRetirar = coluna === "ready";
  const senha = numeroComCanal(pedido);
  const comanda = comandaVisivel(pedido.command);

  return (
    <article
      className={`relative flex-shrink-0 overflow-hidden rounded-[1.5vw] border border-[var(--pp-border)] bg-white transition-all duration-300 ${prontoParaRetirar ? "ring-2 ring-[#15803D]/50" : ""}`}
      style={{ padding: "clamp(8px,1.2vh,18px) clamp(8px,1.2vw,18px)" }}
    >
      {/* Linha superior: senha + horário + selo RETIRAR */}
      <div className="mb-[1vh] flex items-center gap-[1vw]">
        <div
          className={`shrink-0 flex items-center justify-center rounded-[0.8vw] font-semibold ${visual.num}`}
          style={{ minWidth: "clamp(32px,4vw,64px)", height: "clamp(32px,4vw,64px)", padding: "0 0.6vw", fontSize: "clamp(18px,2.2vw,34px)" }}
        >
          {senha}
        </div>
        <div className="min-w-0 flex-1">
          <p
            className="font-semibold uppercase tracking-widest text-[var(--pp-text-muted)] truncate"
            style={{ fontSize: "clamp(12px,0.9vw,14px)" }}
          >
            Pedido Nº
          </p>
          <p className="text-[var(--pp-text-muted)] truncate" style={{ fontSize: "clamp(12px,1vw,16px)" }}>
            {pedido.createdAt}
            {pedidoDoWhatsapp(pedido) && <> • <MessageCircle className="inline h-[1em] w-[1em] align-[-0.14em]" aria-hidden="true" /> WhatsApp</>}
          </p>
        </div>
        {prontoParaRetirar && (
          <span
            className="shrink-0 animate-pulse rounded-full bg-[var(--pp-success)] font-semibold text-white"
            style={{ padding: "clamp(2px,0.4vh,6px) clamp(6px,0.8vw,12px)", fontSize: "clamp(12px,1.05vw,16px)" }}
          >
            RETIRAR
          </span>
        )}
      </div>

      {/* Mesa + cliente + comanda */}
      <div className="mb-[0.8vh] flex items-end justify-between gap-2">
        <div className="min-w-0">
          <p
            className="font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]"
            style={{ fontSize: "clamp(12px,0.9vw,14px)" }}
          >
            {/^Mesa/i.test(pedido.table || "") ? "Mesa Nº" : "Local"}
          </p>
          <p className="font-semibold leading-none text-[var(--pp-text)]" style={{ fontSize: "clamp(24px,4vw,64px)" }}>
            {pedido.table.replace("Mesa ", "")}
          </p>
          {pedido.customer && (
            <p
              className="mt-[0.3vh] font-semibold text-[#012E46] truncate"
              style={{ fontSize: "clamp(14px,1.4vw,20px)" }}
            >
              <User className="inline h-[1em] w-[1em] align-[-0.14em]" aria-hidden="true" /> {pedido.customer}
            </p>
          )}
        </div>
        {comanda && (
          <div className="text-right shrink-0">
            <p
              className="font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]"
              style={{ fontSize: "clamp(12px,0.9vw,14px)" }}
            >
              Comanda Nº
            </p>
            <p className="font-mono font-semibold text-[var(--pp-text)]" style={{ fontSize: "clamp(13px,1.2vw,18px)" }}>
              {comanda}
            </p>
          </div>
        )}
      </div>

      {/* Itens */}
      <div
        className="mb-[0.8vh]"
        style={{ display: "flex", flexDirection: "column", gap: "clamp(1px,0.3vh,4px)" }}
      >
        {pedido.items.map((item, i) => (
          <p
            key={i}
            className="text-[var(--pp-text-muted)] truncate"
            style={{ fontSize: "clamp(13px,1.1vw,17px)" }}
          >
            <span className="font-semibold text-[var(--pp-text)]">{item.quantity}x</span> {item.name}
          </p>
        ))}
      </div>

      <FaixaDeTempo coluna={coluna} pedido={pedido} agora={agora} estimativaMin={estimativaMin} />

      {/* Barra de progresso */}
      <div className="overflow-hidden rounded-full bg-[#E5E7EB]" style={{ height: "clamp(3px,0.5vh,7px)" }}>
        <div
          className={`h-full rounded-full transition-all duration-1000 ${visual.bar}`}
          style={{ width: `${visual.progress}%` }}
        />
      </div>
    </article>
  );
}

function ColunaDoPainel({ coluna, titulo, sub, pedidos, agora, estimativaDoPedido }) {
  const visual = VISUAL_DA_COLUNA[coluna];

  return (
    <div className="flex flex-1 flex-col border-r border-[var(--pp-border)] last:border-r-0 min-w-[260px]">
      {/* Cabeçalho da coluna */}
      <div
        className={`shrink-0 border-b ${visual.col}`}
        style={{ padding: "clamp(8px,1.2vh,18px) clamp(8px,1.5vw,24px)" }}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p
              className={`font-semibold uppercase tracking-widest truncate ${visual.text}`}
              style={{ fontSize: "clamp(12px,1vw,16px)" }}
            >
              {sub}
            </p>
            <h2
              className={`font-semibold leading-tight ${visual.text}`}
              style={{ fontSize: "clamp(16px,2.1vw,32px)" }}
            >
              <visual.Icone className="inline h-[1em] w-[1em] align-[-0.14em]" aria-hidden="true" /> {titulo}
            </h2>
          </div>
          <span
            className={`shrink-0 flex items-center justify-center rounded-[0.8vw] font-semibold ${visual.num}`}
            style={{ width: "clamp(28px,3vw,48px)", height: "clamp(28px,3vw,48px)", fontSize: "clamp(16px,1.6vw,24px)" }}
          >
            {pedidos.length}
          </span>
        </div>
        <div
          className="mt-[0.8vh] overflow-hidden rounded-full bg-white/60"
          style={{ height: "clamp(3px,0.4vh,6px)" }}
        >
          <div
            className={`h-full rounded-full transition-all duration-700 ${visual.bar}`}
            style={{ width: pedidos.length ? "100%" : "0%" }}
          />
        </div>
      </div>

      {/* Cartões */}
      <div
        className="flex-1 overflow-y-auto bg-[#F7F8FA]"
        style={{ padding: "clamp(6px,1vh,16px) clamp(6px,1vw,16px)", gap: "clamp(6px,1vh,14px)", display: "flex", flexDirection: "column" }}
      >
        {pedidos.length === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2">
            <Clock className="text-[#012E46]/40" style={{ width: "clamp(28px,4vw,56px)", height: "clamp(28px,4vw,56px)" }} aria-hidden="true" />
            <p className="font-semibold text-[var(--pp-text-muted)]" style={{ fontSize: "clamp(14px,1.25vw,18px)" }}>
              Nenhum pedido no momento
            </p>
          </div>
        )}
        {pedidos.map((pedido) => (
          <CartaoDoPedido
            key={pedido.id}
            pedido={pedido}
            coluna={coluna}
            visual={visual}
            agora={agora}
            estimativaMin={estimativaDoPedido(pedido)}
          />
        ))}
      </div>
    </div>
  );
}

export default function PainelPedidos({ groupedOrders, products = [], lojaInfo }) {
  const { hora, agora } = useRelogioDoPainel();
  useTelaCheiaAutomatica();

  // O pedido leva o tempo do item mais demorado.
  const estimativaDoPedido = (pedido) =>
    Math.max(0, ...pedido.items.map((item) => tempoMedioDoProduto(products, item.name)));

  const total = COLUNAS_DO_PAINEL.reduce((soma, { key }) => soma + (groupedOrders[key] || []).length, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#F7F8FA] overflow-hidden"
      style={{ fontSize: "clamp(10px, 1.2vw, 16px)", paddingTop: "calc(env(safe-area-inset-top) + 24px)" }}
    >
      <CabecalhoDoPainel nomeLoja={lojaInfo?.nome} hora={hora} total={total} />

      <div className="flex flex-1 overflow-x-auto overflow-y-hidden">
        {COLUNAS_DO_PAINEL.map(({ key, titulo, sub }) => (
          <ColunaDoPainel
            key={key}
            coluna={key}
            titulo={titulo}
            sub={sub}
            pedidos={groupedOrders[key] || []}
            agora={agora}
            estimativaDoPedido={estimativaDoPedido}
          />
        ))}
      </div>
    </div>
  );
}
