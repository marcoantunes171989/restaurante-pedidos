import { useState } from "react";
import { AlertTriangle, CheckCircle2, Printer, RefreshCw, XCircle } from "lucide-react";
import { rotuloStatusImpressao } from "../../lib/impressaoCozinha";
import { imprimirFilaProducao } from "../pdv/pdvCuponsTermicos";
import { rotuloMesa, rotuloComanda } from "../../lib/numeroPedido";

const POR_PAGINA = 10;
const FALHA_REIMPRESSAO = "Pop-up bloqueado ou impressão cancelada. Permita pop-ups e tente de novo.";

const precisaAtencao = (job) => job.status === "pendente" || job.status === "erro" || Boolean(job.precisaIntervencao);
const aguardandoSaida = (job) => job.status === "pendente" || job.status === "erro";
const comStatus = (status) => (job) => job.status === status;

const FILTROS = [
  { id: "atencao", label: "Atenção", inclui: precisaAtencao },
  { id: "pendente", label: "Pendentes", inclui: comStatus("pendente") },
  { id: "erro", label: "Erros", inclui: comStatus("erro") },
  { id: "impresso", label: "Impressas", inclui: comStatus("impresso") },
  { id: "todos", label: "Todas", inclui: () => true },
];

const SOMBRA = "shadow-[0_1px_2px_rgba(1,46,70,0.05)]";
// Cores de cada botão de ação (classes por extenso, para o Tailwind enxergar).
const TOM_REIMPRIMIR = { borda: "border-[rgba(243,133,37,0.3)]", texto: "text-[#F38525]", hover: "hover:bg-[rgba(243,133,37,0.08)]" };
const TOM_IMPRESSO = { borda: "border-[rgba(47,158,82,0.3)]", texto: "text-[#2F9E52]", hover: "hover:bg-[rgba(47,158,82,0.08)]" };
const TOM_CANCELAR = { borda: "border-[var(--pp-border)]", texto: "text-[var(--pp-text-body)]", hover: "hover:bg-[rgba(1,46,70,0.04)]" };
const BOTAO_PAGINA = "flex h-8 min-w-[32px] items-center justify-center rounded-lg border border-[var(--pp-border)] bg-white px-2 text-sm font-semibold text-[var(--pp-text-body)] transition hover:bg-[rgba(1,46,70,0.04)] disabled:cursor-not-allowed disabled:opacity-40";

// Ações sobre uma fila: cada uma trava os botões daquela linha até gravar.
function useAcoesDaFila(lojaInfo, onAtualizarStatus) {
  const [processandoId, setProcessandoId] = useState(null);
  const proximaTentativa = (job) => (job.tentativas || 0) + 1;

  async function travando(job, acao) {
    setProcessandoId(job.id);
    try {
      await acao();
    } finally {
      setProcessandoId(null);
    }
  }

  const reimprimir = (job) => travando(job, async () => {
    const saiu = await imprimirFilaProducao(job, { lojaInfo });
    await onAtualizarStatus(job.id, saiu
      ? {
        status: job.status === "impresso" ? "reimpresso" : "impresso",
        tentativas: proximaTentativa(job),
        precisaIntervencao: false,
      }
      : { status: "erro", erroMsg: FALHA_REIMPRESSAO, tentativas: proximaTentativa(job), precisaIntervencao: true });
  });

  const marcarImpresso = (job) => travando(job, () => onAtualizarStatus(job.id, {
    status: "impresso",
    precisaIntervencao: false,
    tentativas: proximaTentativa(job),
  }));

  const cancelar = (job) => travando(job, () => onAtualizarStatus(job.id, { status: "cancelado", precisaIntervencao: false }));

  return { processandoId, reimprimir, marcarImpresso, cancelar };
}

const CHIP_FILTRO_ATIVO = "border-[#F38525] bg-[rgba(243,133,37,0.12)] text-[#F38525]";
const CHIP_FILTRO_INATIVO = "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]";

