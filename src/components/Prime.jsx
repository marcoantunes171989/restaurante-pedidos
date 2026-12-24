// Componentes globais do Pedido Prime: filtros, cabeçalho de página, botão
// de ação, cartões de indicador, estados vazios, selos, campos de formulário
// e modal padrão. Reutilizados por todas as telas administrativas.
import { memo, useEffect, useState } from "react";
import { soDigitos, formatarCentavosParaReais, centavosParaNumero, numeroParaCentavos } from "../lib/mascaras";

// Junta classes ignorando valores vazios.
const juntarClasses = (...partes) => partes.filter(Boolean).join(" ");

// ═══════════════════════════════════════════════════════════
//  Filtros
// ═══════════════════════════════════════════════════════════

// ── Chip de filtro (FilterChip) ───────────────────────────────
// Componente OFICIAL de filtro/chip/botão segmentado/aba de filtro. Toda
// tela administrativa com filtros (período, status, turno, canal,
// categoria...) usa ESTE componente: nenhum filtro tem CSS próprio (tokens
// filter-chip-* em src/index.css). size: sm | md | lg.
const TAMANHOS_CHIP = {
  sm: "min-h-11 px-3 py-2 text-[13px] sm:min-h-[36px]",
  md: "min-h-11 px-4 py-2 text-sm sm:min-h-[38px]",
  lg: "min-h-11 px-5 py-2.5 text-[15px] sm:min-h-[40px]",
};

// Cores semânticas opcionais (marcador, nunca o único indicador: o rótulo
// já diferencia a opção). Usadas em grupos como "Status" via a prop `tone`.
const CORES_MARCADOR_CHIP = {
  success: "#16A34A",
  warning: "#F38525",
  error: "#DC2626",
  info: "#7C3AED",
};

const CLASSE_CHIP_BASE =
  "filter-chip inline-flex shrink-0 items-center justify-center gap-2 whitespace-normal rounded-full border text-center transition-all duration-200 ease-out";
const CLASSE_CHIP_DESABILITADO =
  "cursor-not-allowed border-[var(--filter-chip-border)] bg-[var(--filter-chip-disabled-bg)] font-medium text-[var(--filter-chip-disabled-text)]";
// pp-chip--on-petroleo é a âncora CSS do texto branco: não depende só da
// variável, que pode dessincronizar com remapeamentos de tema/admin.
const CLASSE_CHIP_SELECIONADO =
  "pp-chip--on-petroleo border-[var(--filter-chip-selected)] bg-[var(--filter-chip-selected)] font-semibold text-white shadow-[var(--filter-chip-selected-shadow,none)] hover:border-[var(--filter-chip-selected-hover)] hover:bg-[var(--filter-chip-selected-hover)]";
const CLASSE_CHIP_NORMAL =
  "border-[var(--filter-chip-border)] bg-[var(--filter-chip-bg)] font-medium text-[var(--filter-chip-text)] hover:border-[var(--filter-chip-selected)] hover:bg-[var(--filter-chip-hover-bg)] hover:text-[var(--filter-chip-selected)]";
const CLASSE_CHIP_FOCO =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--filter-chip-selected)]";

function classeDoChip({ size, fullWidth, disabled, selected, className }) {
  let aparencia = CLASSE_CHIP_NORMAL;
  if (disabled) aparencia = CLASSE_CHIP_DESABILITADO;
  else if (selected) aparencia = CLASSE_CHIP_SELECIONADO;
  return juntarClasses(
    CLASSE_CHIP_BASE,
    TAMANHOS_CHIP[size] || TAMANHOS_CHIP.md,
    fullWidth ? "w-full" : "",
    aparencia,
    !disabled ? CLASSE_CHIP_FOCO : "",
    className
  );
}

function ContadorDoChip({ selected, children }) {
  const corDoContador = selected ? "bg-white/20 text-white" : "bg-[#F1F5F9] text-[#475569]";
  return (
    <span className={`ml-0.5 inline-flex min-w-[18px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${corDoContador}`}>
      {children}
    </span>
  );
}

