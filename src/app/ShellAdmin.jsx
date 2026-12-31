import { House, Menu, MessageCircle, Search, Store, Wallet } from "lucide-react";
import { canAccessModule } from "../lib/plans";
import { textoDoAviso } from "../lib/blocosDoMenu.js";
import { CARTAO_ADMIN_FOLGADO, ICONE_VAZIO_EMPRESA } from "../lib/estilosAdmin.js";
import { useLarguraMinima } from "../lib/useDetalheAoLado.js";
import { IconMesas } from "../components/PrimeIcons";
import { LogoPP } from "../components/BrandLogo";
import { CompanySelector, SelectEmpresaFoco } from "./SeletoresEmpresa.jsx";
import { AdminUserActions, MobileAdminDrawer, SidebarHeader, SidebarNavItems, juntarClasses } from "./MenuLateralAdmin.jsx";
import "../styles/menuLateral.css";

// Casca visual do painel admin: menu lateral (computador e tablet deitado), gaveta
// (tablet em pé), tela "Menu" com barra inferior (celular) e o topo com busca, empresa
// e conta. Só apresentação: o estado e as regras de acesso continuam no AdminView.

const LARGURA_TABLET = 640; // abaixo disso é celular: barra inferior no lugar da gaveta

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

function BuscaDeTelas({ aoAbrir, className }) {
  return (
    <button type="button" onClick={aoAbrir} aria-label="Abrir busca rápida (Ctrl K)"
      className={juntarClasses("min-h-11 min-w-0 items-center gap-2.5 rounded-xl px-3.5 text-left text-[14px] text-[var(--pp-text-muted)]", className)}>
      <Search className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">Buscar telas</span>
      <span className="pp-so-teclado hidden shrink-0 text-[12px] lg:inline">Ctrl K</span>
    </button>
  );
}

// Administrador geral troca de empresa aqui; os demais só veem o nome da sua.
function EmpresaDoTopo({ empresaFoco, comLogo }) {
  const { isSuperAdmin, lojas, lojaContexto, setLojaContexto, lojaInfo } = empresaFoco;
  const marca = comLogo ? <LogoPP size={36} /> : null;
  if (isSuperAdmin) return <CompanySelector lojas={lojas} valor={lojaContexto} onChange={setLojaContexto} marca={marca} />;
  return (
    <p className="pp-topo-empresa flex min-h-11 min-w-0 items-center gap-2.5 text-[14px] font-semibold">
      {marca || <Store className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />}
      <span className="min-w-0 pp-cabe">{lojaInfo?.nome || "Painel gerencial"}</span>
    </p>
  );
}

// `navegacao` reúne o que os itens do menu recebem nas três versões (lateral,
// gaveta e tela do celular): menu, seção ativa, plano e atalhos.
export function MenuLateralDoAdmin({ recolhido, aoAlternarRecolhido, navegacao, relatorios }) {
  if (recolhido) return null;
  return (
    <aside className="hidden h-full w-[280px] shrink-0 flex-col overflow-hidden bg-[var(--pp-nav)] lg:flex">
      <SidebarHeader onRecolher={aoAlternarRecolhido} />
      <SidebarNavItems {...navegacao} canAccessModule={canAccessModule} {...relatorios} />
    </aside>
  );
}

// Tablet em pé: a mesma barra abre por cima da tela. No celular quem abre é a TelaMenuDoCelular.
export function GavetaMobileDoAdmin({ aberta, aoFechar, gatilhoRef, navegacao, relatorios }) {
  const tablet = useLarguraMinima(LARGURA_TABLET);
  return (
    <MobileAdminDrawer open={aberta && tablet} onClose={aoFechar} triggerRef={gatilhoRef} titulo="Menu Pedido Prime">
      <SidebarHeader onClose={aoFechar} />
      <SidebarNavItems {...navegacao} canAccessModule={canAccessModule} onNavigate={aoFechar} {...relatorios} />
    </MobileAdminDrawer>
  );
}

// Celular: o menu é uma tela inteira, acima da barra inferior.
export function TelaMenuDoCelular({ aberta, aoFechar, navegacao, relatorios, aoBuscar }) {
  const tablet = useLarguraMinima(LARGURA_TABLET);
  if (!aberta || tablet) return null;
  const aoTeclar = (e) => { if (e.key === "Escape") aoFechar(); };
  return (
    <section aria-label="Menu" onKeyDown={aoTeclar} className="absolute inset-0 z-[70] overflow-y-auto overscroll-contain bg-[#F4F7F8] px-4 pb-6" style={{ paddingTop: "calc(env(safe-area-inset-top) + 24px)" }}>
      <h2 className="text-2xl font-semibold text-[#012E46]">Menu</h2>
      <BuscaDeTelas aoAbrir={() => { aoBuscar(); aoFechar(); }} className="my-4 flex w-full bg-[#E6ECEF]" />
      <SidebarNavItems {...navegacao} canAccessModule={canAccessModule} onNavigate={aoFechar} {...relatorios} claro />
    </section>
  );
}

