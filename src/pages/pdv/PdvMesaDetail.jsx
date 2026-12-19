// Pacotes externos
import { Users } from "lucide-react";

const SEPARADOR = "border-[var(--pp-border)]";

/** Linhas da ficha da mesa livre: [rótulo, valor, ícone]; linhas sem valor ficam de fora. */
function linhasDaMesa(mesa) {
  const capacidade = mesa.capacidade ? `${mesa.capacidade} lugares` : "Não informada";
  return [
    ["Capacidade", capacidade, Users],
    ["Localização", mesa.localizacao],
    ["Identificação", mesa.nome],
    ["Conta", "Sem consumo lançado"],
  ].filter(([, valor]) => valor);
}

function FichaLinha({ Icone, rotulo, valor }) {
  const moldura = `flex items-center justify-between gap-2 rounded-lg border ${SEPARADOR} bg-[var(--pp-bg)] px-2 py-1.5`;
  return (
    <div className={moldura}>
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--pp-text-muted)]">
        {Icone && <Icone size={11} aria-hidden="true" />}
        {rotulo}
      </span>
      <span className="truncate text-[11px] font-semibold text-[var(--pp-text)]">{valor}</span>
    </div>
  );
}

const AVISO_PEDIDOS_AUTOMATICOS = "Os pedidos lançados nesta mesa (tablet, comanda ou QR Code) aparecem aqui automaticamente.";
const DICA_SEM_SELECAO = "Toque em uma mesa ou pedido delivery. No Delivery, use Pagar vários para somar comandas no mesmo pagamento.";

/** Faixa de cima da ficha: nome da mesa, selo "Disponível" e a frase de apoio. */
function TopoDaFicha({ nomeDaMesa }) {
  const selo = "shrink-0 rounded-md bg-[#DFF3E6] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#1F7A3D]";
  return (
    <div className={`shrink-0 border-b ${SEPARADOR} px-2.5 py-2`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate text-[15px] font-semibold tracking-tight text-[var(--pp-text)]">{nomeDaMesa}</h2>
        <span className={selo}>Disponível</span>
      </div>
      <p className="mt-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]">Livre para receber um novo cliente</p>
    </div>
  );
}

/** Ficha da mesa livre: confirma à vista qual mesa será aberta. */
function MesaDisponivel({ mesa }) {
  const fichas = linhasDaMesa(mesa).map(([rotulo, valor, Icone]) => (
    <FichaLinha key={rotulo} rotulo={rotulo} valor={valor} Icone={Icone} />
  ));
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <TopoDaFicha nomeDaMesa={mesa.label} />

      <div className="flex-1 space-y-1.5 px-2.5 py-2.5">{fichas}</div>

      <div className={`shrink-0 border-t ${SEPARADOR} px-2.5 py-2`}>
        <p className="text-[10px] leading-snug text-[var(--pp-text-muted)]">{AVISO_PEDIDOS_AUTOMATICOS}</p>
      </div>
    </div>
  );
}

function SemSelecao() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-5 text-center">
      <p className="text-[13px] font-semibold text-[var(--pp-text)]">Nenhuma conta selecionada</p>
      <p className="max-w-xs text-[11px] text-[var(--pp-text-muted)]">{DICA_SEM_SELECAO}</p>
    </div>
  );
}

/**
 * Coluna central quando não há venda aberta: mostra a mesa livre escolhida ou o aviso de que
 * nada foi selecionado. A grade de itens e o pagamento de uma conta real ficam em
 * PdvVendaCentro e PdvVendaResumo (mockup de 04/12/2026); aqui restaram só estes dois estados vazios.
 */
export default function PdvMesaDetail({ conta, mesaLivre = null, className = "" }) {
  if (conta) return null;
  const conteudo = mesaLivre ? <MesaDisponivel mesa={mesaLivre} /> : <SemSelecao />;
  return (
    <aside className={`flex w-full flex-col overflow-hidden ${SEPARADOR} bg-[var(--pp-surface)] ${className}`}>
      {conteudo}
    </aside>
  );
}
