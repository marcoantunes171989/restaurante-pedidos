// @vitest-environment jsdom
// Compara a ficha de mesa livre nova com a versão antiga (cópia textual no fim deste arquivo).
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import Nova from "./PdvMesaDetail.jsx";
// Imports usados pela cópia do código antigo (no fim do arquivo).
import { Users } from "lucide-react";

describe("PdvMesaDetail: novo × antigo", () => {
  it("HTML estático igual nos estados vazios e fichas de mesa", () => {
    const mesas = [
      { label: "Mesa 1" }, { label: "Mesa 2", capacidade: 4 }, { label: "M3", capacidade: 0, localizacao: "Varanda" },
      { label: "M4", capacidade: 2, localizacao: "Salão", nome: "Casal" }, { label: "M5", nome: "VIP" },
    ];
    const casos = [{}, { conta: {} }, { conta: { id: 1 }, mesaLivre: mesas[0] }, { className: "x y" }];
    for (const m of mesas) for (const className of [undefined, "w-72"]) casos.push({ mesaLivre: m, className });
    for (const p of casos) {
      expect(renderToStaticMarkup(<Nova {...p} />)).toBe(renderToStaticMarkup(<Antiga {...p} />));
    }
  });
});

// ---- Cópia textual do código antigo (HEAD antes da reescrita), usada só para comparação ----

/**
 * Ficha de "sem conta selecionada"/mesa livre — mostrada na coluna central
 * quando nenhuma venda está aberta. A grade de itens e o resumo/pagamento de
 * uma conta REAL agora são PdvVendaCentro + PdvVendaResumo (reescrita do
 * mockup enviado pelo usuário, 04/12/2026) — este componente ficou só com os
 * dois estados "vazios".
 */
function Antiga({ conta, mesaLivre = null, className = "" }) {
  if (conta) return null;
  return (
    <aside className={`flex w-full flex-col overflow-hidden border-[var(--pp-border)] bg-[var(--pp-surface)] ${className}`}>
      {mesaLivre ? (
        <MesaDisponivel mesa={mesaLivre} />
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-5 text-center">
          <p className="text-[13px] font-semibold text-[var(--pp-text)]">Nenhuma conta selecionada</p>
          <p className="max-w-xs text-[11px] text-[var(--pp-text-muted)]">
            Toque em uma mesa ou pedido delivery. No Delivery, use Pagar vários para somar comandas no mesmo pagamento.
          </p>
        </div>
      )}
    </aside>
  );
}

/** Ficha da mesa livre — confirma visualmente qual mesa vai abrir. */
function MesaDisponivel({ mesa }) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-[var(--pp-border)] px-2.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate text-[15px] font-semibold tracking-tight text-[var(--pp-text)]">{mesa.label}</h2>
          <span className="shrink-0 rounded-md bg-[#DFF3E6] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#1F7A3D]">
            Disponível
          </span>
        </div>
        <p className="mt-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">Livre para receber um novo cliente</p>
      </div>

      <div className="flex-1 space-y-1.5 px-2.5 py-2.5">
        <FichaLinha Icon={Users} rotulo="Capacidade" valor={mesa.capacidade ? `${mesa.capacidade} lugares` : "Não informada"} />
        {mesa.localizacao && <FichaLinha rotulo="Localização" valor={mesa.localizacao} />}
        {mesa.nome && <FichaLinha rotulo="Identificação" valor={mesa.nome} />}
        <FichaLinha rotulo="Conta" valor="Sem consumo lançado" />
      </div>

      <div className="shrink-0 border-t border-[var(--pp-border)] px-2.5 py-2">
        <p className="text-[10px] leading-snug text-[var(--pp-text-muted)]">
          Os pedidos lançados nesta mesa (tablet, comanda ou QR Code) aparecem aqui automaticamente.
        </p>
      </div>
    </div>
  );
}

function FichaLinha({ Icon, rotulo, valor }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pp-border)] bg-[var(--pp-bg)] px-2 py-1.5">
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--pp-text-muted)]">
        {Icon && <Icon size={11} aria-hidden="true" />}
        {rotulo}
      </span>
      <span className="truncate text-[11px] font-semibold text-[var(--pp-text)]">{valor}</span>
    </div>
  );
}