export const FilterChip = memo(function FilterChip({
  selected = false,
  disabled = false,
  icon = null,
  label,
  badge = null,
  loading = false,
  onClick,
  size = "md",
  color = "primary",
  tone = null,
  fullWidth = false,
  className = "",
  tooltip,
  ...rest
}) {
  const semInteracao = disabled || loading;
  const destacado = selected && !disabled;
  const classe = classeDoChip({ size, fullWidth, disabled, selected, className });

  const iconeOuCarregando = loading ? (
    <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent" aria-label="Carregando" />
  ) : (
    icon && <span className="shrink-0 [&>svg]:h-3.5 [&>svg]:w-3.5" aria-hidden="true">{icon}</span>
  );

  return (
    <button
      {...rest}
      type="button"
      onClick={semInteracao ? undefined : onClick}
      disabled={disabled}
      aria-pressed={selected}
      aria-selected={selected}
      title={tooltip}
      data-color={color}
      data-pp-fill={destacado ? "petroleo" : undefined}
      className={classe}
    >
      {iconeOuCarregando}
      {tone && CORES_MARCADOR_CHIP[tone] && (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: CORES_MARCADOR_CHIP[tone] }} aria-hidden="true" />
      )}
      <span className={destacado ? "text-white" : undefined}>{label}</span>
      {badge != null && <ContadorDoChip selected={selected}>{badge}</ContadorDoChip>}
    </button>
  );
});

// ── Grupo de filtro (FilterGroup) ────────────────────────────
// Painel de filtro titulado: card branco + rótulo + linha de FilterChip.
// Padrão OFICIAL para grupos como "Turno", "Canal" e "Status"; nenhuma tela
// estiliza isso por conta própria. A paleta azul (selecionado #012E46) vem
// da classe `pp-filter-panel` (src/index.css) e não afeta outros usos de
// FilterChip.
const ICONE_MARCADO = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

// Tile de ícone + título + subtítulo, igual em Turno/Canal/Status.
function CabecalhoDoGrupo({ titulo, descricao, icone }) {
  return (
    <div className="flex items-center gap-2.5">
      {icone && (
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[rgba(1, 46, 70,0.08)] text-[#012E46] [&>svg]:h-[18px] [&>svg]:w-[18px]"
          aria-hidden="true"
        >{icone}</span>
      )}
      <div className="min-w-0">
        <p className="text-[12px] font-semibold uppercase tracking-wide leading-tight text-[var(--pp-text)]">{titulo}</p>
        {descricao && <p className="mt-0.5 text-[11px] leading-tight text-[var(--pp-text-muted)]">{descricao}</p>}
      </div>
    </div>
  );
}

// A opção escolhida troca o ícone próprio pelo "check".
function OpcoesDoGrupo({ titulo, opcoes, valor, disabled, contadorDa, onChange }) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="group"
      aria-label={titulo}
    >
      {opcoes.map((opcao) => {
        const escolhida = valor === opcao.id;
        return (
          <FilterChip
            key={opcao.id}
            size="sm"
            selected={escolhida}
            disabled={disabled || opcao.disabled}
            label={opcao.label}
            tone={opcao.tone || null}
            icon={escolhida ? ICONE_MARCADO : (opcao.icon || null)}
            badge={contadorDa(opcao)}
            onClick={() => onChange(opcao.id)}
          />
        );
      })}
    </div>
  );
}

export const FilterGroup = memo(function FilterGroup(props) {
  const {
    titulo,
    icone = null,
    descricao = null,
    opcoes,
    valor,
    onChange,
    contagens = null,
    disabled = false,
    className = "",
  } = props;
  const contadorDa = (opcao) => (contagens ? (contagens[opcao.id] ?? null) : (opcao.badge ?? null));
  return (
    <div
      className={`pp-filter-panel rounded-[14px] border border-[#E2E8F0] bg-white p-4 shadow-[0_2px_8px_rgba(15,23,42,0.05)] ${className}`}
    >
      <CabecalhoDoGrupo icone={icone} titulo={titulo} descricao={descricao} />
      <div className="my-3 h-px bg-[#EEF1F4]" />
      <OpcoesDoGrupo titulo={titulo} opcoes={opcoes} valor={valor} disabled={disabled} contadorDa={contadorDa} onChange={onChange} />
    </div>
  );
});
FilterGroup.PADRAO = "todos"; // convenção do sistema inteiro para a opção "Todos"

