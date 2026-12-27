import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, HelpCircle, LayoutDashboard, LogOut, Plus, Receipt, Settings } from "lucide-react";
import NotificationBell from "../../components/NotificationBell";
import { useOutsideClick } from "../../lib/useOutsideClick";

/**
 * Barra superior do PDV em UMA linha só (13/12/2026): à esquerda, qual caixa e se
 * está aberto; à direita, só o que se usa durante a venda (notificações, ajuda,
 * painel do administrador e operador). Abrir/fechar caixa fica na barra de ações. O restante (fundo de troco,
 * configurações e sair) fica no menu do operador, para não sair sem querer.
 */
export default function PdvTopoCaixa({
  caixaAberto = null,
  operadorCaixaAtual = null,
  currentUser,
  lojaInfo,
  agora,
  onAbrirAjuda,
  onAbrirConfiguracoes,
  onRecuperarCupom,
  onVoltarPainelAdmin,
  onSair,
  // Sem controle financeiro do caixa (migration 360): não há abrir/fechar; mostra o PDV padrão da venda.
  semControleCaixa = false,
  pdvNome = "",
  // Vários caixas abertos (migration 394): { varios, nome, trocar, abrirOutro }.
  caixaDoPc = null,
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
  const varios = !semControleCaixa && !!caixaDoPc?.varios;
  const nomeCaixa = varios && aberto ? caixaDoPc.nome : caixaAberto?.id != null ? `Caixa ${String(caixaAberto.id).slice(-2).padStart(2, "0")}` : "Caixa";
  const situacao = semControleCaixa ? (pdvNome ? `PDV ${pdvNome}` : "PDV padrão") : aberto ? `Aberto desde ${horaAbertura || "—"}` : varios ? "Nenhum caixa neste computador" : "Caixa fechado";

  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef(null);
  const botaoMenuRef = useRef(null);
  const [refsMenu] = useState(() => [menuRef, botaoMenuRef]);
  const fecharMenu = useCallback(() => setMenuAberto(false), []);
  useOutsideClick(refsMenu, menuAberto, fecharMenu);
  useEffect(() => {
    if (!menuAberto) return undefined;
    // Na captura: Esc fecha só o menu, sem acionar os atalhos da venda.
    function aoTecla(e) { if (e.key === "Escape") { e.stopPropagation(); setMenuAberto(false); } }
    window.addEventListener("keydown", aoTecla, true);
    return () => window.removeEventListener("keydown", aoTecla, true);
  }, [menuAberto]);

  const escolher = (acao) => () => { setMenuAberto(false); acao(); };

  return (
    <header
      data-testid="topo-caixa"
      className="flex min-h-14 shrink-0 items-center gap-2 bg-[#012E46] px-3 py-1.5 text-white sm:gap-3 sm:px-5"
      style={{ paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" }}
    >
      <div className="min-w-0 flex-1 leading-tight">
        {varios ? (
          <button type="button" onClick={caixaDoPc.trocar} data-testid="trocar-caixa" aria-haspopup="dialog" title="Trocar o caixa deste computador"
            className="pp-titulo-barra -ml-1.5 flex min-h-8 max-w-full items-center gap-1 rounded-lg px-1.5 text-left text-[15px] font-semibold text-white transition hover:bg-white/10">
            <span className="pp-cabe min-w-0">{aberto ? nomeCaixa : "Escolher caixa"}</span><ChevronDown size={16} aria-hidden="true" className="shrink-0 text-white/70" />
          </button>
        ) : (
          <p className="pp-titulo-barra pp-cabe text-[15px] font-semibold text-white">
            <span className="hidden min-[400px]:inline">PDV · </span>{nomeCaixa}<span className="hidden font-normal text-white/70 sm:inline"> · {lojaInfo?.ambiente || "Salão"}</span>
          </p>
        )}
        <p data-testid="status-caixa" title={aberto && fundoTroco ? `Fundo de troco ${fundoTroco}` : undefined} className="mt-0.5 inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 text-xs font-semibold text-white/85">
          <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${aberto ? "bg-[#1FB15C]" : "bg-white/40"}`} />
          <span className="pp-cabe leading-tight">{situacao}</span>
        </p>
      </div>

      <span className="hidden shrink-0 text-xs font-semibold tabular-nums text-white/70 lg:inline">{dataHora}</span>

      <div className="flex shrink-0 items-center gap-0.5">
        {/* Administrador: volta ao painel sem sair do sistema (no celular, pelo menu). */}
        {typeof onVoltarPainelAdmin === "function" && (
          <button type="button" data-testid="voltar-painel-admin" onClick={onVoltarPainelAdmin} title="Voltar ao painel administrativo" className="mr-1 hidden h-10 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white sm:inline-flex">
            <LayoutDashboard size={16} aria-hidden="true" /> <span className="hidden md:inline">Painel admin</span>
          </button>
        )}
        <NotificationBell escuro />
        {typeof onRecuperarCupom === "function" && (
          <button type="button" data-testid="recuperar-cupom-topo" onClick={onRecuperarCupom} aria-label="Recuperar cupom de uma venda fechada" title="Recuperar cupom (Alt+R)" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white/80 transition hover:bg-white/10 hover:text-white">
            <Receipt size={18} aria-hidden="true" />
          </button>
        )}
        {typeof onAbrirAjuda === "function" && (
          <button type="button" onClick={onAbrirAjuda} aria-label="Abrir a central de ajuda do PDV" title="Ajuda do PDV (F1)" className="hidden h-10 w-10 shrink-0 place-items-center rounded-lg text-white/80 transition hover:bg-white/10 hover:text-white sm:grid">
            <HelpCircle size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="relative shrink-0 border-l border-white/15 pl-2">
        <button
          ref={botaoMenuRef}
          type="button"
          data-testid="menu-operador"
          onClick={() => setMenuAberto((v) => !v)}
          aria-haspopup="menu"
          aria-expanded={menuAberto}
          aria-label={`Menu do operador ${nomeOperador}`}
          className="flex h-10 items-center gap-2 rounded-lg px-1 transition hover:bg-white/10"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#F38525] text-[11px] font-semibold text-[#012E46]">
            {nomeOperador.slice(0, 2).toUpperCase()}
          </span>
          <span className="hidden max-w-[150px] pp-cabe text-[12px] font-semibold text-white md:inline">{nomeOperador}</span>
          <ChevronDown size={14} aria-hidden="true" className={`hidden text-white/60 transition sm:block ${menuAberto ? "rotate-180" : ""}`} />
        </button>

        {menuAberto && (
          <div ref={menuRef} role="menu" className="absolute right-0 top-[calc(100%+8px)] z-[105] w-64 overflow-hidden rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text)] shadow-xl">
            <div className="border-b border-[var(--pp-border)] px-3.5 py-3">
              <p className="pp-cabe text-[13px] font-semibold">{nomeOperador}</p>
              <p className="text-[11px] font-semibold text-[var(--pp-text-muted)]">{nomeCaixa} · {situacao}</p>
              {aberto && fundoTroco && <p data-testid="fundo-troco" className="text-[11px] font-semibold text-[var(--pp-text-muted)]">Fundo de troco {fundoTroco}</p>}
              {dataHora && <p className="text-[11px] font-semibold text-[var(--pp-text-muted)] lg:hidden">{dataHora}</p>}
            </div>
            <div className="p-1.5">
              {typeof onVoltarPainelAdmin === "function" && <ItemMenu Icone={LayoutDashboard} onClick={escolher(onVoltarPainelAdmin)} className="sm:hidden">Painel admin</ItemMenu>}
              {typeof onAbrirAjuda === "function" && <ItemMenu Icone={HelpCircle} onClick={escolher(onAbrirAjuda)} className="sm:hidden">Ajuda do PDV</ItemMenu>}
              {aberto && !semControleCaixa && typeof caixaDoPc?.abrirOutro === "function" && <ItemMenu Icone={Plus} onClick={escolher(caixaDoPc.abrirOutro)}>Abrir outro caixa</ItemMenu>}
              {typeof onAbrirConfiguracoes === "function" && <ItemMenu Icone={Settings} onClick={escolher(onAbrirConfiguracoes)} rotuloAria="Configurações do PDV">Configurações do PDV</ItemMenu>}
              {typeof onSair === "function" && <ItemMenu Icone={LogOut} onClick={escolher(onSair)} rotuloAria="Sair e voltar ao login">Sair do sistema</ItemMenu>}
            </div>
          </div>
        )}
      </div>

    </header>
  );
}

function ItemMenu({ Icone, onClick, rotuloAria, className = "", children }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} aria-label={rotuloAria} className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] font-semibold text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)] ${className}`}>
      <Icone size={16} aria-hidden="true" /> {children}
    </button>
  );
}
