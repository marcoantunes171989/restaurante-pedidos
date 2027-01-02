// Bibliotecas, hooks e componentes compartilhados
import { forcarAtualizacaoApp } from "../../lib/versaoApp.js";

// Módulos do PDV
import { formatCurrency as formatarMoeda } from "./pdvHelpers";

const LINHA_DO_TURNO = "flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 text-[12px] text-[var(--pp-text-muted)]";
const BOLINHA = "h-2 w-2 rounded-full bg-current";
const LINK_VERSAO = "shrink-0 text-xs text-[var(--pp-text-muted)] opacity-60 hover:opacity-100 hover:underline";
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
  const temAlerta = alertas > 0;
  const corDaPilula = temAlerta ? "bg-[#FEF3E2] text-[var(--pp-laranja)]" : "bg-[#E6F4EA] text-[var(--pp-success)]";
  const legenda = temAlerta ? `NFC-e: ${alertas} com problema` : "NFC-e pronta";
  const bolinha = <span aria-hidden="true" className={BOLINHA} />;
  const pilula = (
    <button type="button" onClick={aoClicar} data-testid="chip-fiscal"
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${corDaPilula}`}>
      {bolinha}
      {legenda}
    </button>
  );
  return pilula;
}

/**
 * Mostra, sem abrir o menu, qual versão esta aba executa — útil para comparar com a publicada.
 * Tocar no botão aplica a atualização imediatamente (SKIP_WAITING, cache limpo e recarga).
 */
function BotaoVersao({ versao }) {
  const dica = "Versão do sistema rodando nesta aba — toque para forçar atualizar";
  const botao = (
    <button type="button" onClick={forcarAtualizacaoApp} data-testid="versao-pdv" className={LINK_VERSAO} title={dica}>
      v{versao}
    </button>
  );
  return botao;
}

// Barra compacta do turno em uma linha só: data/hora, faturamento, ticket médio, mesas livres
// e estado das NFC-e. O botão "ver resumo do turno" abre o painel completo (children) com
// avisos fiscais, mesas, cozinha e análise financeira; começa fechado.
function PdvFaixaTurno({
  agora,
  faturamentoDia = 0,
  ticketMedio = 0,
  mesasDisponiveis = 0,
  pagamentoPendente = 0,
  nfceAtiva = false,
  alertasFiscais = 0,
  aberta = false,
  onAlternar,
  children,
  versao = "",
}) {
  const textoDoLink = aberta ? "ocultar resumo do turno" : "ver resumo do turno";
  return (
    <section className="shrink-0 border-b border-[var(--pp-border)] bg-[var(--pp-surface)]" data-testid="faixa-turno">
      <div className={LINHA_DO_TURNO} style={MARGENS_SEGURAS}>
        <b aria-hidden="true" className="text-[var(--pp-text)] lg:hidden">Venda PDV</b>
        <Indicador rotulo="Turno" numerico={false}>{diaEHora(agora)}</Indicador>
        <Indicador rotulo="Faturamento">{formatarMoeda(faturamentoDia)}</Indicador>
        <Indicador rotulo="Ticket médio">{formatarMoeda(ticketMedio)}</Indicador>
        <Indicador rotulo="Mesas livres">{mesasDisponiveis}</Indicador>
        {pagamentoPendente > 0 && <Indicador rotulo="Aguardando pagamento">{pagamentoPendente}</Indicador>}
        {nfceAtiva && <ChipFiscal alertas={alertasFiscais} aoClicar={onAlternar} />}
        <button
          type="button"
          aria-expanded={aberta}
          data-testid="btn-resumo-turno"
          className="ml-auto text-[12px] font-semibold text-[var(--pp-text-muted)] underline"
          onClick={onAlternar}
        >
          {textoDoLink}
        </button>
        {versao && <BotaoVersao versao={versao} />}
      </div>
      {aberta && (
        <div data-testid="resumo-turno-completo">{children}</div>
      )}
    </section>
  );
}

export default PdvFaixaTurno;
