import { Check, ChevronRight, Plus } from "lucide-react";
import { Janela } from "./ui.jsx";
import { botao, FOCO } from "./estilos.js";
import { detalheDoCaixa, nomeDoCaixa } from "../../lib/caixaDoComputador.js";

/** "Qual caixa este computador usa?" — um toque escolhe. Aparece com mais de um caixa aberto, ou ao tocar no caixa do topo. */
export default function EscolhaDoCaixa({ abertos, atualId = null, pdvs = [], operadores = [], onUsar, onAbrirOutro, onFechar, rotuloFechar = "Cancelar" }) {
  return (
    <Janela titulo={`Qual caixa este ${window.innerWidth < 768 ? "aparelho" : "computador"} usa?`} subtitulo="O que for recebido aqui entra no caixa escolhido." onFechar={onFechar} testid="escolha-do-caixa"
      rodape={(
        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" onClick={onFechar} className={botao("secundario")}>{rotuloFechar}</button>
          {onAbrirOutro && <button type="button" onClick={onAbrirOutro} data-testid="abrir-outro-caixa" className={botao("secundario")}><Plus size={16} aria-hidden="true" /> Abrir outro caixa</button>}
        </div>
      )}
    >
      <ul aria-label="Caixas abertos" className="space-y-2">
        {abertos.map((c) => {
          const atual = c.id === atualId;
          return (
            <li key={c.id}>
              <button type="button" aria-current={atual || undefined} onClick={() => onUsar(c.id)}
                className={`flex min-h-16 w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left transition ${FOCO} ${atual ? "border-[#012E46] bg-[#EEF4F7]" : "border-[#D0D5DD] bg-white hover:border-[#012E46] hover:bg-[#F7F9FA]"}`}>
                <span className="min-w-0 flex-1">
                  <span className="block pp-cabe text-base font-semibold text-[#012E46]">{nomeDoCaixa(c, pdvs)}</span>
                  <span className="block text-[13px] text-[var(--pp-text-muted)]">{detalheDoCaixa(c, operadores)}</span>
                </span>
                {atual
                  ? <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-[var(--pp-success)]"><Check size={16} aria-hidden="true" /> Em uso aqui</span>
                  : <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-[#012E46]" />}
              </button>
            </li>
          );
        })}
      </ul>
    </Janela>
  );
}