// ── Painel de grupos (FiltersPanel) ──────────────────────────
// Grade responsiva de vários FilterGroup (Turno + Canal + Status): 1 coluna
// no celular, 2 no tablet e 3 no desktop. Para um grupo só, use FilterGroup.
export function FiltersPanel({ children, className = "" }) {
  const classesDaGrade = `grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 ${className}`;
  return <div className={classesDaGrade}>{children}</div>;
}

// ── Resumo de filtros ativos (ActiveFiltersSummary) ──────────
// Conta os filtros ativos e oferece "Limpar filtros"; some quando tudo está
// no padrão. `grupos`: [{ valor, opcaoPadrao }]; `onClearAll` restaura cada
// grupo (quem chama decide como).
const textoDeFiltrosAtivos = (quantos) => `${quantos} ${quantos === 1 ? "filtro ativo" : "filtros ativos"}`;
const foraDoPadrao = (grupo) => grupo.valor !== (grupo.opcaoPadrao ?? FilterGroup.PADRAO);

export function ActiveFiltersSummary({ className = "", grupos, onClearAll }) {
  const ativos = grupos.filter((grupo) => foraDoPadrao(grupo));
  if (ativos.length < 1) return null;
  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${className}`}
    >
      <span
        className="text-xs font-semibold text-[#64748B]"
      >
        {textoDeFiltrosAtivos(ativos.length)}
      </span>
      <button
        type="button"
        onClick={onClearAll}
        className="text-xs font-semibold text-[#012E46] transition hover:text-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]"
      >
        Limpar filtros</button>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  Cabeçalho, botão, indicadores e estados
// ═══════════════════════════════════════════════════════════

const COR_INDICADOR = {
  ok: "text-[#2F9E52]",
  alerta: "text-[#F38525]",
  erro: "text-[#C81E4A]",
  gold: "text-[#F38525]",
};
const COR_INDICADOR_PADRAO = "text-[var(--pp-text-muted)]";

function Indicador({ indicador, primeiro }) {
  const cor = COR_INDICADOR[indicador.tom] || COR_INDICADOR_PADRAO;
  return (
    <span className="flex items-center gap-2">
      {!primeiro && <span className="text-[var(--pp-border)]">|</span>}
      <span className={`text-xs font-semibold ${cor}`}>
        <b className="font-semibold text-[var(--pp-text)]">{indicador.valor}</b> {indicador.rotulo}
      </span>
    </span>
  );
}

// Cabeçalho de página: título, descrição curta, indicadores e ação principal.
export function PageHeader({ icone = null, titulo, descricao, indicadores = [], acao = null }) {
  return (
    <header className="pp-page-header rounded-2xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.05)] sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
        <div className="min-w-0 sm:flex-[1_1_16rem]">
          <h1 className="page-title flex items-center gap-2.5 text-xl font-semibold tracking-tight text-[#012E46]">
            {icone && (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46] [&>svg]:h-[18px] [&>svg]:w-[18px]">{icone}</span>
            )}
            {titulo}
          </h1>
          {descricao && <p className="mt-1 text-[13px] leading-5 text-[#667085]">{descricao}</p>}
        </div>
        {acao && <div className="min-w-0 max-w-full pp-page-header-action">{acao}</div>}
      </div>
      {indicadores.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5">
          {indicadores.map((indicador, i) => (
            <Indicador key={i} indicador={indicador} primeiro={i === 0} />
          ))}
        </div>
      )}
    </header>
  );
}

// Botão de ação principal (padrão botao-acao-padrao): laranja liso, SEM
// sombra/glow, 13px semibold; a ênfase vem da cor. "blue" é só o nome
// histórico da variante, mantido pelos call-sites existentes.
const CLASSES_DA_VARIANTE_PRIME = {
  blue: "bg-[#F38525] text-[#012E46] hover:bg-[#F38525]",
  gold: "bg-[#F38525] text-[#012E46] hover:bg-[#F38525]",
  ghost: "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]",
  danger: "border border-[rgba(200,30,74,0.24)] bg-white text-[#C81E4A] hover:bg-[rgba(200,30,74,0.08)]",
};
const CLASSE_BOTAO_PRIME_BASE =
  "font-display inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]";

export function PrimeButton({ children, onClick, variante = "blue", className = "", disabled = false, type = "button", ...rest }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      {...rest}
      className={`${CLASSE_BOTAO_PRIME_BASE} ${CLASSES_DA_VARIANTE_PRIME[variante]} ${className}`}
    >
      {children}
    </button>
  );
}

// Card de indicador (KPI) com variação opcional sobre o período anterior.
const COR_VALOR_KPI = {
  ok: "text-emerald-400",
  alerta: "text-amber-300",
  gold: "text-gold-400",
  azul: "text-blue-300",
};
const COR_VALOR_KPI_PADRAO = "text-white";

function VariacaoDoIndicador({ variacao }) {
  const subiu = variacao >= 0;
  return (
    <p className={`mt-0.5 text-[11px] font-semibold ${subiu ? "text-emerald-400" : "text-red-400"}`}>
      {subiu ? "▲" : "▼"} {Math.abs(variacao).toFixed(0)}% em relação ao período anterior
    </p>
  );
}

export function StatCard({ rotulo, valor, sub = null, variacao = null, tom = "neutro", icone = null }) {
  const corValor = COR_VALOR_KPI[tom] || COR_VALOR_KPI_PADRAO;
  const temVariacao = variacao != null;
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3.5">
      <div
        className="flex items-center justify-between gap-2"
      >
        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">{rotulo}</p>
        {icone && <span className="text-slate-500 [&>svg]:h-4 [&>svg]:w-4">{icone}</span>}
      </div>
      <p className={`page-title mt-1 text-xl font-semibold ${corValor}`}>{valor}</p>
      {temVariacao && <VariacaoDoIndicador variacao={variacao} />}
      {sub && !temVariacao && <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}

// Estado vazio padrão: uma mensagem útil no lugar de "Sem dados".
export function EmptyState({
  icone = null,
  titulo = "Nenhuma informação encontrada para este período.",
  dica = "Altere os filtros ou aguarde novas movimentações.",
  acao = null,
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#D0D5DD] px-4 py-10 text-center">
      {icone && (
        <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#012E46]/[0.07] text-[#012E46] [&>svg]:h-6 [&>svg]:w-6">{icone}</span>
      )}
      <p className="text-sm font-semibold text-[#475467]">{titulo}</p>
      <p className="max-w-sm text-xs leading-5 text-[#667085]">{dica}</p>
      {acao && <div className="mt-2">{acao}</div>}
    </div>
  );
}

// Selo de status padronizado.
const ESTILO_SELO = {
  ok: "border-emerald-400/30 bg-emerald-500/10 text-emerald-300",
  alerta: "border-amber-400/30 bg-amber-500/10 text-amber-300",
  erro: "border-red-400/30 bg-red-500/10 text-red-300",
  gold: "border-gold-400/40 bg-gold-400/10 text-gold-300",
  neutro: "border-white/10 bg-white/[0.06] text-slate-300",
};

export function StatusBadge({ tipo = "neutro", children }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${ESTILO_SELO[tipo]}`}>
      {children}
    </span>
  );
}

