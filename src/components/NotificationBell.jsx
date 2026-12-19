import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, X, Check, ClipboardList, CreditCard } from "lucide-react";
import {
  fetchNotificacoes,
  escutarNotificacoes,
  marcarNotificacaoLida,
  marcarTodasNotificacoesLidas,
} from "../lib/supabase";
import {
  ouvirOutrasAbas,
  avisarOutrasAbas,
  avaliarNovas,
  prefsLocais,
  carregarPreferencias,
  tocarSomAlerta,
  EVENTO_PREFS_NOTIF,
} from "../lib/notificacoes";
import { useAnchoredPosition } from "../lib/useAnchoredPosition";
import { useOutsideClick } from "../lib/useOutsideClick";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import { solicitarNavegacaoInterna } from "../lib/historicoNavegacao";

// ── Constantes ────────────────────────────────────────────────
const DURACAO_AVISO_MS = 9000;
const MSG_ERRO_PADRAO = "Não foi possível carregar as notificações.";
const MINUTOS_POR_HORA = 60;
const HORAS_POR_DIA = 24;
const MS_POR_MINUTO = 60000;

// Ícone + tom por tipo: azul (informativo) para novo pedido, âmbar
// (aguardando) para o caixa aguardando pagamento. Tipos ainda não mapeados
// caem no sino neutro, nunca em terracota (reservado a ações).
const TIPO_CONFIG = {
  novo_pedido: { Icone: ClipboardList, tom: "bg-[var(--pp-info-soft)] text-[var(--pp-info)]" },
  caixa_aguardando: { Icone: CreditCard, tom: "bg-[var(--pp-warning-soft)] text-[var(--pp-warning-text)]" },
};
const TIPO_PADRAO = { Icone: Bell, tom: "bg-[var(--pp-bg)] text-[var(--pp-text-muted)]" };
const configDoTipo = (tipo) => TIPO_CONFIG[tipo] || TIPO_PADRAO;

// Classes e estilos reutilizados
const CLASSE_FUNDO_MOBILE = "fixed inset-0 z-[95] backdrop-blur-[2px]";
const ESTILO_FUNDO_MOBILE = { background: "rgba(33, 24, 20, 0.32)" };
const CLASSE_PAINEL_DESKTOP = "fixed rounded-[20px]";
const CLASSE_PAINEL_MOBILE = "fixed inset-x-0 bottom-0 max-h-[80dvh] w-full rounded-t-[22px]";
const CLASSE_BOTAO_BASE =
  "relative grid shrink-0 place-items-center transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)]";
const CLASSE_BOTAO_ESCURO = "h-10 w-10 rounded-lg text-white/80 hover:bg-white/10 hover:text-white";
const CLASSE_BOTAO_CLARO =
  "h-11 w-11 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]";
const CLASSE_BOTAO_FECHAR =
  "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]";

// Navegação validada pelo App (aplicarRota + History API): sem push da rota
// crua nem popstate sintético, então destino negado não fica na barra.
const navegarPara = (rota) => solicitarNavegacaoInterna(rota);

/** "agora", "há 5 min", "há 2h 05min" ou a data, conforme a idade. */
function tempoRelativo(iso) {
  const diferencaMs = Date.now() - new Date(iso).getTime();
  const minutos = Math.max(0, Math.round(diferencaMs / MS_POR_MINUTO));
  if (minutos < 1) return "agora";
  if (minutos < MINUTOS_POR_HORA) return `há ${minutos} min`;
  const horas = Math.floor(minutos / MINUTOS_POR_HORA);
  const resto = minutos % MINUTOS_POR_HORA;
  if (horas < HORAS_POR_DIA) {
    const complemento = resto ? ` ${String(resto).padStart(2, "0")}min` : "";
    return `há ${horas}h${complemento}`;
  }
  return new Date(iso).toLocaleDateString("pt-BR");
}

// ── Peças visuais ─────────────────────────────────────────────
function EstadoVazio() {
  return (
    <div className="p-8 text-center">
      <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--pp-info-soft)]">
        <Bell aria-hidden="true" size={22} className="text-[var(--pp-info)]" strokeWidth={1.8} />
      </span>
      <p className="text-sm font-semibold text-[var(--pp-text)]">Não há notificações no momento.</p>
      <p className="mt-1 text-xs text-[var(--pp-text-body)]">As novas atualizações da operação aparecerão aqui.</p>
    </div>
  );
}

