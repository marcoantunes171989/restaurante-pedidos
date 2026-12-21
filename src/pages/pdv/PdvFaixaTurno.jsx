// Bibliotecas, hooks e componentes compartilhados
import { forcarAtualizacaoApp } from "../../lib/versaoApp.js";

// Módulos do PDV
import { formatCurrency } from "./pdvHelpers";

const MARGENS_SEGURAS = {
  paddingLeft: "max(0.75rem, env(safe-area-inset-left))",
  paddingRight: "max(0.75rem, env(safe-area-inset-right))",
};

/** "19/12 · 14:30": dia e hora do relógio da tela; sem relógio, texto vazio. */
function diaEHora(agora) {
  if (!agora) return "";
  const dia = agora.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${dia} · ${hora}`;
}

/** Indicador do turno (rótulo + valor em negrito); some no celular para sobrar altura à venda. */
function Indicador({ rotulo, children, numerico = true }) {
  return (
    <span className="hidden sm:inline">{rotulo} <b className={`${numerico ? "tabular-nums " : ""}text-[var(--pp-text)]`}>{children}</b></span>
  );
}

/** Pílula que resume a situação das NFC-e e abre/fecha o resumo do turno. */
function ChipFiscal({ alertas, aoClicar }) {
  const comProblema = alertas > 0;
  return (
    <button
      type="button"
      onClick={aoClicar}
      data-testid="chip-fiscal"
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${comProblema ? "bg-[#FEF3E2] text-[var(--pp-laranja)]" : "bg-[#E6F4EA] text-[#1F7A3D]"}`}
    >
      <span aria-hidden="true" className="h-2 w-2 rounded-full bg-current" />
      {comProblema ? `NFC-e: ${alertas} com problema` : "NFC-e pronta"}
    </button>
  );
}

/**
 * Versão discreta que esta aba está rodando, para conferir com o que foi publicado sem abrir o menu.
 * O clique força a atualização na hora (SKIP_WAITING, limpa o cache e recarrega).
 */
function BotaoVersao({ versao }) {
  return (
    <button
      type="button"
      onClick={forcarAtualizacaoApp}
      data-testid="versao-pdv"
      className="shrink-0 text-[10px] text-[var(--pp-text-muted)] opacity-60 hover:opacity-100 hover:underline"
      title="Versão do sistema rodando nesta aba — toque para forçar atualizar"
    >
      v{versao}
    </button>
  );
}

// Faixa estreita do turno, numa única linha: hora, faturamento, ticket médio, mesas livres e
// situação das NFC-e. O link "ver resumo do turno" expande o painel completo (children), com
// alertas fiscais, mesas, cozinha e análise financeira. Inicia recolhido.
export default function PdvFaixaTurno({
  agora, faturamentoDia = 0, ticketMedio = 0, mesasDisponiveis = 0, pagamentoPendente = 0,
  nfceAtiva = false, alertasFiscais = 0, aberta = false, onAlternar, children, versao = "",
}) {
  return (
    <section className="shrink-0 border-b border-[var(--pp-border)] bg-[var(--pp-surface)]" data-testid="faixa-turno">
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 text-[12px] text-[var(--pp-text-muted)]"
        style={MARGENS_SEGURAS}
      >
        <b aria-hidden="true" className="text-[var(--pp-text)] lg:hidden">Venda PDV</b>
        <Indicador rotulo="Turno" numerico={false}>{diaEHora(agora)}</Indicador>
        <Indicador rotulo="Faturamento">{formatCurrency(faturamentoDia)}</Indicador>
        <Indicador rotulo="Ticket médio">{formatCurrency(ticketMedio)}</Indicador>
        <Indicador rotulo="Mesas livres">{mesasDisponiveis}</Indicador>
        {pagamentoPendente > 0 && <Indicador rotulo="Aguardando pagamento">{pagamentoPendente}</Indicador>}
        {nfceAtiva && <ChipFiscal alertas={alertasFiscais} aoClicar={onAlternar} />}
        <button type="button" aria-expanded={aberta} onClick={onAlternar} data-testid="btn-resumo-turno" className="ml-auto text-[12px] font-semibold text-[var(--pp-text-muted)] underline">
          {aberta ? "ocultar resumo do turno" : "ver resumo do turno"}
        </button>
        {versao && <BotaoVersao versao={versao} />}
      </div>
      {aberta && <div data-testid="resumo-turno-completo">{children}</div>}
    </section>
  );
}
