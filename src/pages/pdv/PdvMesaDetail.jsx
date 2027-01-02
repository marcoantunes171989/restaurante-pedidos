// Pacotes externos
import { Users } from "lucide-react";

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
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2">
      <span className="flex items-center gap-1 text-xs font-medium text-[var(--pp-text-muted)]">{Icone ? <Icone size={12} aria-hidden="true" /> : null}{rotulo}</span>
      <span className="block pp-cabe text-sm font-semibold text-[#012E46]">{valor}</span>
    </div>
  );
}

const AVISO_PEDIDOS_AUTOMATICOS = "Os pedidos lançados nesta mesa (tablet, comanda ou QR Code) aparecem aqui automaticamente.";
const DICA_SEM_SELECAO = "Toque em uma mesa ou pedido delivery. No Delivery, use Pagar vários para somar comandas no mesmo pagamento.";

/** Faixa de cima da ficha: nome da mesa, selo "Disponível" e a frase de apoio. */
function TopoDaFicha({ nomeDaMesa }) {
  return (
    <div className="shrink-0 border-b border-[var(--pp-border)] bg-white px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="pp-cabe text-lg font-semibold tracking-tight text-[#012E46]">{nomeDaMesa}</h2>
        <span className="shrink-0 rounded-full bg-[#DFF3E6] px-2.5 py-0.5 text-xs font-semibold text-[var(--pp-success-text)]">Disponível</span>
      </div>
      <p className="mt-0.5 text-xs text-[var(--pp-text-muted)]">Livre para receber um novo cliente</p>
    </div>
  );
}

/** Ficha da mesa livre: confirma à vista qual mesa será aberta. */
function MesaLivre({ mesa }) {
  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <TopoDaFicha nomeDaMesa={mesa.label} />
      <div className="grid flex-1 grid-cols-2 content-start gap-2 overflow-y-auto p-3">
        {linhasDaMesa(mesa).map(([titulo, conteudo, Figura]) => <FichaLinha key={titulo} rotulo={titulo} valor={conteudo} Icone={Figura} />)}
      </div>
      <div className="shrink-0 border-t border-[var(--pp-border)] bg-white px-3 py-2">
        <p className="text-xs leading-snug text-[var(--pp-text-muted)]">{AVISO_PEDIDOS_AUTOMATICOS}</p>
      </div>
    </div>
  );
}

function SemSelecao() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-1.5 p-5 text-center">
      <p className="text-base font-semibold text-[#012E46]">Nenhuma conta selecionada</p>
      <p className="max-w-xs text-[13px] text-[var(--pp-text-muted)]">{DICA_SEM_SELECAO}</p>
    </div>
  );
}

/**
 * Coluna do centro quando nenhuma venda está aberta: exibe a mesa livre escolhida ou, sem
 * seleção, o aviso para escolher uma. Itens e pagamento de uma conta real vivem em
 * PdvVendaCentro e PdvVendaResumo (mockup de 04/12/2026); aqui sobraram só os dois estados vazios. */
export default function PdvMesaDetail({ conta, mesaLivre = null, className = "" }) {
  if (conta) return null;
  const painel = mesaLivre ? <MesaLivre mesa={mesaLivre} /> : <SemSelecao />;
  return (
    <aside className={`flex w-full flex-col overflow-hidden border-[var(--pp-border)] bg-[#F7F9FA] ${className}`}>
      {painel}
    </aside>
  );
}
