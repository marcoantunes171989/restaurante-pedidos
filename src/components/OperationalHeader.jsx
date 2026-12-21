import { useReducedMotion, motion } from "framer-motion";
import { LogOut } from "lucide-react";
import { OperationalBrandLogo } from "./BrandLogo";
import NotificationBell from "./NotificationBell";
import NotificationSettings from "./NotificationSettings";
import { useOnline } from "../lib/useOnline";

const CLASSE_CHIP_BASE = "mb-1.5 inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold";
const CLASSE_CHIP_ONLINE = "border-[var(--pp-success)]/25 bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]";
const CLASSE_CHIP_OFFLINE = "border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-muted)]";
const TRANSICAO_DE_ENTRADA = { duration: 0.25 };
const SEPARADOR = <span aria-hidden="true" className="text-[var(--pp-border)]">·</span>;

// Chip "Operação em tempo real" / "Sem conexão", com o ponto pulsante quando online.
function ChipDeConexao({ online, rotuloOnline, reduzMovimento }) {
  return (
    <div role="status" className={`${CLASSE_CHIP_BASE} ${online ? CLASSE_CHIP_ONLINE : CLASSE_CHIP_OFFLINE}`}>
      {online && (
        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
          {!reduzMovimento && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--pp-success)] opacity-75" />}
          <span
            className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--pp-success)]"
          />
        </span>
      )}
      {online ? rotuloOnline : "Sem conexão"}
    </div>
  );
}

// Linha padrão "loja · usuário · nível de acesso" abaixo do título.
function LinhaDeContexto({ lojaInfo, usuarioNome, nivelAcesso }) {
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-[var(--pp-text-body)]">
      <span className="max-w-full truncate">{lojaInfo?.nome || "Operação da loja"}</span>
      {SEPARADOR}
      <span>{usuarioNome || "Operador"}</span>
      {nivelAcesso && (
        <>
          {SEPARADOR}
          <span className="font-semibold text-[var(--op-nav-accent)]">{nivelAcesso}</span>
        </>
      )}
    </p>
  );
}

/**
 * Cabeçalho operacional ÚNICO (Central, Pedidos, Cozinha, Bar e Caixa).
 * Reúne o antigo cabeçalho de OperationalCentral e o de OrdersHeader (hoje um
 * invólucro fino sobre este), na identidade azul petróleo. Partes variáveis:
 *  - comLogo: exibe a marca (telas de lista = true; Central = false);
 *  - statusLabelOnline: rótulo do chip quando online;
 *  - meta: ReactNode que substitui a linha de contexto; sem ele, compõe
 *    "loja · usuário · nível";
 *  - comNotificacoes: mostra sino e configurações junto do botão Sair, no topo
 *    à direita (telas de lista = true).
 * NotificationBell e NotificationSettings são autocontidos (JWT/RLS).
 */
export default function OperationalHeader({
  titulo,
  usuarioNome = "",
  lojaInfo,
  nivelAcesso = "",
  onFechar,
  statusLabelOnline = "Online",
  comLogo = true,
  meta = null,
  comNotificacoes = false,
}) {
  const reduzMovimento = useReducedMotion();
  const online = useOnline();

  return (
    <motion.header
      initial={reduzMovimento ? false : { opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={TRANSICAO_DE_ENTRADA}
      className="relative overflow-hidden rounded-[20px] border border-[var(--pp-border)] bg-[var(--pp-surface)] p-5 shadow-[0_1px_2px_rgba(43,35,32,0.04),0_4px_16px_rgba(43,35,32,0.05)] md:p-6"
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[var(--op-nav-accent)]" />

      <div
        className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"
      >
        <div
          className="flex min-w-0 items-center gap-3"
        >
          {comLogo && <OperationalBrandLogo />}
          <div className="min-w-0">
            <ChipDeConexao online={online} rotuloOnline={statusLabelOnline} reduzMovimento={reduzMovimento} />
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-[var(--pp-text)] md:text-[28px]">{titulo}</h1>
            {meta ?? <LinhaDeContexto lojaInfo={lojaInfo} usuarioNome={usuarioNome} nivelAcesso={nivelAcesso} />}
          </div>
        </div>

        {/* Ações no topo à direita (só ícones): sino, configurações e Sair. */}
        <div className="flex shrink-0 items-center gap-2 self-start">
          {comNotificacoes && (
            <>
              <NotificationBell />
              <NotificationSettings lojaId={lojaInfo?.id ?? null} />
              <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-[var(--pp-border)]" />
            </>
          )}
          <button
            type="button"
            onClick={onFechar}
            aria-label="Sair"
            title="Sair"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] transition-colors duration-150 hover:border-[var(--pp-danger)]/30 hover:bg-[var(--pp-danger-soft)] hover:text-[var(--pp-danger)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)]"
          >
            <LogOut aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
    </motion.header>
  );
}
