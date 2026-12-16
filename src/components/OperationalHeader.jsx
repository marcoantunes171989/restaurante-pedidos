import { motion, useReducedMotion } from "framer-motion";
import { LogOut } from "lucide-react";
import { OperationalBrandLogo } from "./BrandLogo";
import NotificationBell from "./NotificationBell";
import NotificationSettings from "./NotificationSettings";
import { useOnline } from "../lib/useOnline";

/**
 * Cabeçalho operacional ÚNICO — Central, Pedidos, Cozinha, Bar e Caixa.
 * Unifica o antigo header inline de OperationalCentral e o OrdersHeader (que
 * agora é um wrapper fino sobre este), eliminando a duplicação de markup.
 * Identidade em azul petróleo (paleta oficial). Partes variáveis por props:
 *  - comLogo: exibe a marca (telas de lista = true; Central = false).
 *  - statusLabelOnline: rótulo do chip quando online.
 *  - meta: ReactNode opcional que substitui a linha de meta; se ausente,
 *    compõe "loja · usuário · nível".
 *  - comNotificacoes: exibe o sino + config no cluster de ações do topo, à
 *    direita, junto do botão Sair (só ícones) — telas de lista = true.
 *    (A busca por pedido/cliente foi removida das telas do operacional.)
 * NotificationBell/NotificationSettings continuam autocontidos (JWT/RLS).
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
  const online = useOnline();
  const reduzMovimento = useReducedMotion();

  return (
    <motion.header
      initial={reduzMovimento ? false : { opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
      className="relative overflow-hidden rounded-[20px] border border-[var(--pp-border)] bg-[var(--pp-surface)] p-5 shadow-[0_1px_2px_rgba(43,35,32,0.04),0_4px_16px_rgba(43,35,32,0.05)] md:p-6"
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-[var(--op-nav-accent)]" />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {comLogo && <OperationalBrandLogo />}
          <div className="min-w-0">
            <div role="status" className={`mb-1.5 inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              online ? "border-[var(--pp-success)]/25 bg-[var(--pp-success-soft)] text-[var(--pp-success-text)]" : "border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"
            }`}>
              {online && (
                <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                  {!reduzMovimento && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--pp-success)] opacity-75" />}
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--pp-success)]" />
                </span>
              )}
              {online ? statusLabelOnline : "Sem conexão"}
            </div>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight text-[var(--pp-text)] md:text-[28px]">{titulo}</h1>
            {meta ?? (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-[var(--pp-text-body)]">
                <span className="max-w-full truncate">{lojaInfo?.nome || "Operação da loja"}</span>
                <span aria-hidden="true" className="text-[var(--pp-border)]">·</span>
                <span>{usuarioNome || "Operador"}</span>
                {nivelAcesso && (
                  <>
                    <span aria-hidden="true" className="text-[var(--pp-border)]">·</span>
                    <span className="font-semibold text-[var(--op-nav-accent)]">{nivelAcesso}</span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>
        {/* Ações do cabeçalho — sino, config e Sair (só ícones), agrupados no
            topo à direita. Aproveita o espaço (antes o sino/config ficavam numa
            linha separada embaixo) e alinha todas as telas do operacional. */}
        <div className="flex shrink-0 items-center gap-2 self-start">
          {comNotificacoes && (
            <>
              <NotificationBell />
              <NotificationSettings lojaId={lojaInfo?.id ?? null} />
              <span aria-hidden="true" className="mx-0.5 h-6 w-px bg-[var(--pp-border)]" />
            </>
          )}
          <button
            type="button" onClick={onFechar} aria-label="Sair" title="Sair"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] bg-[var(--pp-surface)] text-[var(--pp-text-body)] transition-colors duration-150 hover:border-[var(--pp-danger)]/30 hover:bg-[var(--pp-danger-soft)] hover:text-[var(--pp-danger)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)]"
          >
            <LogOut aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
    </motion.header>
  );
}
