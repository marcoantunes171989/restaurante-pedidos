// Menu lateral do painel administrativo: cabeçalho, módulos, telas, subitens de
// Relatórios, menu do usuário e a gaveta usada no tablet em pé. É o único lugar que
// desenha itens de menu lateral; as cores saem de .pp-menu (src/styles/menuLateral.css),
// que troca o tom quando o menu é a tela "Menu" do celular (.pp-menu-claro).
import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronsLeft, LockKeyhole, LogOut, X } from "lucide-react";
import { LogoPP } from "../components/BrandLogo";
import { ADMIN_COZINHA_NAV } from "../lib/adminCozinhaNav.js";
import { itensEmBlocos, textoDoAviso } from "../lib/blocosDoMenu.js";
import { menuComConfiguracoesAgrupadas } from "../lib/centralConfiguracoes.js";
import { abrirOperacaoMobile } from "../lib/operacaoMobileNav";
import { relatorioVisivelNaLoja } from "../lib/relatoriosNav";
import { useScrollLock } from "../lib/scrollLock";

// eslint-disable-next-line react-refresh/only-export-components -- exportado junto do componente e importado por outros arquivos; só afeta a recarga a quente no DEV
export const juntarClasses = (...classes) => classes.filter(Boolean).join(" ");

const ELEMENTOS_FOCAVEIS = "button, a, input, select, [tabindex]:not([tabindex='-1'])";

// Cabeçalho: a marca. onRecolher mostra o botão de recolher o menu no
// computador; onClose mostra o de fechar, usado só na gaveta.
export function SidebarHeader({ onClose, onRecolher }) {
  const botao = "pp-menu-botao flex h-11 w-11 shrink-0 items-center justify-center rounded-xl";
  return (
    <div className="flex h-[72px] shrink-0 items-center gap-2.5 pl-4 pr-2">
      <LogoPP size={36} />
      <p className="min-w-0 flex-1 text-[14px] font-semibold leading-tight text-white">PEDIDO <span className="pp-marca text-[var(--pp-laranja)]">PRIME</span></p>
      {onRecolher && (
        <button type="button" onClick={onRecolher} aria-label="Recolher menu lateral" title="Recolher menu" data-testid="menu-recolher" className={botao}>
          <ChevronsLeft className="h-5 w-5" aria-hidden="true" />
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Fechar menu" className={botao}><X size={20} aria-hidden="true" /></button>
      )}
    </div>
  );
}

// Tela dentro do módulo: só o nome, com o aviso por extenso quando houver.
export const SidebarItem = React.memo(function SidebarItem({ label, selected, blocked, title, onClick, ariaExpanded, aviso = "", separa = false }) {
  const aria = ariaExpanded !== undefined ? { "aria-expanded": ariaExpanded } : {};
  return (
    <button type="button" onClick={onClick} title={title} aria-current={selected ? "page" : undefined} {...aria}
      className={juntarClasses("pp-menu-tela", separa && "pp-menu-separa")}>
      <span className={juntarClasses("min-w-0 flex-1", blocked && "opacity-60")}>{label}</span>
      {!blocked && aviso && <span className="pp-menu-aviso">{aviso}</span>}
      {blocked && <LockKeyhole className="h-3.5 w-3.5 shrink-0 opacity-60" aria-label="Disponível em outro plano" />}
    </button>
  );
});

// Subitem recuado do submenu (hoje só em "Relatórios").
export const SidebarSubItem = React.memo(function SidebarSubItem({ label, selected, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-current={selected ? "page" : undefined} className="pp-menu-tela pp-menu-subtela">
      <span className="min-w-0">{label}</span>
    </button>
  );
});

// Grupo do menu (Visão Geral, Operação…): o título do módulo abre e fecha as telas dele.
// Fechado, mostra o aviso somado das telas, para nada ficar escondido.
export function SidebarSection({ titulo, aberto, onAlternar, aviso = "", children }) {
  const id = useId();
  return (
    <section className="pp-menu-modulo" data-aberto={aberto || undefined}>
      <h3>
        <button type="button" onClick={onAlternar} aria-expanded={aberto} aria-controls={id} className="pp-menu-titulo">
          <span className="min-w-0 flex-1">{titulo}</span>
          {!aberto && aviso && <span className="pp-menu-aviso">{aviso}</span>}
          <ChevronDown className="pp-menu-seta" aria-hidden="true" />
        </button>
      </h3>
      <div id={id} hidden={!aberto} className="pp-menu-telas">{children}</div>
    </section>
  );
}