// ═══════════════════════════════════════════════════════════
//  Campos de formulário do admin
//  Padrão ÚNICO de campo: toda tela usa estas classes/componentes em vez de
//  recriar um "inp"/"lbl" local (a maior fonte de inconsistência entre telas).
// ═══════════════════════════════════════════════════════════
export const CAMPO_LABEL_CLS = "mb-1 block text-[11px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]";
export const CAMPO_INPUT_CLS = "w-full rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-sm text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)] placeholder:text-[var(--pp-text-muted)]";
// Select/combo: mesma caixa do input com a fonte um degrau menor, para não
// concorrer visualmente com o valor/rótulo ao lado.
export const CAMPO_SELECT_CLS = "w-full rounded-2xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] text-[var(--pp-text)] outline-none transition focus:border-[#012E46] focus:ring-2 focus:ring-[rgba(1,46,70,0.12)]";

const RotuloDoCampo = ({ children }) => (children ? <label className={CAMPO_LABEL_CLS}>{children}</label> : null);

/** Campo de texto rotulado: wrapper fino sobre o padrão oficial (label + input). */
export function CampoTexto({ rotulo, className = "", inputClassName = "", ...rest }) {
  return (
    <div className={className}>
      <RotuloDoCampo>{rotulo}</RotuloDoCampo>
      <input className={`${CAMPO_INPUT_CLS} ${inputClassName}`} {...rest} />
    </div>
  );
}

