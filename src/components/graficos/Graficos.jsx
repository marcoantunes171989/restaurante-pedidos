/**
 * Peças de interface do Dashboard e dos Relatórios: cartões, indicadores,
 * gráficos em SVG/HTML e estados de vazio, carregando e erro.
 *
 * Os gráficos medem a própria largura e desenham em pixels reais, para o
 * texto não encolher no celular. Todos aceitam toque e teclado.
 */
import { Children, useState, useId, useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, Minus, RefreshCw } from "lucide-react";
import { EmptyState } from "../Estados.jsx";
import Paginacao from "../Paginacao.jsx";
import { CORES } from "./cores.js";
import { caminhoSuave, compacto, indicesDeRotulo, ticks } from "./escala.js";

const moeda = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function cx(...partes) {
  return partes.filter(Boolean).join(" ");
}

/** Mede a largura do elemento e acompanha mudanças de tela ou de layout. */
function useLargura() {
  const [no, setNo] = useState(null);
  const [largura, setLargura] = useState(0);
  useEffect(() => {
    if (!no) return undefined;
    const medir = () => setLargura(Math.floor(no.clientWidth));
    medir();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observador = new ResizeObserver(medir);
    observador.observe(no);
    return () => observador.disconnect();
  }, [no]);
  return [setNo, largura];
}

