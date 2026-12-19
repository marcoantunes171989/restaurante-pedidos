import {
  Clock, TrendingUp, Utensils, Bell, CheckCircle2, Hourglass, Receipt, Wallet,
  CalendarCheck, ChevronRight,
} from "lucide-react";
import OperationalHeader from "../components/OperationalHeader";
import OperationalBottomNav from "../components/OperationalBottomNav";
import OperationalMetricCard from "../components/OperationalMetricCard";

// Formato esperado dos indicadores e valor de reserva caso a tela não receba
// nada: a tela real recebe `kpis` por props, vindos da API (OperacaoMobileView
// em src/App.jsx). `variant` define a cor semântica do card (info = recebido,
// warning = em preparo, success = pronto; docs/design-tokens.md).
const KPIS_PADRAO = [
  { label: "Mesas abertas", value: "8", icon: Utensils, variant: "neutral" },
  { label: "Novos", value: "2", icon: Bell, variant: "info" },
  { label: "Em preparo", value: "5", icon: Clock, variant: "warning" },
  { label: "Prontos", value: "3", icon: CheckCircle2, variant: "success" },
  { label: "Aguardando pagamento", value: "4", icon: Hourglass, variant: "warning" },
  { label: "Contas em aberto", value: "6", icon: Receipt, variant: "neutral" },
];
const KPIS_FINANCEIRO_PADRAO = [
  { label: "Total a receber", value: "R$ 312,00", icon: Wallet, variant: "financial" },
  { label: "Faturado hoje", value: "R$ 1.847,00", icon: CalendarCheck, variant: "financial" },
  { label: "Turno atual", value: "R$ 1.847,00", icon: TrendingUp, variant: "financial" },
];

const CLASSE_TITULO_SECAO = "mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CLASSE_CARTAO_MODULO =
  "group flex items-center gap-3 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 text-left shadow-[0_1px_2px_rgba(43,35,32,0.04),0_2px_8px_rgba(43,35,32,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--op-nav-accent)]/30 hover:shadow-[0_4px_16px_rgba(43,35,32,0.09)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--op-nav-accent)]";

// Linha "Administrador · Acesso total" abaixo do título.
function UsuarioEPerfil({ user, role }) {
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-[var(--pp-text-body)]">
      <span className="font-semibold text-[var(--pp-text)]">{user}</span>
      <span aria-hidden="true" className="text-[var(--pp-border)]">·</span>
      <span className="font-semibold text-[var(--op-nav-accent)]">{role}</span>
    </p>
  );
}

// Grade de cards de uma seção (operação ou financeiro).
function SecaoDeIndicadores({ rotuloAria, titulo, classeGrade, indicadores, forcarVariante }) {
  return (
    <section aria-label={rotuloAria} className="mt-6">
      <h2 className={CLASSE_TITULO_SECAO}>{titulo}</h2>
      <div className={classeGrade}>
        {indicadores.map((k) => (
          <OperationalMetricCard
            key={k.label}
            title={k.label}
            value={k.value}
            icon={k.icon}
            variant={forcarVariante || k.variant}
            loading={k.loading}
            description={k.description}
          />
        ))}
      </div>
    </section>
  );
}

function CartaoDeModulo({ modulo, aoAbrir }) {
  const Icone = modulo.icon;
  const temContador = typeof modulo.count === "number" && modulo.count > 0;
  return (
    <button type="button" onClick={() => aoAbrir?.(modulo.id)} className={CLASSE_CARTAO_MODULO}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--op-nav-accent-soft)]">
        {Icone && <Icone aria-hidden="true" size={20} className="text-[var(--op-nav-accent)]" strokeWidth={2} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="font-semibold text-[var(--pp-text)]">{modulo.label}</span>
          {temContador && (
            <span className="rounded-full bg-[var(--op-nav-accent)] px-1.5 py-0.5 text-[10px] font-semibold text-white">{modulo.count}</span>
          )}
        </span>
        {modulo.desc && <span className="mt-0.5 block truncate text-xs text-[var(--pp-text-muted)]">{modulo.desc}</span>}
      </span>
      <ChevronRight aria-hidden="true" size={18} className="shrink-0 text-[var(--pp-text-muted)] transition-transform duration-200 group-hover:translate-x-0.5" />
    </button>
  );
}

export default function OperationalCentral({
  user = "Administrador",
  role = "Acesso total",
  onOpen,
  onExit,
  active = "central",
  kpis = KPIS_PADRAO,
  kpisFinanceiro = KPIS_FINANCEIRO_PADRAO,
  modules = [],
  navItems = [],
}) {
  return (
    // paddingTop reserva a área do notch/barra de status (env(safe-area-inset-top));
    // sem isso, em celulares reais, o topo do cartão fica coberto e corta o
    // título. pb-28 reserva espaço para a barra de navegação fixa.
    <div className="min-h-[100dvh] w-full pb-28" style={{ background: "var(--pp-bg)", paddingTop: "env(safe-area-inset-top)" }}>
      <div className="mx-auto max-w-[1400px] px-4 pb-6 pt-6 md:px-6 md:pt-10 lg:px-10">
        <OperationalHeader
          titulo="Central Operacional"
          statusLabelOnline="Operação em tempo real"
          comLogo={false}
          onFechar={onExit}
          meta={<UsuarioEPerfil user={user} role={role} />}
        />

        <SecaoDeIndicadores
          rotuloAria="Resumo operacional"
          titulo="Operação agora"
          classeGrade="grid grid-cols-2 gap-3 sm:grid-cols-3"
          indicadores={kpis}
        />

        <SecaoDeIndicadores
          rotuloAria="Resumo financeiro"
          titulo="Financeiro"
          classeGrade="grid grid-cols-1 gap-3 sm:grid-cols-3"
          indicadores={kpisFinanceiro}
          forcarVariante="financial"
        />

        {/* Acesso rápido: reaproveita a contagem real por módulo (sem duplicar
            lógica) e só aparece quando há módulos liberados para o usuário. */}
        {modules.length > 0 && (
          <section aria-label="Acesso rápido aos módulos" className="mt-6">
            <h2 className={CLASSE_TITULO_SECAO}>Acesso rápido</h2>
            <div className="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2 lg:grid-cols-4">
              {modules.map((modulo) => (
                <CartaoDeModulo key={modulo.id} modulo={modulo} aoAbrir={onOpen} />
              ))}
            </div>
          </section>
        )}
      </div>

      <OperationalBottomNav items={navItems} active={active} onNavigate={(id) => onOpen?.(id)} />
    </div>
  );
}
