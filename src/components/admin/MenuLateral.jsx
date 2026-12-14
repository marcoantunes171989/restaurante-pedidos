import React from "react";
import { PanelLeftOpen } from "lucide-react";
import { LogoPP } from "../BrandLogo.jsx";
import { menuComConfiguracoesAgrupadas } from "../../lib/centralConfiguracoes.js";
import { abrirOperacaoMobile } from "../../lib/operacaoMobileNav";
import { ADMIN_COZINHA_NAV } from "../../lib/adminCozinhaNav";

// ════════════════════════════════════════════════════════════
//  Menu lateral do painel: a faixa só de ícones do menu recolhido
//  no computador (o botão de recolher fica no cabeçalho do menu).
// ════════════════════════════════════════════════════════════
const cxSidebar = (...c) => c.filter(Boolean).join(" ");

// Menu recolhido (computador): faixa estreita só com os ícones, separados por
// grupo; o nome aparece ao passar o mouse. O primeiro botão expande de novo.
export function SidebarTrilho({ menu, ativo, setAdminSection, canAccessModule, assinaturaAtual, planoAtual, planoModulos, isSuperAdmin, liberacoes, irParaCozinha, onExpandir, onBuscar }) {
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
              const bloq = !canAccessModule(it.id, { assinatura: assinaturaAtual, plano: planoAtual, planoModulos, isSuperAdmin, liberacoes });
              return (
                <button key={it.id} type="button" title={`${g.grupo} · ${it.label}${bloq ? " (outro plano)" : ""}`} aria-label={it.label} aria-current={sel ? "page" : undefined}
                  onClick={() => { if (it.id === "operacaomobile") abrirOperacaoMobile(); else if (it.id === ADMIN_COZINHA_NAV.id) irParaCozinha?.(); else setAdminSection(it.id); }}
                  className={cxSidebar(botao, sel ? "bg-white/[0.14] text-white" : "text-white/70 hover:bg-white/[0.08] hover:text-white", bloq && "opacity-40")}>
                  <span className="text-base" aria-hidden="true">{it.icon}</span>
                  {!bloq && it.badge > 0 && <span className={`absolute right-1 top-1 h-2 w-2 rounded-full ring-2 ring-[var(--pp-nav)] ${it.badgeTipo === "espera" ? "bg-[#C81E4A]" : "bg-[#5E8C31]"}`} aria-label={it.badgeTipo === "espera" ? `${it.badge} conversa(s) esperando além da meta` : `${it.badge} não lida(s)`} />}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </nav>
    </>
  );
}