// ── Estrutura ─────────────────────────────────────────────────
export function Cartao({ titulo, descricao = null, acao = null, children, className = "" }) {
  const id = useId();
  return (
    <section aria-labelledby={titulo ? id : undefined}
      className={cx("flex min-w-0 flex-col rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5", className)}>
      {titulo && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
          <div className="min-w-0 flex-[1_1_12rem]">
            <h3 id={id} className="page-title text-base font-semibold leading-snug text-[#012E46]">{titulo}</h3>
            {descricao && <p className="mt-0.5 text-[13px] leading-snug text-[var(--pp-text-muted)]">{descricao}</p>}
          </div>
          {acao}
        </header>
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </section>
  );
}

export function BotaoAcao({ icone: Icone = null, children, ativo = false, onClick, disabled = false, perigo = false, ...resto }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} {...resto}
      className={cx(
        "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[13px] font-semibold transition sm:min-h-[40px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F38525] disabled:cursor-not-allowed disabled:opacity-40",
        ativo
          ? perigo ? "border-[var(--pp-danger)] bg-[#FDF2F5] text-[var(--pp-danger)]" : "border-[#012E46] bg-[#E8EDF0] text-[#012E46]"
          : "border-[var(--pp-border)] bg-white text-[#344054] hover:bg-[#F8FAFC]",
      )}>
      {Icone && <Icone className="h-4 w-4 shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function BarraDeAcoes({ children }) {
  return <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">{children}</div>;
}

// ── Indicadores ───────────────────────────────────────────────
export function Variacao({ valor, comparadoA = "", inverter = false, dica = "" }) {
  if (valor == null || !Number.isFinite(valor)) return null;
  const arredondado = Math.round(valor);
  const bom = inverter ? arredondado < 0 : arredondado > 0;
  const Icone = arredondado === 0 ? Minus : arredondado > 0 ? ArrowUpRight : ArrowDownRight;
  const cor = arredondado === 0 ? "#667085" : bom ? "#15803D" : CORES.perigo;
  return (
    <p className="flex flex-wrap items-center gap-x-1 text-[13px] font-semibold leading-snug" style={{ color: cor }} title={dica || undefined}>
      <span className="inline-flex items-center gap-0.5">
        <Icone className="h-3.5 w-3.5" aria-hidden="true" />
        {arredondado > 0 ? "+" : ""}{arredondado}%
      </span>
      {comparadoA && <span className="font-medium text-[var(--pp-text-muted)]">vs. {comparadoA}</span>}
    </p>
  );
}

export function Minigrafico({ valores = [], cor = CORES.petroleo }) {
  if (valores.length < 2 || !valores.some((v) => v > 0)) return null;
  const max = Math.max(...valores, 1);
  const pontos = valores.map((v, i) => [(i / (valores.length - 1)) * 100, 22 - (v / max) * 20]);
  const linha = caminhoSuave(pontos);
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="h-6 w-full" aria-hidden="true">
      <path d={`${linha} L100,24 L0,24 Z`} fill={cor} fillOpacity="0.08" />
      <path d={linha} fill="none" stroke={cor} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

/** Um número do período. Fica dentro de GradeIndicadores, que desenha a borda única da faixa. */
export function Indicador({ rotulo, valor, detalhe = null, variacao = null, comparadoA = "", inverter = false, serie = null, alerta = false }) {
  return (
    <article className="pp-cartao-valor flex min-w-0 flex-col gap-0.5">
      <p className="pp-cabe text-[13px] leading-snug text-[var(--pp-text-muted)]">
        {alerta && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[var(--pp-laranja)] align-[1px]" aria-hidden="true" />}{rotulo}
      </p>
      <p className="pp-valor-cartao font-semibold leading-tight tracking-tight text-[#012E46] [overflow-wrap:anywhere]">{valor}</p>
      <Variacao valor={variacao} inverter={inverter} dica={comparadoA && `Comparado com ${comparadoA}`} />
      {detalhe && <p className="text-[13px] leading-snug text-[var(--pp-text-muted)]">{detalhe}</p>}
      {serie && <div className="mt-auto pt-1"><Minigrafico valores={serie} /></div>}
    </article>
  );
}

/** Os números da tela em uma faixa só. Com variação, diz uma vez com o que ela é comparada. */
export function GradeIndicadores({ children, colunas = 4 }) {
  const classes = {
    3: "sm:grid-cols-3",
    4: "md:grid-cols-4",
    5: "sm:grid-cols-3 xl:grid-cols-5",
    6: "sm:grid-cols-3 2xl:grid-cols-6",
  };
  const comparado = Children.toArray(children).find((c) => c?.props?.comparadoA && Number.isFinite(c.props.variacao))?.props.comparadoA;
  return (
    <div className="rounded-xl border border-[var(--pp-border)] bg-white p-4 sm:p-5">
      <div className={cx("grid grid-cols-2 gap-x-4 gap-y-5 sm:gap-x-8", classes[colunas])}>{children}</div>
      {comparado && <p className="mt-4 text-[13px] text-[var(--pp-text-muted)]">Variação em relação a: {comparado}.</p>}
    </div>
  );
}

// ── Estados ───────────────────────────────────────────────────
export function Vazio({ titulo = "Sem dados no período.", dica = "Altere o período ou aguarde novas movimentações.", compactoAltura = false }) {
  return (
    <EmptyState titulo={titulo} dica={dica} compacto={compactoAltura}
      icone={compactoAltura ? null : <BarChart3 />} className={compactoAltura ? "" : "min-h-[160px]"} />
  );
}

export function Carregando({ rotulo = "Carregando dados de vendas…" }) {
  const bloco = "animate-pulse rounded-xl bg-[#F1F4F6]";
  return (
    <div role="status" aria-live="polite" className="space-y-3">
      <span className="sr-only">{rotulo}</span>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={cx(bloco, "h-24")} />)}
      </div>
      <div className={cx(bloco, "h-64")} />
      <div className="grid gap-3 lg:grid-cols-2">
        <div className={cx(bloco, "h-48")} />
        <div className={cx(bloco, "h-48")} />
      </div>
    </div>
  );
}

export function AvisoErro({ mensagem, onTentar = null }) {
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-[#DC2626]/40 bg-[#FDF2F5] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--pp-danger)]" aria-hidden="true" />
        <p className="text-sm font-semibold text-[#7A1230]">{mensagem}</p>
      </div>
      {onTentar && <BotaoAcao icone={RefreshCw} onClick={onTentar}>Tentar novamente</BotaoAcao>}
    </div>
  );
}

/** Hora da última carga e botão que busca os dados de novo. */
export function SituacaoDados({ dados }) {
  const { carregando, atualizadoEm, atualizar } = dados;
  return (
    <div className="flex items-center gap-2">
      {atualizadoEm && (
        <p className="hidden text-xs text-[var(--pp-text-muted)] sm:block" aria-live="polite">
          Atualizado às {atualizadoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
        </p>
      )}
      {atualizar && (
        <button type="button" onClick={atualizar} disabled={carregando} aria-label="Atualizar dados" title="Atualizar dados"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pp-border)] bg-white text-[#012E46] transition hover:bg-[#F8FAFC] disabled:opacity-50">
          <RefreshCw className={cx("h-4 w-4", carregando && "animate-spin")} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// ── Gráfico de tendência (área + período anterior) ────────────
// ── Colunas (horas, dias da semana, faixas) ───────────────────
export function GraficoColunas({ dados = [], formatar = moeda, formatarEixo = compacto, detalhe = null, destacarMaior = true, rotuloMaior = "Maior", altura = 190 }) {
  const [ref, largura] = useLargura();
  const [ativo, setAtivo] = useState(null);
  const semMovimento = useReducedMotion();

  if (!dados.length || !dados.some((d) => d.valor > 0)) return <Vazio />;

  const margem = { e: 54, d: 4, t: 10, b: 22 };
  const w = Math.max(0, largura - margem.e - margem.d);
  const h = altura - margem.t - margem.b;
  const maior = Math.max(...dados.map((d) => d.valor));
  const marcas = ticks(maior, 3);
  const topo = marcas.at(-1);
  const faixa = w / dados.length;
  const barra = Math.max(3, Math.min(44, faixa - Math.max(2, faixa * 0.3)));
  const iMaior = dados.findIndex((d) => d.valor === maior);
  const iSel = ativo != null && ativo < dados.length ? ativo : iMaior;
  const sel = dados[iSel];
  const rotulos = new Set(indicesDeRotulo(dados.length, w, Math.max(36, ...dados.map((d) => d.rotulo.length * 7.5))));

  return (
    <div>
      <div ref={ref} className="w-full" style={{ height: altura }}>
        {largura > 0 && (
          <svg width={largura} height={altura} className="block" role="group" aria-label="Gráfico de colunas">
            {marcas.map((m) => (
              <g key={m}>
                <line x1={margem.e} x2={margem.e + w} y1={margem.t + h - (m / topo) * h} y2={margem.t + h - (m / topo) * h} stroke={CORES.grade} />
                <text x={margem.e - 6} y={margem.t + h - (m / topo) * h + 3} textAnchor="end" fontSize="12" fill={CORES.eixo}>{formatarEixo(m)}</text>
              </g>
            ))}
            {dados.map((d, i) => {
              const alt = d.valor > 0 ? Math.max(3, (d.valor / topo) * h) : 0;
              const bx = margem.e + i * faixa + (faixa - barra) / 2;
              const by = margem.t + h - alt;
              const r = Math.min(4, barra / 2, alt);
              const forma = `M${bx},${margem.t + h} V${by + r} Q${bx},${by} ${bx + r},${by} H${bx + barra - r} Q${bx + barra},${by} ${bx + barra},${by + r} V${margem.t + h} Z`;
              const cor = destacarMaior && i === iMaior ? CORES.laranja : CORES.petroleo;
              return (
                <g key={`${d.rotulo}-${i}`} role="img" tabIndex={0} className="pp-chart-focus-svg cursor-pointer"
                  aria-label={`${d.rotulo}: ${formatar(d.valor)}`}
                  onPointerEnter={() => setAtivo(i)} onPointerDown={() => setAtivo(i)} onFocus={() => setAtivo(i)}
                  onPointerLeave={(e) => { if (e.pointerType === "mouse") setAtivo(null); }}>
                  <rect x={margem.e + i * faixa} y={margem.t} width={faixa} height={h} fill="transparent" />
                  {alt > 0 && (
                    <motion.path d={forma} fill={cor} opacity={ativo != null && ativo !== i ? 0.45 : 1}
                      initial={semMovimento ? false : { scaleY: 0 }} animate={{ scaleY: 1 }}
                      style={{ transformBox: "fill-box", originY: 1 }} transition={{ duration: 0.45, delay: Math.min(i * 0.015, 0.3) }} />
                  )}
                  {rotulos.has(i) && <text x={bx + barra / 2} y={altura - 6} textAnchor="middle" fontSize="12" fill={CORES.eixo}>{d.rotulo}</text>}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      {sel && (
        <p className="mt-2 rounded-xl bg-[#F8FAFC] px-3 py-2 text-xs text-[var(--pp-text-muted)]" aria-live="polite">
          <span className="font-semibold text-[#012E46]">{ativo == null ? `${rotuloMaior}: ` : ""}{sel.rotulo}</span>
          {" · "}<span className="font-semibold text-[#012E46]">{formatar(sel.valor)}</span>
          {detalhe ? ` · ${detalhe(sel)}` : ""}
        </p>
      )}
    </div>
  );
}

// ── Ranking em barras horizontais ─────────────────────────────
/**
 * itens: [{ chave, rotulo, valor, texto?, detalhe?, variacao?, cor? }]
 * `texto` substitui o valor formatado.
 */
export function Ranking({ itens = [], formatar = moeda, numerar = true, destacarPrimeiro = true, maximo = null, aoClicar = null, vazio = "Sem dados no período.", comparadoA = "" }) {
  const semMovimento = useReducedMotion();
  if (!itens.length) return <Vazio titulo={vazio} dica="" compactoAltura />;
  const topo = maximo || Math.max(...itens.map((i) => i.valor), 1);
  return (
    <ol className="space-y-3">
      {itens.map((item, i) => {
        const conteudo = (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-baseline gap-2">
                {numerar && <span className="w-4 shrink-0 text-right text-xs font-semibold text-[#98A2B3]">{i + 1}</span>}
                <span className="min-w-0 text-[13px] font-semibold leading-snug text-[var(--pp-text)] [overflow-wrap:anywhere]">{item.rotulo}</span>
              </span>
              <span className="shrink-0 text-[13px] font-semibold tabular-nums text-[#012E46]">{item.texto ?? formatar(item.valor)}</span>
            </span>
            <span className={cx("mt-1.5 block h-2 overflow-hidden rounded-full bg-[#F1F4F6]", numerar && "ml-6")}>
              <motion.span className="block h-full rounded-full"
                style={{ background: item.cor || (destacarPrimeiro && i === 0 ? CORES.laranja : CORES.petroleo) }}
                initial={semMovimento ? false : { width: 0 }}
                animate={{ width: `${Math.max(item.valor > 0 ? 2 : 0, Math.min(100, (item.valor / topo) * 100))}%` }}
                transition={{ duration: 0.5, delay: Math.min(i * 0.03, 0.3) }} />
            </span>
            {(item.detalhe || item.variacao != null) && (
              <span className={cx("mt-1 flex flex-wrap items-center gap-x-3 text-xs text-[var(--pp-text-muted)]", numerar && "ml-6")}>
                {item.detalhe && <span>{item.detalhe}</span>}
                {item.variacao != null && <Variacao valor={item.variacao} comparadoA={comparadoA} />}
              </span>
            )}
          </>
        );
        return (
          <li key={item.chave ?? item.rotulo}>
            {aoClicar
              ? <button type="button" onClick={() => aoClicar(item)} className="block w-full rounded-lg text-left transition hover:bg-[#F8FAFC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#F38525]">{conteudo}</button>
              : conteudo}
          </li>
        );
      })}
    </ol>
  );
}

// ── Composição (parte do todo) ────────────────────────────────
// ── Mapa de calor (dia da semana × hora) ──────────────────────
// ── Listas e tabelas ──────────────────────────────────────────
/** Paginação das listas: a mesma do sistema, calculando o total de páginas. */
export function Paginador({ total, porPagina, ...resto }) {
  return <Paginacao {...resto} total={total} porPagina={porPagina} totalPaginas={Math.max(1, Math.ceil(total / porPagina))} />;
}

/** Par rótulo/valor usado nos cartões de linha em telas estreitas. */
export function Dado({ rotulo, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-[var(--pp-text-muted)]">{rotulo}</dt>
      <dd className="text-[13px] font-semibold text-[var(--pp-text)] [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
