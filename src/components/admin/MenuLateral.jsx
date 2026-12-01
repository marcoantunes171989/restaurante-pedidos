import React from "react";
import { Pin, PinOff, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { LogoPP } from "../BrandLogo.jsx";
import { menuComConfiguracoesAgrupadas } from "../../lib/centralConfiguracoes.js";
import { abrirOperacaoMobile } from "../../lib/operacaoMobileNav";
import { ADMIN_COZINHA_NAV } from "../../lib/adminCozinhaNav";

// ════════════════════════════════════════════════════════════
//  Menu lateral do painel: preferências (grupos fixos / recolher) e a
//  faixa só de ícones do menu recolhido no computador.
// ════════════════════════════════════════════════════════════
const cxSidebar = (...c) => c.filter(Boolean).join(" ");

// Preferências discretas do menu: manter os grupos abertos (fixo) e, no
// computador, recolher o menu para a faixa só de ícones.
export function SidebarPreferencias({ fixo, onAlternarFixo, onRecolher }) {
  return (
    <div className="flex items-center gap-1 border-b border-white/10 px-3 py-1.5">
      <button type="button" onClick={onAlternarFixo} aria-pressed={fixo} data-testid="menu-fixo"
        title={fixo ? "Grupos fixos: ficam abertos. Toque para voltar a abrir um por vez." : "Toque para manter os grupos do menu sempre abertos"}
        className={cxSidebar("flex min-h-[30px] min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/80",
          fixo ? "text-white/85 hover:bg-white/[0.06]" : "text-white/55 hover:bg-white/[0.06] hover:text-white/80")}>
        {fixo ? <Pin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <PinOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        <span className="truncate">{fixo ? "Grupos fixos" : "Fixar grupos"}</span>
        <span className={cxSidebar("relative ml-auto h-3.5 w-6 shrink-0 rounded-full transition-colors", fixo ? "bg-[#5E8C31]" : "bg-white/20")} aria-hidden="true">
          <span className={cxSidebar("absolute top-0.5 h-2.5 w-2.5 rounded-full bg-white transition-all", fixo ? "left-[11px]" : "left-0.5")} />
        </span>
      </button>
      {onRecolher && (
        <button type="button" onClick={onRecolher} aria-label="Recolher menu lateral" title="Recolher menu (mostra só os ícones)" data-testid="menu-recolher"
          className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/80">
          <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// Menu recolhido (computador): faixa estreita só com os ícones, separados por
// grupo; o nome aparece ao passar o mouse. O primeiro botão expande de novo.
export function SidebarTrilho({ menu, ativo, setAdminSection, canAccessModule, assinaturaAtual, planoAtual, planoModulos, isSuperAdmin, irParaCozinha, onExpandir, onBuscar }) {
  const grupos = menuComConfiguracoesAgrupadas(menu);
  const botao = "relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/80";
  return (
    <>
      <div className="flex flex-col items-center gap-1 border-b border-white/10 py-3">
        <LogoPP size={30} />
        <button type="button" onClick={onExpandir} aria-label="Expandir menu lateral" title="Expandir menu" data-testid="menu-expandir"
          className={`${botao} mt-1 text-white/75 hover:bg-white/[0.08] hover:text-white`}>
          <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" onClick={onBuscar} aria-label="Abrir busca rápida (Ctrl K)" title="Buscar telas (Ctrl K)" className={`${botao} text-white/75 hover:bg-white/[0.08] hover:text-white`}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
        </button>
      </div>
      <nav className="scrollbar-none flex flex-1 flex-col items-center gap-0.5 overflow-y-auto overscroll-contain py-2" aria-label="Navegação principal">
        {grupos.map((g, gi) => (
          <React.Fragment key={g.grupo}>
            {gi > 0 && <span className="my-1.5 h-px w-8 bg-white/10" role="separator" aria-label={g.grupo} />}
            {g.itens.map((it) => {
              const sel = ativo === it.id || !!it.tambem?.includes(ativo);
              const bloq = !canAccessModule(it.id, { assinatura: assinaturaAtual, plano: planoAtual, planoModulos, isSuperAdmin });
              return (
                <button key={it.id} type="button" title={`${g.grupo} · ${it.label}${bloq ? " (outro plano)" : ""}`} aria-label={it.label} aria-current={sel ? "page" : undefined}
                  onClick={() => { if (it.id === "operacaomobile") abrirOperacaoMobile(); else if (it.id === ADMIN_COZINHA_NAV.id) irParaCozinha?.(); else setAdminSection(it.id); }}
                  className={cxSidebar(botao, sel ? "bg-white/[0.14] text-white" : "text-white/70 hover:bg-white/[0.08] hover:text-white", bloq && "opacity-40")}>
                  <span className="text-base" aria-hidden="true">{it.icon}</span>
                  {!bloq && it.badge > 0 && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#5E8C31] ring-2 ring-[var(--pp-nav)]" aria-label={`${it.badge} não lida(s)`} />}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </nav>
    </>
  );
}
