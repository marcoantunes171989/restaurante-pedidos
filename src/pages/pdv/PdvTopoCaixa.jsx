import { Sun, Moon, HelpCircle, LogOut, Settings, ChevronLeft } from "lucide-react";
import NotificationBell from "../../components/NotificationBell";

/**
 * Barra superior do PDV (reescrita visual pedida pelo usuário, com o mockup em anexo):
 * identidade do caixa (nº, ambiente, aberto/fechado desde quando, fundo de troco) à
 * esquerda; operador, data/hora e "Fechar caixa (F12)" à direita. Substitui, no visual,
 * o antigo PdvHeader (canais em aba + busca) — a busca e as ações de nova venda
 * passaram para PdvListaUnica, e "Fechar caixa" abre o fluxo real já existente no
 * painel administrativo (CaixaSessaoAdmin), via onAbrirFecharCaixa.
 */
export default function PdvTopoCaixa({
  caixaAberto = null,
  operadorCaixaAtual = null,
  currentUser,
  lojaInfo,
  agora,
  temaClaro = true,
  onToggleTema,
  onAbrirAjuda,
  onAbrirConfiguracoes,
  onAbrirFecharCaixa,
  onVoltarPainelAdmin,
  onSair,
}) {
  const aberto = !!caixaAberto;
  const horaAbertura = caixaAberto?.abertoEmISO
    ? new Date(caixaAberto.abertoEmISO).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : null;
  const fundoTroco = caixaAberto?.valorAbertura != null
    ? Number(caixaAberto.valorAbertura).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : null;
  const dataHora = agora
    ? `${agora.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}, ${agora.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} · ${agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
    : "";
  const nomeOperador = operadorCaixaAtual?.nome || currentUser?.name || "Operador";

  return (
    <header
      data-testid="topo-caixa"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[var(--pp-border)] bg-[var(--pp-topbar,#011E2F)] px-3 py-2 text-white sm:px-4"
      style={{ paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-[15px] font-semibold tracking-tight">PDV</span>
        <span className="truncate text-[12px] font-semibold text-white/70">
          {caixaAberto?.id != null ? `Caixa ${String(caixaAberto.id).slice(-2).padStart(2, "0")}` : "Caixa"} · {lojaInfo?.ambiente || "Salão"}
        </span>
      </div>

      <div
        data-testid="status-caixa"
        className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white"
      >
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${aberto ? "bg-[#1FB15C]" : "bg-white/40"}`} />
        {aberto
          ? `Caixa aberto desde ${horaAbertura || "—"}${fundoTroco ? ` · fundo de troco ${fundoTroco}` : ""}`
          : "Caixa fechado"}
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {/* Administrador: volta ao painel sem sair do sistema. Fica aqui (e não flutuando no canto)
            para nunca cobrir F1/F2 do rodapé de atalhos. */}
        {typeof onVoltarPainelAdmin === "function" && (
          <button type="button" data-testid="voltar-painel-admin" onClick={onVoltarPainelAdmin} title="Voltar ao painel administrativo" className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/20 px-2.5 text-[12px] font-semibold text-white/90 transition hover:bg-white/10">
            <ChevronLeft size={15} aria-hidden="true" /> Painel admin
          </button>
        )}
        {typeof onAbrirAjuda === "function" && (
          <button type="button" onClick={onAbrirAjuda} aria-label="Abrir a central de ajuda do PDV" title="Ajuda do PDV (F1)" className="grid h-9 w-9 place-items-center rounded-lg text-white/80 transition hover:bg-white/10">
            <HelpCircle size={16} aria-hidden="true" />
          </button>
        )}
        {typeof onAbrirConfiguracoes === "function" && (
          <button type="button" onClick={onAbrirConfiguracoes} aria-label="Configurações do PDV" title="Configurações do PDV" className="grid h-9 w-9 place-items-center rounded-lg text-white/80 transition hover:bg-white/10">
            <Settings size={15} aria-hidden="true" />
          </button>
        )}
        <NotificationBell />
        <button type="button" onClick={onToggleTema} aria-label={temaClaro ? "Alternar para tema escuro" : "Alternar para tema claro"} className="grid h-9 w-9 place-items-center rounded-lg text-white/80 transition hover:bg-white/10">
          {temaClaro ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-l border-white/15 pl-3">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[#F38525] text-[11px] font-semibold text-[#012E46]">
          {nomeOperador.slice(0, 2).toUpperCase()}
        </span>
        <div className="hidden leading-tight sm:block">
          <p className="text-[9px] font-semibold uppercase text-white/60">Operador</p>
          <p className="truncate text-[12px] font-semibold text-white">{nomeOperador}</p>
        </div>
        <span className="hidden shrink-0 text-[11px] font-semibold text-white/70 lg:inline">{dataHora}</span>
        {typeof onAbrirFecharCaixa === "function" && (
          <button
            type="button"
            onClick={onAbrirFecharCaixa}
            title={aberto ? "Fechar caixa (F12)" : "Abrir caixa (F12)"}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 text-[12px] font-semibold text-[#012E46] transition hover:bg-white/90"
          >
            {aberto ? "Fechar caixa" : "Abrir caixa"} <kbd className="rounded bg-[#012E46]/10 px-1 text-[10px] font-semibold">F12</kbd>
          </button>
        )}
        {typeof onSair === "function" && (
          <button type="button" onClick={onSair} aria-label="Sair e voltar ao login" title="Sair" className="grid h-9 w-9 place-items-center rounded-lg text-white/70 transition hover:bg-white/10">
            <LogOut size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