function ItemNotificacao({ notificacao, aoAbrir }) {
  const { Icone, tom } = configDoTipo(notificacao.tipo);
  const fundo = !notificacao.lida ? "bg-[var(--pp-info-soft)]" : "bg-[var(--pp-surface)]";
  return (
    <li>
      <button
        onClick={() => aoAbrir(notificacao)}
        type="button"
        className={`flex w-full min-h-[44px] items-start gap-3 border-b border-[var(--pp-border)] p-3.5 text-left transition hover:bg-[var(--pp-bg)] ${fundo}`}
      >
        <span aria-hidden="true" className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tom}`}>
          <Icone size={15} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="min-w-0 flex-1 break-words text-sm font-semibold text-[var(--pp-text)]">{notificacao.titulo}</span>
            {!notificacao.lida && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--pp-info)]" aria-label="Não lida" />}
          </span>
          <span className="mt-0.5 block break-words text-xs text-[var(--pp-text-body)]">{notificacao.corpo}</span>
          <span className="mt-1 block text-[11px] text-[var(--pp-text-muted)]">{tempoRelativo(notificacao.criadoEmISO)}</span>
        </span>
      </button>
    </li>
  );
}

function CorpoDoPainel({ carregando, erro, itens, aoAbrir }) {
  if (carregando) {
    return <div className="p-6 text-center text-sm text-[var(--pp-text-muted)]">Carregando…</div>;
  }
  if (erro) {
    return <div role="alert" className="p-6 text-center text-sm text-[var(--pp-danger)]">{erro}</div>;
  }
  if (itens.length === 0) return <EstadoVazio />;
  return (
    <ul>
      {itens.map((n) => (
        <ItemNotificacao key={n.id} notificacao={n} aoAbrir={aoAbrir} />
      ))}
    </ul>
  );
}

function CabecalhoDoPainel({ naoLidas, aoMarcarTodas, aoFechar }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] p-4">
      <h2 className="text-sm font-semibold text-[var(--pp-text)]">Notificações{naoLidas > 0 ? ` (${naoLidas})` : ""}</h2>
      <div className="flex items-center gap-2">
        {naoLidas > 0 && (
          <button
            onClick={aoMarcarTodas}
            type="button"
            className="flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--pp-primary-text)] hover:bg-[var(--pp-bg)]"
          >
            <Check aria-hidden="true" size={13} /> Marcar todas como lidas
          </button>
        )}
        <button onClick={aoFechar} type="button" aria-label="Fechar notificações" className={CLASSE_BOTAO_FECHAR}>
          <X aria-hidden="true" size={16} />
        </button>
      </div>
    </div>
  );
}

/**
 * Painel de notificações. Renderizado via portal em document.body: o
 * <header> de OrdersHeader tem `overflow-hidden`, que recortava o painel
 * quando ele era `absolute` dentro dele. Fora da árvore, nenhum
 * overflow/transform de ancestral o corta. Desktop/tablet (>=640px):
 * popover ancorado no botão; mobile: bottom sheet com overlay.
 */
function PainelNotificacoes({ painelRef, ehDesktop, pos, naoLidas, carregando, erro, itens, aoAbrir, aoMarcarTodas, aoFechar }) {
  const estiloPainel = ehDesktop && pos
    ? { top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }
    : { paddingBottom: "env(safe-area-inset-bottom)" };
  return (
    <>
      {!ehDesktop && <div className={CLASSE_FUNDO_MOBILE} style={ESTILO_FUNDO_MOBILE} onClick={aoFechar} aria-hidden="true" />}
      <div
        ref={painelRef}
        role="dialog"
        aria-label="Notificações"
        className={`pp-notif-panel z-[100] flex flex-col ${ehDesktop ? CLASSE_PAINEL_DESKTOP : CLASSE_PAINEL_MOBILE}`}
        style={estiloPainel}
      >
        <CabecalhoDoPainel naoLidas={naoLidas} aoMarcarTodas={aoMarcarTodas} aoFechar={aoFechar} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <CorpoDoPainel carregando={carregando} erro={erro} itens={itens} aoAbrir={aoAbrir} />
        </div>
      </div>
    </>
  );
}

// Aviso flutuante quando chega uma notificação nova com o painel fechado.
function AvisoFlutuante({ aviso, aoVer, aoDispensar }) {
  const { Icone, tom } = configDoTipo(aviso.tipo);
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="notif-aviso-toast"
      className="fixed inset-x-3 top-3 z-[110] mx-auto flex max-w-md items-start gap-3 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-3.5 shadow-xl"
      style={{ marginTop: "env(safe-area-inset-top)" }}
    >
      <span aria-hidden="true" className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${tom}`}>
        <Icone size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-semibold text-[var(--pp-text)]">{aviso.titulo}</span>
        <span className="mt-0.5 block break-words text-xs text-[var(--pp-text-body)]">{aviso.corpo}</span>
        <button
          type="button"
          onClick={aoVer}
          className="mt-2 min-h-[32px] rounded-lg bg-[var(--pp-primary-hover)] px-3 text-xs font-semibold text-[#012E46] hover:bg-[var(--pp-primary)]"
        >
          Ver pedido
        </button>
      </span>
      <button type="button" onClick={aoDispensar} aria-label="Dispensar aviso" className={CLASSE_BOTAO_FECHAR}>
        <X aria-hidden="true" size={16} />
      </button>
    </div>
  );
}

