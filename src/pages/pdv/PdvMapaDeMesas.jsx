// Controle por mesa (migration 417): o caixa abre no mapa de mesas em tela cheia.
// Mesa livre → produtos; mesa ocupada → conta + produtos.
import { MESA_STATUS_META, formatCurrency, tempoAbertoISO } from "./pdvHelpers";
import { FOCO, botao } from "../../components/caixa/estilos.js";

export default function PdvMapaDeMesas({ mesas = [], agora, outrasContas = 0, onAbrir, onVerOutras }) {
  const ocupadas = mesas.filter((m) => m.status !== "livre").length;
  return (
    <main data-testid="mapa-de-mesas" className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[var(--pp-surface)] p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--pp-text)]">Selecione a mesa</h2>
          <p className="text-xs text-[var(--pp-text-muted)]">Disponíveis: {mesas.length - ocupadas} · Ocupadas: {ocupadas}</p>
        </div>
        {outrasContas > 0 && (
          <button type="button" onClick={onVerOutras} data-testid="ver-outras-contas" className={botao("secundario", "compacto")}>
            Outras contas abertas ({outrasContas})
          </button>
        )}
      </div>
      {mesas.length === 0 ? (
        <p className="m-auto max-w-sm text-center text-sm text-[var(--pp-text-muted)]">Nenhuma mesa cadastrada. Cadastre as mesas no painel para usar o controle por mesa.</p>
      ) : (
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] content-start gap-3">
          {mesas.map((mesa) => {
            const meta = MESA_STATUS_META[mesa.status] || MESA_STATUS_META.ocupada;
            const livre = mesa.status === "livre";
            const total = !livre && mesa.conta ? formatCurrency(mesa.conta.total || 0) : "";
            const tempo = !livre && mesa.conta ? tempoAbertoISO(mesa.conta.aberturaISO, agora) : "";
            return (
              <button key={mesa.key} type="button" onClick={() => onAbrir(mesa)} data-testid={`mapa-mesa-${mesa.numero}`} data-status={mesa.status}
                aria-label={[mesa.label, meta.label, total].filter(Boolean).join(" · ")}
                className={`flex min-h-28 min-w-0 flex-col justify-between gap-1 rounded-xl border-2 p-3 text-left transition active:scale-[0.98] hover:brightness-[0.98] ${FOCO} ${meta.border} ${meta.card}`}>
                <span className="flex items-center justify-between gap-1">
                  <span className={`text-3xl font-semibold leading-none tabular-nums ${meta.texto}`}>{String(mesa.numero).padStart(2, "0")}</span>
                  <span className={`h-3 w-3 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className={`block pp-cabe text-xs font-semibold ${meta.texto}`}>{meta.curto}</span>
                  <span className={`block pp-cabe text-sm font-semibold tabular-nums ${livre ? "text-[var(--pp-text-muted)]" : meta.texto}`}>
                    {livre ? (mesa.capacidade ? `${mesa.capacidade} lugares` : "") : [total, tempo].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </main>
  );
}
