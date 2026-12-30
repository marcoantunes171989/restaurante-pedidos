// Emblemas (ponto de cor e palavra) e pequenos botões dos relatórios: indicadores do
// cupom, anomalias, status de estoque e classificação do cliente. As cores se
// limitam à paleta oficial do projeto.
import { BOTAO_ICONE_PERMANENCIA_BASE, LARANJA, PETROLEO } from "../../lib/estilosAdmin.js";
import { ESTOQUE_STATUS } from "./coresDosEmblemas.js";

// Ponto de cor + palavra: a cor nunca fica no texto, para manter o contraste.
function Pilula({ cor, children }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-[var(--pp-text)]">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: cor }} aria-hidden="true" />{children}
    </span>
  );
}

const INDICADOR_CUPOM_CORES = { cancelada: "#C81E4A", reimpressa: LARANJA, enviada: "#2F9E52", fiscal: PETROLEO, naoFiscal: "#8A7D73" };

export function BadgeCupom({ tipo, children }) {
  return <Pilula cor={INDICADOR_CUPOM_CORES[tipo] || INDICADOR_CUPOM_CORES.naoFiscal}>{children}</Pilula>;
}

// Anomalia: azul = informativo, laranja = atenção, vermelho = crítico e verde
// reservado para "sem anomalias".
const ANOMALIA_CORES = { azul: "#012E46", laranja: "#F38525", vermelho: "#C81E4A", verde: "#2F9E52" };

export function BadgeAnomalia({ cor, children }) {
  const hex = ANOMALIA_CORES[cor] || ANOMALIA_CORES.laranja;
  return <Pilula cor={hex}>{children}</Pilula>;
}

export function BadgeEstoque({ status }) {
  const s = ESTOQUE_STATUS[status] || ESTOQUE_STATUS.normal;
  return <Pilula cor={s.cor}>{s.label}</Pilula>;
}

export function BadgeCliente({ mapa, chave }) {
  const s = mapa[chave] || { label: chave, cor: "#64748B" };
  return <Pilula cor={s.cor}>{s.label}</Pilula>;
}

// Botão de ação rápida por cliente (32px). O stopPropagation impede que o
// clique também acione a linha da tabela (abrir o perfil duas vezes).
export function IconAcaoCliente({ icone, label, onClick, disabled = false, carregando = false }) {
  const bloqueado = disabled || carregando;
  const aparencia = disabled
    ? "cursor-not-allowed border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] opacity-40"
    : "cursor-pointer border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)] hover:bg-[rgba(1,46,70,0.04)] hover:text-[#012E46]";
  const girando = <span className="h-3 w-3 animate-spin rounded-full border-2 border-[var(--pp-border)] border-t-[#012E46]" />;
  return (
    <button type="button" title={label} aria-label={label} disabled={bloqueado}
      onClick={(e) => { e.stopPropagation(); if (!bloqueado) onClick(e); }}
      className={`${BOTAO_ICONE_PERMANENCIA_BASE} ${aparencia}`}>
      {carregando ? girando : icone}
    </button>
  );
}
