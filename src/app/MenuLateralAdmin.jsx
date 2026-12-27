// Menu lateral do painel administrativo: cabeçalho, grupos, itens, subitens de
// Relatórios, menu do usuário e a gaveta usada no celular. É o único lugar que
// desenha itens de menu lateral; as cores saem dos tokens --pp-nav*.
import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronRight, LockKeyhole, LogOut, PanelLeftClose } from "lucide-react";
import { LogoPP } from "../components/BrandLogo";
import { ADMIN_COZINHA_NAV } from "../lib/adminCozinhaNav.js";
import { menuComConfiguracoesAgrupadas } from "../lib/centralConfiguracoes.js";
import { abrirOperacaoMobile } from "../lib/operacaoMobileNav";
import { relatorioVisivelNaLoja } from "../lib/relatoriosNav";
import { useScrollLock } from "../lib/scrollLock";

export const juntarClasses = (...classes) => classes.filter(Boolean).join(" ");

const FOCO_BRANCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/80";
const ELEMENTOS_FOCAVEIS = "button, a, input, select, [tabindex]:not([tabindex='-1'])";

// Cabeçalho: marca + contexto. onRecolher mostra o botão de recolher o menu
// no computador; onClose mostra o de fechar, usado só na gaveta do celular.
export function SidebarHeader({ subtitulo, onClose, onRecolher }) {
  return (
    <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
      <LogoPP size={34} />
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold leading-tight pp-cabe"><span className="text-white">PEDIDO</span> <span className="text-[var(--pp-primary)]">PRIME</span></p>
        <p className="text-[12px] text-white/70 pp-cabe">{subtitulo}</p>
      </div>
      {onRecolher && (
        <button type="button" onClick={onRecolher} aria-label="Recolher menu lateral" title="Recolher menu (mostra só os ícones)" data-testid="menu-recolher"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/80">
          <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {onClose && (
        <button onClick={onClose} aria-label="Fechar menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-white/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-nav-accent)]">✕</button>
      )}
    </div>
  );
}

function mensagemDoContador(badge, tipo) {
  return tipo === "espera" ? `${badge} conversa(s) esperando além da meta` : `${badge} mensagem(ns) não lida(s)`;
}

function ContadorDoMenu({ total, tipo }) {
  return (
    <span className={`ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[12px] font-semibold leading-none text-white ${tipo === "espera" ? "bg-[#C81E4A]" : "bg-[#5E8C31]"}`} role="img" aria-label={mensagemDoContador(total, tipo)}>
      {total > 99 ? "99+" : total}
    </span>
  );
}

// Item de navegação, recuado dentro do grupo e sem ícone (os ícones ficam no menu
// recolhido). Na gaveta do celular a área de toque é de 44 px.
export const SidebarItem = React.memo(function SidebarItem({ label, selected, blocked, title, onClick, ariaExpanded, badge = 0, badgeTipo }) {
  const aparencia = selected ? "bg-white/[0.14] font-semibold text-white" : "font-normal text-white/85 hover:bg-white/[0.06] hover:text-white";
  const aria = ariaExpanded !== undefined ? { "aria-expanded": ariaExpanded } : {};
  return (
    <button type="button" onClick={onClick} title={title} aria-current={selected ? "page" : undefined} {...aria}
      className={juntarClasses(
        "flex min-h-11 w-full items-center gap-2.5 rounded-[10px] py-1.5 pl-6 pr-3 text-[14px] transition-colors duration-150 lg:min-h-9",
        FOCO_BRANCO,
        aparencia
      )}>
      <span className={juntarClasses("min-w-0 text-left leading-5", blocked && "opacity-60")}>{label}</span>
      {!blocked && badge > 0 && <ContadorDoMenu total={badge} tipo={badgeTipo} />}
      {blocked && <LockKeyhole className="ml-auto h-3.5 w-3.5 shrink-0 text-white/45" aria-label="Disponível em outro plano" />}
    </button>
  );
});

// Subitem recuado do submenu (hoje só em "Relatórios"), na mesma linguagem do
// SidebarItem em escala menor.
export const SidebarSubItem = React.memo(function SidebarSubItem({ label, selected, onClick }) {
  const aparencia = selected ? "bg-white/[0.14] font-semibold text-white" : "font-medium text-white/60 hover:bg-white/[0.06] hover:text-white/90";
  return (
    <button onClick={onClick} aria-current={selected ? "page" : undefined}
      className={juntarClasses(
        "flex min-h-[32px] w-full items-center rounded-lg px-2.5 py-1.5 text-left text-[14px] tracking-[0.01em] transition-all duration-150 ease-out",
        FOCO_BRANCO,
        aparencia
      )}>
      <span className="min-w-0 leading-5">{label}</span>
    </button>
  );
});

// Grupo do menu (Visão Geral, Operação…): abre e fecha pelo título. Fechado, mostra
// a soma dos avisos dos itens, para nada ficar escondido.
export function SidebarSection({ titulo, aberto, onAlternar, avisos = 0, tipoDosAvisos, children }) {
  const id = useId();
  return (
    <section>
      <h3>
        <button type="button" onClick={onAlternar} aria-expanded={aberto} aria-controls={id}
          className={juntarClasses("flex min-h-11 w-full items-center gap-2 rounded-[10px] px-3 text-left text-[14px] font-semibold text-white transition-colors duration-150 hover:bg-white/[0.06] lg:min-h-10", FOCO_BRANCO)}>
          <span className="min-w-0 flex-1 leading-5">{titulo}</span>
          {!aberto && avisos > 0 && <ContadorDoMenu total={avisos} tipo={tipoDosAvisos} />}
          <ChevronRight className={juntarClasses("h-4 w-4 shrink-0 text-white/70 transition-transform duration-200 motion-reduce:transition-none", aberto && "rotate-90")} aria-hidden="true" />
        </button>
      </h3>
      <div id={id} hidden={!aberto} className="space-y-0.5 pb-2 pt-0.5">{children}</div>
    </section>
  );
}

// Usuário no topo: nome visível e, ao tocar, os dados da conta e a saída.
export function AdminUserActions({ currentUser, isSuperAdmin, lojaInfo, onSair }) {
  const nome = currentUser?.name || "Usuário";
  const papel = isSuperAdmin ? "Administrador geral" : (currentUser?.role || "Usuário");
  const versao = (typeof __APP_VERSION__ !== "undefined") ? __APP_VERSION__ : "local";
  const [aberto, setAberto] = useState(false);
  const raizRef = useRef(null);
  const botaoRef = useRef(null);
  useEffect(() => {
    if (!aberto) return undefined;
    const aoClicarFora = (e) => { if (!raizRef.current?.contains(e.target)) setAberto(false); };
    const aoTeclar = (e) => { if (e.key === "Escape") { setAberto(false); botaoRef.current?.focus(); } };
    document.addEventListener("pointerdown", aoClicarFora);
    document.addEventListener("keydown", aoTeclar);
    return () => { document.removeEventListener("pointerdown", aoClicarFora); document.removeEventListener("keydown", aoTeclar); };
  }, [aberto]);
  const sair = () => { setAberto(false); onSair(); };
  return (
    <div ref={raizRef} className="relative min-w-0 font-[inherit]">
      <button ref={botaoRef} type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} aria-label={`Conta de ${nome}`} data-testid="menu-usuario"
        className="flex min-h-11 max-w-full items-center gap-2 rounded-full border border-[var(--pp-border)] bg-white py-1 pl-3 pr-2.5 text-left transition-colors duration-150 hover:bg-[#F7F9FA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F38525]">
        <span className="min-w-0">
          <span className="block max-w-[10rem] pp-cabe text-[14px] font-semibold leading-4 text-[#012E46] sm:max-w-56">{nome}</span>
          <span className="hidden max-w-56 pp-cabe text-[12px] leading-4 text-[#667085] sm:block">{lojaInfo?.nome || papel}</span>
        </span>
        <ChevronDown className={juntarClasses("h-4 w-4 shrink-0 text-[#667085] transition-transform duration-200", aberto && "rotate-180")} aria-hidden="true" />
      </button>
      {aberto && (
        <div role="menu" className="pp-menu absolute right-0 top-full z-[90] mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white shadow-[0_18px_40px_-12px_rgba(1,46,70,0.28)]">
          <div className="border-b border-[#EEF2F4] p-3">
            <div className="min-w-0">
              <p className="pp-cabe text-sm font-semibold text-[#012E46]">{nome}</p>
              {currentUser?.email && <p className="pp-cabe text-xs text-[#667085]">{currentUser.email}</p>}
              <p className="pp-cabe text-xs text-[#667085]">{papel}{lojaInfo?.nome ? ` · ${lojaInfo.nome}` : ""}</p>
            </div>
          </div>
          <div className="p-1.5">
            <button type="button" role="menuitem" onClick={sair}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-[#C81E4A] transition-colors hover:bg-[#FDF2F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#C81E4A]">
              <LogOut className="h-4 w-4" aria-hidden="true" /> Sair do sistema
            </button>
          </div>
          <p className="border-t border-[#EEF2F4] px-3 py-2 text-[12px] text-[#667085]" data-testid="versao-sistema">Versão {versao}</p>
        </div>
      )}
    </div>
  );
}

// Dica ao passar o mouse: bloqueio por plano ou o destino de telas que abrem fora do painel.
function dicaDoItem(it, bloqueado) {
  if (bloqueado) return "Não liberado para a empresa";
  if (it.id === "operacaomobile") return "Abre a Central Operacional (tela cheia)";
  if (it.id === ADMIN_COZINHA_NAV.id) return "Abre o painel da Cozinha";
  return undefined;
}

const itemEstaAtivo = (it, ativo) => ativo === it.id || !!it.tambem?.includes(ativo);

// Um grupo aberto por vez: o da tela atual. Trocar de tela, também pela busca, abre o grupo dela.
function useGrupoAberto(grupos, ativo) {
  const grupoDaTela = grupos.find((g) => g.itens.some((it) => itemEstaAtivo(it, ativo)))?.grupo ?? null;
  const [estado, setEstado] = useState({ tela: ativo, grupo: grupoDaTela });
  if (estado.tela !== ativo) {
    const seguinte = { tela: ativo, grupo: grupoDaTela ?? estado.grupo };
    setEstado(seguinte);
    return [seguinte.grupo, () => {}];
  }
  const alternar = (nome) => setEstado((e) => ({ ...e, grupo: e.grupo === nome ? null : nome }));
  return [estado.grupo, alternar];
}

// Menu de navegação: monta os grupos com SidebarSection + SidebarItem (nenhum
// outro componente deve desenhar itens de menu).
export function SidebarNavItems({ menu, ativo, setAdminSection, canAccessModule, assinaturaAtual, planoAtual, planoModulos, isSuperAdmin, liberacoes, onNavigate, irParaCozinha, relatorioSub = "geral", onRelatorioSubChange = () => {}, vendePorPeso = false, subitensRelatorios = [] }) {
  const contextoDoPlano = { assinatura: assinaturaAtual, plano: planoAtual, planoModulos, isSuperAdmin, liberacoes };
  const grupos = menuComConfiguracoesAgrupadas(menu);
  const [grupoAberto, alternarGrupo] = useGrupoAberto(grupos, ativo);
  // Só conta o aviso de tela liberada: a bloqueada também não mostra contador no item.
  const comAviso = (g) => g.itens.filter((it) => it.badge > 0 && canAccessModule(it.id, contextoDoPlano));
  function aoClicar(it) {
    if (it.id === "operacaomobile") abrirOperacaoMobile();
    else if (it.id === ADMIN_COZINHA_NAV.id) irParaCozinha?.();
    else setAdminSection(it.id);
    onNavigate?.();
  }
  return (
    <nav className="scrollbar-none flex-1 overflow-y-auto overscroll-contain px-3 pb-4 pt-3" aria-label="Navegação principal">
      {grupos.map((g) => (
        <SidebarSection key={g.grupo} titulo={g.grupo} aberto={grupoAberto === g.grupo} onAlternar={() => alternarGrupo(g.grupo)}
          avisos={comAviso(g).reduce((soma, it) => soma + it.badge, 0)} tipoDosAvisos={comAviso(g).some((it) => it.badgeTipo === "espera") ? "espera" : undefined}>
          {g.itens.map((it) => {
            const sel = itemEstaAtivo(it, ativo);
            const bloq = !canAccessModule(it.id, contextoDoPlano);
            const ehRelatorios = it.id === "relatorios";
            const expandido = ehRelatorios && sel;
            return (
              <React.Fragment key={it.id}>
                <SidebarItem label={it.label} selected={sel} blocked={bloq} badge={it.badge || 0} badgeTipo={it.badgeTipo}
                  title={dicaDoItem(it, bloq)} ariaExpanded={ehRelatorios ? expandido : undefined} onClick={() => aoClicar(it)} />
                {expandido && (
                  <div className="ml-7 mt-0.5 space-y-0.5 border-l border-white/10 pl-2.5" aria-label="Subseções de Relatórios">
                    {subitensRelatorios.filter((sub) => relatorioVisivelNaLoja(sub.id, { vendePorPeso })).map((sub) => (
                      <SidebarSubItem key={sub.id} label={sub.label} selected={relatorioSub === sub.id}
                        onClick={() => { onRelatorioSubChange(sub.id); onNavigate?.(); }} />
                    ))}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </SidebarSection>
      ))}
    </nav>
  );
}

// Gaveta do celular: foco preso dentro dela, Esc e clique no fundo fecham, e o
// foco volta ao botão que a abriu.
export function MobileAdminDrawer({ open, onClose, triggerRef, children, titulo }) {
  useScrollLock(open);
  const panelRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    const painel = panelRef.current;
    painel?.querySelector(ELEMENTOS_FOCAVEIS)?.focus();
    const aoTeclar = (e) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key !== "Tab" || !painel) return;
      const focaveis = painel.querySelectorAll(ELEMENTOS_FOCAVEIS);
      if (focaveis.length === 0) return;
      const primeiro = focaveis[0], ultimo = focaveis[focaveis.length - 1];
      if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus(); }
    };
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      triggerRef?.current?.focus(); // devolve o foco ao botão que abriu a gaveta
    };
  }, [open]);
  if (!open) return null;
  return (
    <div id="drawer-admin-mobile" className="fixed inset-0 z-[70] flex lg:hidden" role="dialog" aria-modal="true" aria-label={titulo || "Menu de navegação"}>
      <div className="absolute inset-0 bg-black/50 animate-[pp-fade-in_220ms_ease-out_both]" onClick={onClose} aria-hidden="true" />
      <div ref={panelRef} className="pp-anim-left relative flex h-full w-[280px] max-w-[85vw] flex-col overflow-hidden bg-[var(--pp-nav)] shadow-2xl" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)", animationDuration: "220ms" }}>
        {children}
      </div>
    </div>
  );
}