const iniciais = (nome) => {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] || "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
};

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
      <button ref={botaoRef} type="button" onClick={() => setAberto((v) => !v)} aria-haspopup="menu" aria-expanded={aberto} aria-label={`Conta de ${nome}`} title={nome} data-testid="menu-usuario"
        className="pp-topo-conta flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[14px] font-semibold">
        {iniciais(nome)}
      </button>
      {aberto && (
        <div role="menu" className="pp-menu absolute right-0 top-full z-[90] mt-2 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[var(--pp-border)] bg-white">
          <div className="border-b border-[#EEF2F4] p-3">
            <div className="min-w-0">
              <p className="pp-cabe text-sm font-semibold text-[#012E46]">{nome}</p>
              {currentUser?.email && <p className="pp-cabe text-xs text-[#667085]">{currentUser.email}</p>}
              <p className="pp-cabe text-xs text-[#667085]">{papel}{lojaInfo?.nome ? ` · ${lojaInfo.nome}` : ""}</p>
            </div>
          </div>
          <div className="p-1.5">
            <button type="button" role="menuitem" onClick={sair}
              className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-[var(--pp-danger)] transition-colors hover:bg-[#FDF2F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--pp-danger)]">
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
export function SidebarNavItems({ menu, ativo, setAdminSection, canAccessModule, assinaturaAtual, planoAtual, planoModulos, isSuperAdmin, liberacoes, onNavigate, irParaCozinha, relatorioSub = "geral", onRelatorioSubChange = () => {}, vendePorPeso = false, subitensRelatorios = [], claro = false }) {
  const contextoDoPlano = { assinatura: assinaturaAtual, plano: planoAtual, planoModulos, isSuperAdmin, liberacoes };
  const grupos = menuComConfiguracoesAgrupadas(menu);
  const [grupoAberto, alternarGrupo] = useGrupoAberto(grupos, ativo);
  // Só conta o aviso de tela liberada: a bloqueada também não mostra aviso no item.
  const avisoDoGrupo = (g) => textoDoAviso(g.itens.filter((it) => canAccessModule(it.id, contextoDoPlano)));
  function aoClicar(it) {
    if (it.id === "operacaomobile") abrirOperacaoMobile();
    else if (it.id === ADMIN_COZINHA_NAV.id) irParaCozinha?.();
    else setAdminSection(it.id);
    onNavigate?.();
  }
  return (
    <nav className={juntarClasses("pp-menu", claro ? "pp-menu-claro" : "scrollbar-none min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6 pt-2")} aria-label="Navegação principal">
      {grupos.map((g) => (
        <SidebarSection key={g.grupo} titulo={g.grupo} aberto={grupoAberto === g.grupo} onAlternar={() => alternarGrupo(g.grupo)} aviso={avisoDoGrupo(g)}>
          {itensEmBlocos(g.grupo, g.itens).map((it) => {
            const sel = itemEstaAtivo(it, ativo);
            const bloq = !canAccessModule(it.id, contextoDoPlano);
            const ehRelatorios = it.id === "relatorios";
            const expandido = ehRelatorios && sel;
            return (
              <React.Fragment key={it.id}>
                <SidebarItem label={it.label} selected={sel} blocked={bloq} aviso={textoDoAviso([it])} separa={it.separa}
                  title={dicaDoItem(it, bloq)} ariaExpanded={ehRelatorios ? expandido : undefined} onClick={() => aoClicar(it)} />
                {expandido && (
                  <div role="group" aria-label="Telas de Resultados">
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

// Gaveta do celular e tablet em pé: foco preso dentro dela, Esc e clique no fundo fecham, e o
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
      // eslint-disable-next-line react-hooks/exhaustive-deps -- o foco deve voltar para o botão que existir no momento do fechamento
      triggerRef?.current?.focus(); // devolve o foco ao botão que abriu a gaveta
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reexecutar a cada render moveria o foco com a gaveta aberta
  }, [open]);
  if (!open) return null;
  return (
    <div id="drawer-admin-mobile" className="fixed inset-0 z-[70] flex lg:hidden" role="dialog" aria-modal="true" aria-label={titulo || "Menu de navegação"}>
      <div className="absolute inset-0 bg-black/50 animate-[pp-fade-in_220ms_ease-out_both]" onClick={onClose} aria-hidden="true" />
      <div ref={panelRef} className="pp-anim-left relative flex h-full w-[280px] max-w-[85vw] flex-col overflow-hidden bg-[var(--pp-nav)]" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)", animationDuration: "220ms" }}>
        {children}
      </div>
    </div>
  );
}
