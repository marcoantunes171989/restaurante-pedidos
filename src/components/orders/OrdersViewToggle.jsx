import { LayoutGrid, List } from "lucide-react";

// Alternador Kanban / Lista. A opção ativa é laranja (nunca dourado). Sem
// persistência: o projeto não guarda preferência de UI entre sessões, então a
// tela sempre abre em "Kanban".
const MODOS = [
  { chave: "kanban", rotulo: "Kanban", Icone: LayoutGrid },
  { chave: "lista", rotulo: "Lista", Icone: List },
];

const CLASSE_BOTAO_MODO =
  "flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--pp-primary-hover)] sm:flex-none";
function OrdersViewToggle({ view, onChange }) {
  return (
    <div role="tablist" aria-label="Modo de visualização" className="flex w-full gap-1 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] p-1 sm:w-auto">
      {MODOS.map(({ chave, rotulo, Icone }) => {
        const selecionado = view === chave;
        return (
          <button
            key={chave}
            type="button"
            role="tab"
            aria-selected={selecionado}
            onClick={() => onChange(chave)}
            className={`${CLASSE_BOTAO_MODO} ${selecionado ? "btn-laranja text-[#012E46]" : "text-[var(--pp-text-body)] hover:bg-[var(--pp-surface)]"}`}
          >
            <Icone aria-hidden="true" size={15} />
            {rotulo}
          </button>
        );
      })}
    </div>
  );
}

export default OrdersViewToggle;
