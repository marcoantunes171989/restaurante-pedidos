import { Bell, Check, X } from "lucide-react";
import { CLASSES, descreverIdade, ESTILO_FUNDO_MOBILE, visualDoTipo } from "./apresentacaoSino";

function SemNotificacoes() {
  return (
    <div
      className="p-8 text-center"
    >
      <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--pp-info-soft)]">
        <Bell aria-hidden="true" size={22} className="text-[var(--pp-info)]" strokeWidth={1.8} />
      </span>
      <p className="text-sm font-semibold text-[var(--pp-text)]">Não há notificações no momento.</p>
      <p className="mt-1 text-xs text-[var(--pp-text-body)]">As novas atualizações da operação aparecerão aqui.</p>
    </div>
  );
}

function LinhaDeNotificacao({ notificacao, aoAbrir }) {
  const { Icone, tom } = visualDoTipo(notificacao.tipo);
  const classeFundo = notificacao.lida ? "bg-[var(--pp-surface)]" : "bg-[var(--pp-info-soft)]";
  return (
    <li>
      <button
        onClick={() => aoAbrir(notificacao)}
        type="button"
        className={`flex w-full min-h-[44px] items-start gap-3 border-b border-[var(--pp-border)] p-3.5 text-left transition hover:bg-[var(--pp-bg)] ${classeFundo}`}
      >
        <span aria-hidden="true" className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${tom}`}>
          <Icone size={15} />
        </span>
        <span
          className="min-w-0 flex-1"
        >
          <span
            className="flex items-center gap-2"
          >
            <span className="min-w-0 flex-1 break-words text-sm font-semibold text-[var(--pp-text)]">{notificacao.titulo}</span>
            {!notificacao.lida && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--pp-info)]" aria-label="Não lida" />}
          </span>
          <span className="mt-0.5 block break-words text-xs text-[var(--pp-text-body)]">{notificacao.corpo}</span>
          <span className="mt-1 block text-[11px] text-[var(--pp-text-muted)]">{descreverIdade(notificacao.criadoEmISO)}</span>
        </span>
      </button>
    </li>
  );
}

function ConteudoDaLista({ carregando, erro, itens, aoAbrir }) {
  if (carregando) return <div className="p-6 text-center text-sm text-[var(--pp-text-muted)]">Carregando…</div>;
  if (erro) return <div role="alert" className="p-6 text-center text-sm text-[var(--pp-danger)]">{erro}</div>;
  if (!itens.length) return <SemNotificacoes />;
  return (
    <ul>
      {itens.map((item) => (
        <LinhaDeNotificacao key={item.id} notificacao={item} aoAbrir={aoAbrir} />
      ))}
    </ul>
  );
}

function TopoDoPainel({ naoLidas, aoMarcarTodas, aoFechar }) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-[var(--pp-border)] p-4">
      <h2 className="text-sm font-semibold text-[var(--pp-text)]">Notificações{naoLidas > 0 ? ` (${naoLidas})` : ""}</h2>
      <div
        className="flex items-center gap-2"
      >
        {(naoLidas > 0) && (
          <button
            onClick={aoMarcarTodas}
            type="button"
            className="flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--pp-primary-text)] hover:bg-[var(--pp-bg)]"
          >
            <Check aria-hidden="true" size={13} /> Marcar todas como lidas
          </button>
        )}
        <button onClick={aoFechar} type="button" aria-label="Fechar notificações" className={CLASSES.botaoFechar}>
          <X aria-hidden="true" size={16} />
        </button>
      </div>
    </div>
  );
}

/**
 * Painel de notificações, renderizado via portal em document.body: o
 * <header> de OrdersHeader tem `overflow-hidden`, que recortava o painel
 * quando ele era `absolute` dentro dele. Desktop/tablet (>=640px): popover
 * ancorado no botão; mobile: bottom sheet com overlay.
 */
const PAPEL_DA_JANELA = "dialog";
const ROTULO_DAS_NOTIFICACOES = "Notificações";
const estiloAncorado = ({ top, left, width, maxHeight }) => ({ top, left, width, maxHeight });

export function PainelNotificacoes({ painelRef, ehDesktop, pos, naoLidas, carregando, erro, itens, aoAbrir, aoMarcarTodas, aoFechar }) {
  const ancorado = ehDesktop && pos;
  const estilo = ancorado
    ? estiloAncorado(pos)
    : { paddingBottom: "env(safe-area-inset-bottom)" };
  return (
    <>
      {!ehDesktop && <div className={CLASSES.fundoMobile} style={ESTILO_FUNDO_MOBILE} onClick={aoFechar} aria-hidden="true" />}
      <div
        ref={painelRef}
        role={PAPEL_DA_JANELA}
        aria-label={ROTULO_DAS_NOTIFICACOES}
        className={`pp-notif-panel z-[100] flex flex-col ${ehDesktop ? CLASSES.painelDesktop : CLASSES.painelMobile}`}
        style={estilo}
      >
        <TopoDoPainel naoLidas={naoLidas} aoMarcarTodas={aoMarcarTodas} aoFechar={aoFechar} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ConteudoDaLista carregando={carregando} erro={erro} itens={itens} aoAbrir={aoAbrir} />
        </div>
      </div>
    </>
  );
}

// Aviso flutuante quando chega uma notificação nova com o painel fechado.
export function AvisoFlutuante({ aviso, aoVer, aoDispensar }) {
  const { Icone, tom } = visualDoTipo(aviso.tipo);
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
      <span
        className="min-w-0 flex-1"
      >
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
      <button type="button" onClick={aoDispensar} aria-label="Dispensar aviso" className={CLASSES.botaoFechar}>
        <X aria-hidden="true" size={16} />
      </button>
    </div>
  );
}

export function BotaoSino({ botaoRef, escuro, aberto, naoLidas, pulsar, aoAlternar }) {
  const sufixo = naoLidas > 1 ? "s" : "";
  const rotulo = `Abrir notificações${naoLidas > 0 ? ` — ${naoLidas} não lida${sufixo}` : ""}`;
  const classeContador = escuro ? "right-0 top-0 border-[#011E2F]" : "-right-1 -top-1 border-[var(--pp-surface)]";
  return (
    <button
      ref={botaoRef}
      onClick={aoAlternar}
      type="button"
      aria-label={rotulo}
      aria-haspopup={PAPEL_DA_JANELA}
      aria-expanded={aberto}
      title={ROTULO_DAS_NOTIFICACOES}
      className={`${CLASSES.botaoBase} ${escuro ? CLASSES.botaoEscuro : CLASSES.botaoClaro}`}
    >
      <Bell aria-hidden="true" size={18} />
      {naoLidas > 0 && (
        <span
          className={`${pulsar ? "animate-pulse " : ""}absolute min-w-[18px] rounded-full border-2 ${classeContador} bg-[var(--pp-danger)] px-1 text-[10px] font-semibold leading-[16px] text-white`}
        >
          {naoLidas > 9 ? "9+" : naoLidas}
        </span>
      )}
    </button>
  );
}
