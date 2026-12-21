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
  const caixa = `flex items-center justify-between gap-2 rounded-lg border ${SEPARADOR} bg-[var(--pp-bg)] px-2 py-1.5`;
  const classeRotulo = "inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--pp-text-muted)]";
  const ficha = (
    <div className={caixa}>
      <span className={classeRotulo}>{Icone ? <Icone size={11} aria-hidden="true" /> : null}{rotulo}</span>
      <span className="truncate text-[11px] font-semibold text-[var(--pp-text)]">{valor}</span>
    </div>
  );
  return ficha;
}

const AVISO_PEDIDOS_AUTOMATICOS = "Os pedidos lançados nesta mesa (tablet, comanda ou QR Code) aparecem aqui automaticamente.";
const DICA_SEM_SELECAO = "Toque em uma mesa ou pedido delivery. No Delivery, use Pagar vários para somar comandas no mesmo pagamento.";

/** Faixa de cima da ficha: nome da mesa, selo "Disponível" e a frase de apoio. */
function TopoDaFicha({ nomeDaMesa }) {
  const seloDisponivel = "shrink-0 rounded-md bg-[#DFF3E6] px-1.5 py-0.5 text-[9px] font-semibold uppercase text-[#1F7A3D]";
  const classeTitulo = "truncate text-[15px] font-semibold tracking-tight text-[var(--pp-text)]";
  const classeApoio = "mt-0.5 text-[10px] font-semibold text-[var(--pp-text-muted)]";
  const linhaDoTitulo = "flex items-center justify-between gap-2";
  const topo = (
    <div className={`shrink-0 border-b ${SEPARADOR} px-2.5 py-2`}>
      <div className={linhaDoTitulo}>
        <h2 className={classeTitulo}>{nomeDaMesa}</h2>
        <span className={seloDisponivel}>Disponível</span>
      </div>
      <p className={classeApoio}>Livre para receber um novo cliente</p>
    </div>
  );
  return topo;
}

/** Ficha da mesa livre: confirma à vista qual mesa será aberta. */
function MesaLivre({ mesa }) {
  const fichas = linhasDaMesa(mesa).map(([titulo, conteudo, Figura]) => (
    <FichaLinha key={titulo} rotulo={titulo} valor={conteudo} Icone={Figura} />
  ));
  const classeCorpo = "flex-1 space-y-1.5 px-2.5 py-2.5";
  const colunaDaFicha = "flex flex-1 flex-col overflow-hidden";
  const ficha = (
    <div className={colunaDaFicha}>
      <TopoDaFicha nomeDaMesa={mesa.label} />

      <div className={classeCorpo}>{fichas}</div>

      <div className={`shrink-0 border-t ${SEPARADOR} px-2.5 py-2`}>
        <p className="text-[10px] leading-snug text-[var(--pp-text-muted)]">{AVISO_PEDIDOS_AUTOMATICOS}</p>
      </div>
    </div>
  );
  return ficha;
}

function SemSelecao() {
  const centralizado = "flex flex-1 flex-col items-center justify-center gap-1.5 p-5 text-center";
  return (
    <div className={centralizado}>
      <p className={"text-[13px] font-semibold text-[var(--pp-text)]"}>Nenhuma conta selecionada</p>
      <p className={"max-w-xs text-[11px] text-[var(--pp-text-muted)]"}>{DICA_SEM_SELECAO}</p>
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
    <aside className={`flex w-full flex-col overflow-hidden ${SEPARADOR} bg-[var(--pp-surface)] ${className}`}>
      {painel}
    </aside>
  );
}