function FiltrosDeStatus({ selecionado, onEscolher }) {
  return (
    <div className="flex flex-wrap gap-2">
      {FILTROS.map(({ id, label }) => {
        const tom = selecionado === id ? CHIP_FILTRO_ATIVO : CHIP_FILTRO_INATIVO;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onEscolher(id)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${tom}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function Cabecalho({ onRecarregar }) {
  return (
    <div className={`relative overflow-hidden rounded-[2rem] border border-[var(--pp-border)] bg-white p-6 ${SOMBRA}`}>
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#F38525]">
            <Printer size={22} aria-hidden="true" />
          </span>
          <div>
            <h3 className="page-title text-lg font-semibold tracking-tight text-[var(--pp-text)] sm:text-xl">Impressões Setores</h3>
            <p className="mt-1 max-w-2xl text-[13px] leading-6 text-[var(--pp-text-muted)]">
              Acompanhe se as comandas saíram automaticamente por setor. Itens em atenção precisam de manutenção ou reimpressão manual.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRecarregar?.()}
          className={`inline-flex items-center gap-1.5 rounded-xl border border-[var(--pp-border)] bg-white px-4 py-2.5 text-[13px] font-semibold text-[var(--pp-text-body)] ${SOMBRA} transition hover:bg-[rgba(1,46,70,0.04)]`}
        >
          <RefreshCw size={14} aria-hidden="true" /> Atualizar
        </button>
      </div>
    </div>
  );
}

// Aviso do que impede a impressão de sair sozinha.
function Manutencao({ emAtencao, impressoras, categorias }) {
  const semImpressoraAtiva = !impressoras.some((i) => i.ativo !== false);
  const semImpressora = categorias.filter((c) => c.active !== false && !c.impressoraId);
  if (!(emAtencao > 0 || semImpressoraAtiva || semImpressora.length > 0)) return null;
  const excedente = semImpressora.length - 4;

  return (
    <div className="rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-4 py-3 text-sm text-[var(--pp-text-body)]">
      <p className="flex items-center gap-2 font-semibold text-[#F38525]">
        <AlertTriangle size={16} aria-hidden="true" />
        Manutenção necessária
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-[var(--pp-text-body)]">
        {emAtencao > 0 && (
          <li>{emAtencao} impressão(ões) pendente(s) ou com erro — reimprima ou marque como impresso.</li>
        )}
        {semImpressoraAtiva && (
          <li>Nenhuma impressora ativa — cadastre em Operação → Setor Impressoras e faça o teste de impressão.</li>
        )}
        {semImpressora.slice(0, 4).map((c) => (
          <li key={c.id}>
            Categoria <b className="font-semibold">{c.nome}</b> sem impressora — vincule em Gestão → Categorias.
          </li>
        ))}
        {excedente > 0 && <li>+{excedente} outras categorias sem impressora.</li>}
      </ul>
    </div>
  );
}

function Resumo({ impressoes, emAtencao }) {
  const quantas = (status) => impressoes.filter(comStatus(status)).length;
  const cartoes = [
    ["Precisam atenção", emAtencao, "#F38525"],
    ["Pendentes", quantas("pendente"), "#012E46"],
    ["Com erro", quantas("erro"), "#C81E4A"],
    ["Impressas", quantas("impresso") + quantas("reimpresso"), "#2F9E52"],
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cartoes.map(([rotulo, valor, cor]) => (
        <div key={rotulo} className={`rounded-2xl border border-[var(--pp-border)] bg-white p-3.5 ${SOMBRA}`}>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{rotulo}</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums" style={{ color: cor }}>{valor}</p>
        </div>
      ))}
    </div>
  );
}

function BotaoFila({ tom, ocupado, onClick, children }) {
  return (
    <button
      type="button"
      disabled={ocupado}
      onClick={onClick}
      className={`rounded-xl border ${tom.borda} bg-white px-3 py-1.5 text-xs font-semibold ${tom.texto} ${SOMBRA} transition ${tom.hover} disabled:opacity-50`}
    >
      {children}
    </button>
  );
}

function Fila({ job, ocupado, onReimprimir, onMarcarImpresso, onCancelar }) {
  const status = rotuloStatusImpressao(job.status);
  const local = [rotuloMesa(job.mesa) || "—", rotuloComanda(job.comanda)].filter(Boolean).join(" · ");
  const itens = (job.itens || []).map((it) => `${it.quantity}x ${it.name}`).join(" · ");

  return (
    <li className="rounded-2xl border border-[var(--pp-border)] bg-white p-4 shadow-[0_1px_2px_rgba(1,46,70,0.04)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${status.chip}`}>{status.label}</span>
            {job.precisaIntervencao && (
              <span className="rounded-full bg-[rgba(200,30,74,0.12)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#C81E4A]">
                Intervenção
              </span>
            )}
            <p className="truncate text-sm font-semibold text-[var(--pp-text)]">
              {job.setorNome} · #{job.pedidoId}
            </p>
          </div>
          <p className="mt-1 text-xs text-[var(--pp-text-muted)]">
            {local} · {job.atendimento || "—"}
            {job.impressoraNome ? ` · Imp.: ${job.impressoraNome}` : " · Sem impressora"}
            {job.origem ? ` · Origem: ${job.origem}` : ""}
          </p>
          <p className="mt-1 truncate text-xs text-[var(--pp-text-muted)]">{itens || "Sem itens"}</p>
          {job.erroMsg && (
            <p className="mt-1 flex items-start gap-1 text-xs font-semibold text-[#C81E4A]">
              <XCircle size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              {job.erroMsg}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <BotaoFila tom={TOM_REIMPRIMIR} ocupado={ocupado} onClick={() => onReimprimir(job)}>
            {ocupado ? "…" : "Reimprimir"}
          </BotaoFila>
          {aguardandoSaida(job) && (
            <BotaoFila tom={TOM_IMPRESSO} ocupado={ocupado} onClick={() => onMarcarImpresso(job)}>Marcar impresso</BotaoFila>
          )}
          {job.status !== "cancelado" && job.status !== "impresso" && (
            <BotaoFila tom={TOM_CANCELAR} ocupado={ocupado} onClick={() => onCancelar(job)}>Cancelar</BotaoFila>
          )}
        </div>
      </div>
    </li>
  );
}

function Paginacao({ atual, total, registros, onIr }) {
  const numeros = Array.from({ length: total }, (_, i) => i + 1);
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pp-border)] pt-3">
      <p className="text-[11px] text-[var(--pp-text-muted)]">Página {atual} de {total} · {registros} registro(s)</p>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button onClick={() => onIr((p) => Math.max(1, p - 1))} disabled={atual <= 1} aria-label="Página anterior" className={BOTAO_PAGINA}>‹</button>
        {numeros.map((n) => (
          <button key={n} onClick={() => onIr(n)} className={`flex h-8 min-w-[32px] items-center justify-center rounded-lg px-2 text-xs font-semibold transition ${n === atual ? "bg-[#F38525] text-[#012E46]" : "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]"}`}>{n}</button>
        ))}
        <button onClick={() => onIr((p) => Math.min(total, p + 1))} disabled={atual >= total} aria-label="Próxima página" className={BOTAO_PAGINA}>›</button>
      </div>
    </div>
  );
}

/**
 * Painel administrativo — monitora a fila de impressão por setor.
 * Mostra pendentes/erros que precisam de intervenção e permite reimprimir.
 */
export default function ImpressoesCozinhaAdmin({
  impressoes = [],
  impressoras = [],
  categorias = [],
  lojaInfo = null,
  onAtualizarStatus = async () => {},
  onRecarregar = async () => {},
}) {
  const [filtro, setFiltro] = useState("atencao");
  const [pagina, setPagina] = useState(1);
  const { processandoId, reimprimir, marcarImpresso, cancelar } = useAcoesDaFila(lojaInfo, onAtualizarStatus);

  const emAtencao = impressoes.filter(precisaAtencao).length;
  const lista = impressoes.filter(FILTROS.find((f) => f.id === filtro).inclui);
  const totalPaginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  // A lista encolhe conforme as filas são resolvidas: nunca fica numa página que sumiu.
  const paginaAtual = Math.min(pagina, totalPaginas);
  const inicio = (paginaAtual - 1) * POR_PAGINA;

  const trocarFiltro = (id) => {
    setFiltro(id);
    setPagina(1);
  };

  return (
    <main className="space-y-5">
      <Cabecalho onRecarregar={onRecarregar} />
      <Manutencao emAtencao={emAtencao} impressoras={impressoras} categorias={categorias} />
      <Resumo impressoes={impressoes} emAtencao={emAtencao} />

      <FiltrosDeStatus selecionado={filtro} onEscolher={trocarFiltro} />

      <div className={`rounded-[2rem] border border-[var(--pp-border)] bg-white p-5 ${SOMBRA}`}>
        {lista.length === 0 ? (
          <div className="py-10 text-center">
            <CheckCircle2 className="mx-auto text-[#2F9E52]" size={28} aria-hidden="true" />
            <p className="mt-2 font-semibold text-[var(--pp-text)]">Nada pendente neste filtro</p>
            <p className="mt-1 text-sm text-[var(--pp-text-muted)]">As impressões automáticas por setor estão em dia.</p>
          </div>
        ) : (
          <>
            <ul className="space-y-3">
              {lista.slice(inicio, inicio + POR_PAGINA).map((job) => (
                <Fila
                  key={job.id}
                  job={job}
                  ocupado={processandoId === job.id}
                  onReimprimir={reimprimir}
                  onMarcarImpresso={marcarImpresso}
                  onCancelar={cancelar}
                />
              ))}
            </ul>
            {totalPaginas > 1 && (
              <Paginacao atual={paginaAtual} total={totalPaginas} registros={lista.length} onIr={setPagina} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