/** Select rotulado: mesma caixa do CampoTexto, com fonte menor. */
export function CampoSelect({ rotulo, className = "", children, ...rest }) {
  return (
    <div className={className}>
      <RotuloDoCampo>{rotulo}</RotuloDoCampo>
      <select className={CAMPO_SELECT_CLS} {...rest}>{children}</select>
    </div>
  );
}

/**
 * Campo de valor em reais: a digitação parte dos centavos (padrão ÚNICO de
 * valor monetário no admin; nunca aceita vírgula/ponto livres).
 * `value`: número em reais (null/"" = vazio, útil para "sem limite").
 * `onChange(numero|null)`.
 */
export function CampoMoeda({ modo = "centavos", ...props }) {
  return modo === "reais" ? <CampoMoedaReais {...props} /> : <CampoMoedaCentavos {...props} />;
}

/** Texto digitado em reais: só dígitos e uma vírgula (ou ponto), até 2 decimais. "10" = R$ 10,00; "10,5" = R$ 10,50. */
function textoDeReais(bruto) {
  const limpo = String(bruto ?? "").replace(/[^\d.,]/g, "").replace(/\./g, ",");
  const [inteiro, ...resto] = limpo.split(",");
  const inteiroSem0 = inteiro.replace(/^0+(?=\d)/, "");
  return resto.length ? `${inteiroSem0},${resto.join("").slice(0, 2)}` : inteiroSem0;
}
const numeroDeTexto = (t) => (t === "" || t === "," ? null : Number(t.replace(",", ".")));
const textoDeNumero = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? "" : String(Number(v)).replace(".", ","));

/**
 * Variante do caixa: o operador digita o valor em reais como fala ("10" = R$ 10,00, "10,50" = R$ 10,50),
 * sem a máscara de centavos. Mesmo contrato do CampoMoeda (`value` em reais, `onChange(numero|null)`).
 */
function CampoMoedaReais({ rotulo, value, onChange, placeholder = "R$ 0,00", className = "", inputClassName = "", disabled = false, ...rest }) {
  const [texto, setTexto] = useState(() => textoDeNumero(value));
  useEffect(() => { if (value == null || value === "") setTexto(""); }, [value]); // eslint-disable-line react-hooks/set-state-in-effect -- reseta o buffer quando o form externo volta a "vazio"

  function aoDigitar(evento) {
    const novo = textoDeReais(evento.target.value.replace(/^R\$\s*/, ""));
    setTexto(novo);
    onChange(numeroDeTexto(novo));
  }

  return (
    <div className={className}>
      <RotuloDoCampo>{rotulo}</RotuloDoCampo>
      <input
        inputMode="decimal"
        disabled={disabled}
        value={texto ? `R$ ${texto}` : ""}
        onChange={aoDigitar}
        placeholder={placeholder}
        className={`${CAMPO_INPUT_CLS} ${inputClassName}`}
        {...rest}
      />
    </div>
  );
}