// Atalhos da barra inferior: só entra o que o usuário tem no menu e no plano.
const ATALHOS_DO_CELULAR = [
  { id: "dashboard", rotulo: "Início", icone: <House size={21} strokeWidth={1.8} /> },
  { id: "mesas", rotulo: "Mesas", icone: <IconMesas /> },
  { id: "whatsapp", rotulo: "WhatsApp", icone: <MessageCircle size={21} strokeWidth={1.8} /> },
  { id: "financeiro", rotulo: "Financeiro", icone: <Wallet size={21} strokeWidth={1.8} /> },
];

export function BarraInferiorDoAdmin({ gatilhoRef, menuAberto, aoAlternarMenu, aoFecharMenu, navegacao }) {
  const tablet = useLarguraMinima(LARGURA_TABLET);
  const { menu, ativo, setAdminSection, assinaturaAtual, planoAtual, planoModulos, isSuperAdmin, liberacoes } = navegacao;
  const contexto = { assinatura: assinaturaAtual, plano: planoAtual, planoModulos, isSuperAdmin, liberacoes };
  const itens = menu.flatMap((g) => g.itens);
  const atalhos = ATALHOS_DO_CELULAR.filter((a) => itens.some((i) => i.id === a.id) && canAccessModule(a.id, contexto));
  const aviso = textoDoAviso(itens.filter((i) => i.id === "whatsapp"));
  if (tablet) return null;
  return (
    <nav aria-label="Atalhos do painel" className="pp-barra-inferior flex shrink-0 px-2 pt-1.5" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 6px)" }}>
      {atalhos.map((a) => (
        <button key={a.id} type="button" className="pp-barra-item" aria-current={!menuAberto && ativo === a.id ? "page" : undefined}
          onClick={() => { setAdminSection(a.id); aoFecharMenu(); }}>
          <span className="pp-barra-icone" aria-hidden="true">{a.icone}</span>
          {a.rotulo}
          {a.id === "whatsapp" && aviso && <span className="pp-barra-ponto" role="img" aria-label={aviso} />}
        </button>
      ))}
      <button ref={gatilhoRef} type="button" className="pp-barra-item" aria-expanded={menuAberto} onClick={aoAlternarMenu}>
        <span className="pp-barra-icone" aria-hidden="true"><Menu size={21} strokeWidth={1.8} /></span>
        Menu
      </button>
    </nav>
  );
}

// Topo do painel: botão do menu (tablet em pé, ou computador com o menu recolhido), busca, empresa e conta.
export function TopoDoAdmin({ gatilhoRef, menuAberto, aoAbrirMenu, recolhido, aoAlternarRecolhido, aoBuscar, empresaFoco, currentUser, onSair }) {
  const { isSuperAdmin, lojaInfo } = empresaFoco;
  const celular = !useLarguraMinima(LARGURA_TABLET);
  const botaoMenu = "min-h-11 shrink-0 items-center gap-2 rounded-xl bg-[#012E46] pl-3 pr-4 text-[14px] font-semibold text-white";
  return (
    <header className="pp-topo relative z-20 flex shrink-0 items-center justify-between gap-3 px-4 py-2 sm:min-h-[72px] sm:px-6" style={{ paddingTop: "calc(env(safe-area-inset-top) + 8px)" }}>
      {!celular && (
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button ref={gatilhoRef} type="button" onClick={aoAbrirMenu} aria-label="Abrir menu de navegação" aria-expanded={menuAberto} aria-controls="drawer-admin-mobile" className={`flex lg:hidden ${botaoMenu}`}>
            <Menu className="h-5 w-5" aria-hidden="true" /> Menu
          </button>
          {recolhido && (
            <button type="button" onClick={aoAlternarRecolhido} aria-label="Expandir menu lateral" title="Expandir menu" data-testid="menu-expandir" className={`hidden lg:flex ${botaoMenu}`}>
              <Menu className="h-5 w-5" aria-hidden="true" /> Menu
            </button>
          )}
          <BuscaDeTelas aoAbrir={aoBuscar} className="flex w-full max-w-[380px] bg-[#F4F7F8]" />
        </div>
      )}
      <div className={juntarClasses("flex min-w-0 items-center gap-3", celular && "flex-1 justify-between")}>
        <EmpresaDoTopo empresaFoco={empresaFoco} comLogo={celular} />
        <AdminUserActions currentUser={currentUser} isSuperAdmin={isSuperAdmin} lojaInfo={lojaInfo} onSair={onSair} />
      </div>
    </header>
  );
}
