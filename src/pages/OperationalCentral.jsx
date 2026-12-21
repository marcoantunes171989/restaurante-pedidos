import { Bell, CalendarCheck, CheckCircle2, ChevronRight, Clock, Hourglass, Receipt, TrendingUp, Utensils, Wallet } from "lucide-react";
import OperationalBottomNav from "../components/OperationalBottomNav";
import OperationalHeader from "../components/OperationalHeader";
import OperationalMetricCard from "../components/OperationalMetricCard.jsx";

// Formato esperado dos indicadores e valor de reserva caso a tela não receba
// nada: a tela real recebe `kpis` por props, vindos da API (OperacaoMobileView
// em src/App.jsx). `variant` define a cor semântica do card (info = recebido,
// warning = em preparo, success = pronto; docs/design-tokens.md).
const comoIndicadores = (linhas) => linhas.map(([label, value, icon, variant]) => ({ label, value, icon, variant }));

const KPIS_PADRAO = comoIndicadores([
  ["Mesas abertas", "8", Utensils, "neutral"],
  ["Novos", "2", Bell, "info"],
  ["Em preparo", "5", Clock, "warning"],
  ["Prontos", "3", CheckCircle2, "success"],
  ["Aguardando pagamento", "4", Hourglass, "warning"],
  ["Contas em aberto", "6", Receipt, "neutral"],
]);
const KPIS_FINANCEIRO_PADRAO = comoIndicadores([
  ["Total a receber", "R$ 312,00", Wallet, "financial"],
  ["Faturado hoje", "R$ 1.847,00", CalendarCheck, "financial"],
  ["Turno atual", "R$ 1.847,00", TrendingUp, "financial"],
]);

const CLASSE_TITULO_SECAO = "mb-3 text-xs font-semibold uppercase tracking-wide text-[var(--pp-text-muted)]";
const CLASSE_CARTAO_MODULO =
  "group flex items-center gap-3 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-surface)] p-4 text-left shadow-[0_1px_2px_rgba(43,35,32,0.04),0_2px_8px_rgba(43,35,32,0.05)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--op-nav-accent)]/30 hover:shadow-[0_4px_16px_rgba(43,35,32,0.09)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--op-nav-accent)]";

// Linha "Administrador · Acesso total" abaixo do título.
function UsuarioEPerfil({ user, role }) {
  return (
    <p
      className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm text-[var(--pp-text-body)]"
    >
      <span
        className="font-semibold text-[var(--pp-text)]"
      >{user}</span>
      <span
        aria-hidden="true"
        className="text-[var(--pp-border)]"
      >·</span>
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
      <span
        className="min-w-0 flex-1"
      >
        <span
          className="flex items-center gap-1.5"
        >
          <span className="font-semibold text-[var(--pp-text)]">{modulo.label}</span>
          {temContador && (
            <span className="rounded-full bg-[var(--op-nav-accent)] px-1.5 py-0.5 text-[10px] font-semibold text-white">{modulo.count}</span>
          )}
        </span>
        {modulo.desc && <span className="mt-0.5 block truncate text-xs text-[var(--pp-text-muted)]">{modulo.desc}</span>}
      </span>
      <ChevronRight
        aria-hidden="true"
        size={18}
        className="shrink-0 text-[var(--pp-text-muted)] transition-transform duration-200 group-hover:translate-x-0.5"
      />
    </button>
  );
}

// Seção "Acesso rápido": reaproveita a contagem real por módulo (sem duplicar lógica) e
// só aparece quando há módulos liberados para o usuário.
function AcessoRapido({ modules, onOpen }) {
  if (modules.length === 0) return null;
  return (
    <section
      aria-label="Acesso rápido aos módulos"
      className="mt-6"
    >
      <h2 className={CLASSE_TITULO_SECAO}>Acesso rápido</h2>
      <div
        className="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2 lg:grid-cols-4"
      >
        {modules.map((modulo) => (
          <CartaoDeModulo key={modulo.id} modulo={modulo} aoAbrir={onOpen} />
        ))}
      </div>
    </section>
  );
}

export default function OperationalCentral(props) {
  const {
    user = "Administrador",
    role = "Acesso total",
    onOpen,
    onExit,
    active = "central",
    kpis = KPIS_PADRAO,
    kpisFinanceiro = KPIS_FINANCEIRO_PADRAO,
    modules = [],
    navItems = [],
  } = props;
  return (
    // paddingTop reserva a área do notch/barra de status (env(safe-area-inset-top));
    // sem isso, em celulares reais, o topo do cartão fica coberto e corta o
    // título. pb-28 reserva espaço para a barra de navegação fixa.
    <div
      className="min-h-[100dvh] w-full pb-28"
      style={{ background: "var(--pp-bg)", paddingTop: "env(safe-area-inset-top)" }}
    >
      <div
        className="mx-auto max-w-[1400px] px-4 pb-6 pt-6 md:px-6 md:pt-10 lg:px-10"
      >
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

        <AcessoRapido modules={modules} onOpen={onOpen} />
      </div>

      <OperationalBottomNav items={navItems} active={active} onNavigate={(id) => onOpen?.(id)} />
    </div>
  );
}