function CampoMoedaCentavos({ rotulo, value, onChange, placeholder = "R$ 0,00", className = "", inputClassName = "", disabled = false, ...rest }) {
  const [digitos, setDigitos] = useState(() => numeroParaCentavos(value));

  // Zera o buffer quando o formulário externo volta a "vazio" (ex.: trocar de empresa editada).
  useEffect(() => { if (value == null || value === "") setDigitos(""); }, [value]); // eslint-disable-line react-hooks/set-state-in-effect -- reseta o buffer quando o form externo volta a "vazio"

  function aoDigitar(evento) {
    const apenasDigitos = soDigitos(evento.target.value).replace(/^0+(?=\d)/, "");
    setDigitos(apenasDigitos);
    onChange(apenasDigitos ? centavosParaNumero(apenasDigitos) : null);
  }

  return (
    <div className={className}>
      <RotuloDoCampo>{rotulo}</RotuloDoCampo>
      <input
        inputMode="numeric"
        disabled={disabled}
        value={digitos ? formatarCentavosParaReais(digitos) : ""}
        onChange={aoDigitar}
        placeholder={placeholder}
        className={`${CAMPO_INPUT_CLS} ${inputClassName}`}
        {...rest}
      />
    </div>
  );
}

// Para CPF/CNPJ use `CampoDocumentoFiscal` (src/components/CampoDocumentoFiscal.jsx),
// o componente canônico com validação de dígito verificador e CNPJ alfanumérico
// 2026. Passe className={CAMPO_INPUT_CLS} labelClassName={CAMPO_LABEL_CLS} para
// manter a mesma caixa dos demais campos.

/**
 * Par "Período de / até": intervalo de datas digitado à mão, sem atalhos
 * (formulário/gerador de relatório que SEMPRE pede um período). Quando a tela
 * se beneficia de "Hoje/Ontem/Semana/Mês", use `FiltroPeriodo.jsx`.
 */
function CampoData({ rotulo, valor, aoMudar }) {
  return (
    <div>
      <label className={CAMPO_LABEL_CLS}>{rotulo}</label>
      <input type="date" value={valor} onChange={(e) => aoMudar(e.target.value)} className={CAMPO_INPUT_CLS} />
    </div>
  );
}

export function CampoPeriodo({
  ini,
  fim,
  onIniChange,
  onFimChange,
  className = "grid grid-cols-2 gap-3",
  rotuloIni = "Período de",
  rotuloFim = "até",
}) {
  return (
    <div className={className}>
      <CampoData rotulo={rotuloIni} valor={ini} aoMudar={onIniChange} />
      <CampoData rotulo={rotuloFim} valor={fim} aoMudar={onFimChange} />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════
//  Modal padrão
// ═══════════════════════════════════════════════════════════
/**
 * Janela modal única do admin (no lugar de painéis laterais/inline de
 * preenchimento e pesquisa). Fecha com ESC, clique fora ou o botão ✕;
 * `footer` recebe os botões de ação (Cancelar/Salvar).
 */
function useFecharComEscape(aoFechar) {
  useEffect(() => {
    const ouvir = (evento) => { if (evento.key === "Escape") aoFechar?.(); };
    document.addEventListener("keydown", ouvir);
    return () => document.removeEventListener("keydown", ouvir);
  }, [aoFechar]);
}

function CabecalhoDoModal({ titulo, subtitulo, onFechar }) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--pp-border)] px-6 py-4">
      <div>
        <h2 className="text-lg font-semibold text-[#012E46]">{titulo}</h2>
        {subtitulo && <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">{subtitulo}</p>}
      </div>
      <button
        type="button"
        onClick={onFechar}
        aria-label="Fechar"
        className="shrink-0 rounded-full p-1.5 text-[var(--pp-text-muted)] transition hover:bg-[var(--pp-bg)]"
      >
        ✕
      </button>
    </div>
  );
}

export function PrimeModal({ titulo, subtitulo = null, onFechar, children, footer = null, maxWidth = "max-w-lg" }) {
  useFecharComEscape(onFechar);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-[#012E46]/40 p-4 backdrop-blur-sm" onClick={onFechar}>
      <div
        className={`flex max-h-[90vh] w-full ${maxWidth} flex-col overflow-hidden rounded-[2rem] border border-[var(--pp-border)] bg-white shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <CabecalhoDoModal titulo={titulo} subtitulo={subtitulo} onFechar={onFechar} />
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex shrink-0 justify-end gap-2 border-t border-[var(--pp-border)] px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}
