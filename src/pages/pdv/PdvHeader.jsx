import { Sun, Moon, Search, X, HelpCircle, LogOut, Settings, Plus, ClipboardList } from "lucide-react";
import { LogoPP } from "../../components/BrandLogo";
import NotificationBell from "../../components/NotificationBell";
import { CANAIS_PDV } from "./pdvHelpers";

/**
 * Cabeçalho do PDV — marca + canais (Mesa/Delivery/Comanda/Cliente/Pedido) + busca.
 * O ícone ? abre a Central de Ajuda (documentação viva da tela).
 * Sair encerra a sessão e volta para o login.
 */
export default function PdvHeader({
  canal = "mesa",
  onCanalChange,
  busca = "",
  onBuscaChange,
  onBuscar,
  currentUser,
  temaClaro = true,
  onToggleTema,
  onAbrirAjuda,
  onAbrirConfiguracoes,
  onNovaVendaBalcao,
  onNovaComanda,
  onSair,
}) {
  return (
    <header
      className="shrink-0 border-b border-[var(--pp-border)] bg-[var(--pp-surface)] px-3 py-1.5 sm:px-4 lg:px-4"
      style={{ paddingLeft: "max(0.75rem, env(safe-area-inset-left))", paddingRight: "max(0.75rem, env(safe-area-inset-right))" }}
    >
      <div className="flex flex-wrap items-center gap-2 lg:gap-2.5">
        {/* Abaixo de lg os canais ocupam a linha inteira: antes os botões da direita os espremiam até sumirem no celular. */}
        <div className="flex min-w-0 basis-full items-center gap-2 lg:flex-1 lg:basis-0">
          <LogoPP size={28} className="shrink-0" />
          {/* Em telas estreitas o nome aparece na faixa do turno, para não espremer os canais. */}
          <h1 className="sr-only shrink-0 whitespace-nowrap text-[13px] font-semibold text-[var(--pp-text)] lg:not-sr-only">Venda PDV</h1>

          <div
            role="tablist"
            aria-label="Canal do PDV"
            className="flex min-w-0 max-w-full flex-1 items-center gap-0.5 overflow-x-auto lg:flex-none rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] p-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {CANAIS_PDV.map(({ id, label, dica }) => {
              const on = canal === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  title={dica}
                  onClick={() => onCanalChange?.(id)}
                  className={`h-10 flex-1 shrink-0 rounded-md px-1.5 text-[11px] font-semibold transition sm:px-2.5 lg:h-8 lg:flex-none ${
                    on ? "btn-laranja text-[#012E46] shadow-sm" : "text-[var(--op-nav-accent)] hover:bg-[var(--pp-surface)]"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <form
          className="order-last flex w-full basis-full items-center lg:order-none lg:w-[268px] lg:basis-auto xl:w-[320px]"
          onSubmit={(e) => {
            e.preventDefault();
            onBuscar?.();
          }}
        >
          <label htmlFor="pdv-busca-global" className="sr-only">Buscar conta</label>
          <div className="relative w-full">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]" aria-hidden="true" />
            <input
              id="pdv-busca-global"
              value={busca}
              onChange={(e) => onBuscaChange?.(e.target.value)}
              placeholder="Buscar Pedido Nº, mesa, cliente, externo, pix, produto, valor…"
              className="h-11 w-full rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] pl-8 pr-8 text-base font-semibold text-[var(--pp-text)] outline-none transition placeholder:font-normal placeholder:text-[var(--pp-text-muted)] focus:border-[var(--pp-primary)] focus:bg-[var(--pp-surface)] lg:h-9 lg:text-[12px]"
            />
            {busca && (
              <button
                type="button"
                onClick={() => onBuscaChange?.("")}
                aria-label="Limpar busca"
                className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-[var(--pp-text-muted)] hover:bg-[var(--pp-bg)]"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </form>

        {/* "+Venda balcão" e "+Comanda" (seção 3.2 da V3): abrem uma venda nova, sem
            precisar escolher mesa primeiro. */}
        <div className="flex shrink-0 items-center gap-1.5">
          {typeof onNovaVendaBalcao === "function" && (
            <button
              type="button"
              onClick={onNovaVendaBalcao}
              title="Nova venda balcão (F4)"
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2.5 text-[12px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)] lg:h-9 lg:px-2 lg:text-[11px]"
            >
              <Plus size={14} aria-hidden="true" /> Balcão
            </button>
          )}
          {typeof onNovaComanda === "function" && (
            <button
              type="button"
              onClick={onNovaComanda}
              title="Nova comanda"
              className="inline-flex h-11 shrink-0 items-center gap-1 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2.5 text-[12px] font-semibold text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)] lg:h-9 lg:px-2 lg:text-[11px]"
            >
              <ClipboardList size={14} aria-hidden="true" /> Comanda
            </button>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 lg:ml-0">
          {typeof onAbrirAjuda === "function" && (
            <button
              type="button"
              onClick={onAbrirAjuda}
              aria-label="Abrir a central de ajuda do PDV"
              title="Ajuda do PDV (F1)"
              className="grid h-11 w-11 place-items-center rounded-lg border border-[var(--pp-primary)]/40 bg-[var(--pp-primary-soft)] text-[var(--pp-primary-text)] transition hover:border-[var(--pp-primary)] active:scale-[0.97] lg:h-9 lg:w-9"
            >
              <HelpCircle size={16} aria-hidden="true" />
            </button>
          )}
          {typeof onAbrirConfiguracoes === "function" && (
            <button
              type="button"
              onClick={onAbrirConfiguracoes}
              aria-label="Configurações do PDV"
              title="Configurações do PDV (aba inicial, modo balcão)"
              className="grid h-11 w-11 place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)] active:scale-[0.97] lg:h-9 lg:w-9"
            >
              <Settings size={15} aria-hidden="true" />
            </button>
          )}
          <NotificationBell />
          <button
            type="button"
            onClick={onToggleTema}
            aria-label={temaClaro ? "Alternar para tema escuro" : "Alternar para tema claro"}
            className="grid h-11 w-11 place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] transition hover:border-[var(--pp-primary)] active:scale-[0.97] lg:h-9 lg:w-9"
          >
            {temaClaro ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <div className="flex h-11 items-center gap-1.5 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-1.5 lg:h-9">
            <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--pp-primary-soft)] text-[10px] font-semibold text-[var(--pp-primary-text)]">
              {(currentUser?.name || "C").slice(0, 1).toUpperCase()}
            </span>
            <div className="hidden max-w-[8rem] leading-tight lg:block">
              <p className="truncate text-[11px] font-semibold text-[var(--pp-text)]">{currentUser?.name || "Caixa Operador"}</p>
              <p className="text-[9px] font-semibold text-[var(--pp-text-muted)]">Operador</p>
            </div>
          </div>
          {typeof onSair === "function" && (
            <button
              type="button"
              onClick={onSair}
              aria-label="Sair e voltar ao login"
              title="Sair"
              className="grid h-11 w-11 place-items-center rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-body)] transition hover:border-[var(--pp-danger)]/40 hover:bg-[var(--pp-danger-soft)] hover:text-[var(--pp-danger)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary)] active:scale-[0.97] lg:h-9 lg:w-9"
            >
              <LogOut size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
