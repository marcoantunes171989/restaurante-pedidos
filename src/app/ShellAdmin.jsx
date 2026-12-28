import { Store } from "lucide-react";
import { canAccessModule } from "../lib/plans";
import { SidebarTrilho } from "../components/admin/MenuLateral";
import { CARTAO_ADMIN_FOLGADO, ICONE_VAZIO_EMPRESA } from "../lib/estilosAdmin.js";
import { CompanySelector, SelectEmpresaFoco, CAMPO_MENU, CAMPO_MENU_ICONE } from "./SeletoresEmpresa.jsx";
import { AdminUserActions, MobileAdminDrawer, SidebarHeader, SidebarNavItems, juntarClasses } from "./MenuLateralAdmin.jsx";

// Casca visual do painel admin: menu lateral (computador), gaveta (celular),
// barra superior do celular e o aviso de "Empresa em foco". Só apresentação:
// o estado e as regras de acesso continuam no AdminView.

const SEPARADOR_MENU = "border-b border-white/10 px-3 py-2";

function subtituloDoMenu({ isSuperAdmin, lojaInfo }) {
  if (isSuperAdmin) return "Administrador geral";
  return lojaInfo ? lojaInfo.nome : "Painel gerencial";
}

// Tela mostrada quando o módulo precisa de uma empresa e nenhuma está em foco.
export function AvisoSelecioneEmpresa({ isSuperAdmin, lojas, lojaContexto, setLojaContexto }) {
  const escolher = (id) => setLojaContexto(id != null ? Number(id) : null);
  return (
    <main className="mx-auto max-w-lg">
      <section className={CARTAO_ADMIN_FOLGADO}>
        <div className="text-center">
          <span className={ICONE_VAZIO_EMPRESA}><Store size={26} aria-hidden="true" /></span>
          <h3 className="text-lg font-semibold text-[var(--pp-text)]">Selecione uma empresa</h3>
          <p className="mt-2 text-sm text-[var(--pp-text-muted)]">{isSuperAdmin ? <>Como administrador geral, escolha a <b className="font-semibold text-[#012E46]">Empresa em foco</b> para visualizar somente os dados reais desta empresa, sem misturar informações de outras lojas.</> : <>Seu usuário precisa estar vinculado a uma empresa válida para visualizar os indicadores. Solicite o ajuste ao administrador geral.</>}</p>
          {isSuperAdmin && <SelectEmpresaFoco lojas={lojas} valor={lojaContexto} onChange={escolher} />}
        </div>
      </section>
    </main>
  );
}

function BuscaRapidaDoMenu({ aoAbrir }) {
  return (
    <div className={SEPARADOR_MENU}>
      <button
        onClick={aoAbrir}
        aria-label="Abrir busca rápida (Ctrl K)"
        className={`group ${CAMPO_MENU} border-white/[0.08] bg-white/[0.05] hover:bg-white/[0.08]`}
      >
        <span className={CAMPO_MENU_ICONE}><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg></span>
        <span className="min-w-0 flex-1 pp-cabe text-[14px] font-medium text-white/80">Buscar telas</span>
        <span className="pp-so-teclado hidden shrink-0 rounded-md border border-white/10 px-1.5 py-0.5 text-[12px] font-medium text-white/55 lg:inline">Ctrl K</span>
      </button>
    </div>
  );
}

function EmpresaEmFocoDoMenu({ lojas, lojaContexto, setLojaContexto }) {
  return (
    <div className={SEPARADOR_MENU}>
      <span className="sr-only">Empresa em foco</span>
      <CompanySelector lojas={lojas} valor={lojaContexto} onChange={setLojaContexto} />
    </div>
  );
}

// `navegacao` reúne o que os itens do menu recebem nas três versões (trilho,
// lateral aberto e gaveta): menu, seção ativa, plano e atalhos.
export function MenuLateralDoAdmin({ recolhido, aoAlternarRecolhido, navegacao, relatorios, empresaFoco, aoBuscar }) {
  const { isSuperAdmin, lojas, lojaContexto, setLojaContexto } = empresaFoco;
  const subtitulo = subtituloDoMenu(empresaFoco);
  return (
    <aside
      className={juntarClasses("hidden lg:flex h-full shrink-0 flex-col overflow-hidden bg-[var(--pp-nav)] transition-[width] duration-200", recolhido ? "w-[72px]" : "w-64")}
      data-recolhido={recolhido ? "true" : "false"}
    >
      {recolhido ? (
        <SidebarTrilho {...navegacao} canAccessModule={canAccessModule} onExpandir={aoAlternarRecolhido} onBuscar={aoBuscar} />
      ) : (
        <>
          <SidebarHeader subtitulo={subtitulo} onRecolher={aoAlternarRecolhido} />
          {isSuperAdmin && <EmpresaEmFocoDoMenu lojas={lojas} lojaContexto={lojaContexto} setLojaContexto={setLojaContexto} />}
          <BuscaRapidaDoMenu aoAbrir={aoBuscar} />
          <SidebarNavItems {...navegacao} canAccessModule={canAccessModule} {...relatorios} />
        </>
      )}
    </aside>
  );
}

export function GavetaMobileDoAdmin({ aberta, aoFechar, gatilhoRef, navegacao, relatorios, empresaFoco, aoBuscar }) {
  const { isSuperAdmin, lojas, lojaContexto, setLojaContexto } = empresaFoco;
  const subtitulo = subtituloDoMenu(empresaFoco);
  return (
    <MobileAdminDrawer open={aberta} onClose={aoFechar} triggerRef={gatilhoRef} titulo="Menu Pedido Prime">
      <SidebarHeader subtitulo={subtitulo} onClose={aoFechar} />
      {isSuperAdmin && <EmpresaEmFocoDoMenu lojas={lojas} lojaContexto={lojaContexto} setLojaContexto={setLojaContexto} />}
      <BuscaRapidaDoMenu aoAbrir={() => { aoBuscar(); aoFechar(); }} />
      <SidebarNavItems {...navegacao} canAccessModule={canAccessModule} onNavigate={aoFechar} {...relatorios} />
    </MobileAdminDrawer>
  );
}

// Cabeçalho do celular/tablet: botão que abre a gaveta + ações do usuário.
export function CabecalhoMobileAdmin({ gatilhoRef, menuAberto, aoAbrirMenu, currentUser, isSuperAdmin, lojaInfo, onSair }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--pp-border)] bg-white px-3 py-2 sm:px-5" style={{ paddingTop: "calc(env(safe-area-inset-top) + 8px)" }}>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          ref={gatilhoRef}
          onClick={aoAbrirMenu}
          aria-label="Abrir menu de navegação"
          aria-expanded={menuAberto}
          aria-controls="drawer-admin-mobile"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-[#F7F9FA] text-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-nav-accent)] lg:hidden"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h16" /><path d="M4 12h16" /><path d="M4 17h16" /></svg>
        </button>
      </div>
      <AdminUserActions currentUser={currentUser} isSuperAdmin={isSuperAdmin} lojaInfo={lojaInfo} onSair={onSair} />
    </div>
  );
}