function SinoComContador({ botaoRef, escuro, aberto, naoLidas, pulsar, aoAlternar }) {
  const plural = naoLidas > 1 ? "s" : "";
  const rotulo = `Abrir notificações${naoLidas > 0 ? ` — ${naoLidas} não lida${plural}` : ""}`;
  const posicaoContador = escuro ? "right-0 top-0 border-[#011E2F]" : "-right-1 -top-1 border-[var(--pp-surface)]";
  return (
    <button
      ref={botaoRef}
      onClick={aoAlternar}
      type="button"
      aria-label={rotulo}
      aria-haspopup="dialog"
      aria-expanded={aberto}
      title="Notificações"
      className={`${CLASSE_BOTAO_BASE} ${escuro ? CLASSE_BOTAO_ESCURO : CLASSE_BOTAO_CLARO}`}
    >
      <Bell aria-hidden="true" size={18} />
      {naoLidas > 0 && (
        <span
          className={`${pulsar ? "animate-pulse " : ""}absolute min-w-[18px] rounded-full border-2 ${posicaoContador} bg-[var(--pp-danger)] px-1 text-[10px] font-semibold leading-[16px] text-white`}
        >
          {naoLidas > 9 ? "9+" : naoLidas}
        </span>
      )}
    </button>
  );
}

// ── Componente principal ──────────────────────────────────────
export default function NotificationBell({ escuro = false }) {
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [prefs, setPrefs] = useState(() => prefsLocais());
  const [aviso, setAviso] = useState(null); // notificação nova exibida como aviso na tela
  const botaoRef = useRef(null);
  const painelRef = useRef(null);
  const vistosRef = useRef(null); // ids já conhecidos (null = 1ª lista ainda não chegou)
  const prefsRef = useRef(prefs);
  useEffect(() => { prefsRef.current = prefs; }, [prefs]);

  const naoLidas = useMemo(() => itens.filter((n) => !n.lida).length, [itens]);
  const { pos, ehDesktop } = useAnchoredPosition(botaoRef, aberto);

  // Carga inicial + assinaturas (realtime, outras abas, preferências).
  useEffect(() => {
    let cancelado = false;

    // Lista nova do servidor: o que for não lido e desconhecido (depois da
    // 1ª carga) vira aviso novo, com som e aviso visual conforme a preferência.
    const aplicarLista = (lista) => {
      const { vistos, novas } = avaliarNovas(vistosRef.current, lista);
      vistosRef.current = vistos;
      setItens(lista);
      setErro(null);
      if (!novas.length) return;
      const { som, alertasVisuais } = prefsRef.current;
      if (som && document.visibilityState === "visible") tocarSomAlerta();
      if (alertasVisuais) setAviso(novas[0]);
    };

    fetchNotificacoes()
      .then((lista) => { if (!cancelado) aplicarLista(lista); })
      .catch((e) => { if (!cancelado) setErro(e?.message || MSG_ERRO_PADRAO); })
      .finally(() => { if (!cancelado) setCarregando(false); });

    const pararRealtime = escutarNotificacoes((lista) => { if (!cancelado) aplicarLista(lista); });

    const pararBroadcast = ouvirOutrasAbas((mensagem) => {
      if (mensagem?.tipo !== "atualizado") return;
      fetchNotificacoes()
        .then((lista) => {
          vistosRef.current = avaliarNovas(vistosRef.current, lista).vistos;
          setItens(lista);
        })
        .catch(() => {});
    });

    carregarPreferencias().then((p) => { if (!cancelado) setPrefs(p); }).catch(() => {});
    const aoMudarPrefs = (evento) => { if (evento.detail) setPrefs(evento.detail); };
    window.addEventListener(EVENTO_PREFS_NOTIF, aoMudarPrefs);

    return () => {
      cancelado = true;
      pararRealtime();
      pararBroadcast();
      window.removeEventListener(EVENTO_PREFS_NOTIF, aoMudarPrefs);
    };
  }, []);

  // O aviso some sozinho.
  useEffect(() => {
    if (!aviso) return;
    const timer = setTimeout(() => setAviso(null), DURACAO_AVISO_MS);
    return () => clearTimeout(timer);
  }, [aviso]);

  // Contador no título da aba ("(2) Pedido Prime") ajuda quem está em outra
  // aba/janela a perceber que chegou pedido.
  useEffect(() => {
    if (!prefs.alertasVisuais || naoLidas === 0) return;
    const tituloOriginal = document.title;
    document.title = `(${naoLidas}) ${tituloOriginal}`;
    return () => { document.title = tituloOriginal; };
  }, [naoLidas, prefs.alertasVisuais]);

  const fechar = () => setAberto(false);
  useOutsideClick([botaoRef, painelRef], aberto, fechar);
  useBodyScrollLock(aberto && !ehDesktop);

  // Escape fecha e devolve o foco ao botão; ao abrir, o foco vai para o
  // primeiro elemento focável do painel.
  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (e) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("keydown", aoTeclar);
    const timer = setTimeout(() => painelRef.current?.querySelector("button, [href], input, [tabindex]")?.focus(), 0);
    const botao = botaoRef.current;
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      clearTimeout(timer);
      botao?.focus();
    };
  }, [aberto]);

  async function abrirNotificacao(notificacao) {
    if (!notificacao.lida) {
      setItens((atuais) => atuais.map((x) => (x.id === notificacao.id ? { ...x, lida: true } : x)));
      try {
        await marcarNotificacaoLida(notificacao.id);
        avisarOutrasAbas("atualizado");
      } catch { /* já refletido localmente */ }
    }
    setAberto(false);
    if (!notificacao?.rota) return;
    navegarPara(notificacao.rota);
  }

  async function marcarTodas() {
    setItens((atuais) => atuais.map((x) => ({ ...x, lida: true })));
    try {
      await marcarTodasNotificacoesLidas();
      avisarOutrasAbas("atualizado");
    } catch { /* já refletido localmente */ }
  }

  const verAviso = () => {
    const notificacao = aviso;
    setAviso(null);
    abrirNotificacao(notificacao);
  };

  return (
    <div className="relative">
      <SinoComContador
        botaoRef={botaoRef}
        escuro={escuro}
        aberto={aberto}
        naoLidas={naoLidas}
        pulsar={prefs.alertasVisuais}
        aoAlternar={() => setAberto((v) => !v)}
      />

      {aberto && createPortal(
        <PainelNotificacoes
          painelRef={painelRef}
          ehDesktop={ehDesktop}
          pos={pos}
          naoLidas={naoLidas}
          carregando={carregando}
          erro={erro}
          itens={itens}
          aoAbrir={abrirNotificacao}
          aoMarcarTodas={marcarTodas}
          aoFechar={fechar}
        />,
        document.body
      )}

      {aviso && !aberto && createPortal(
        <AvisoFlutuante aviso={aviso} aoVer={verAviso} aoDispensar={() => setAviso(null)} />,
        document.body
      )}
    </div>
  );
}
