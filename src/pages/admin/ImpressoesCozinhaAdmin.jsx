import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Printer,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { rotuloMesa, rotuloComanda } from "../../lib/numeroPedido";
import { rotuloStatusImpressao as rotuloDoStatus } from "../../lib/impressaoCozinha";
import { imprimirFilaProducao as enviarFilaParaImpressora } from "../pdv/pdvCuponsTermicos";

const REGISTROS_POR_PAGINA = 10;
const MENSAGEM_REIMPRESSAO_FALHOU = "Pop-up bloqueado ou impressão cancelada. Permita pop-ups e tente de novo.";
const MAX_CATEGORIAS_LISTADAS = 4;

// ---- Regras de status da fila ----------------------------------------------------------------
const estaPendenteOuComErro = (fila) => ["pendente", "erro"].includes(fila.status);
const exigeAtencao = (fila) => estaPendenteOuComErro(fila) || Boolean(fila.precisaIntervencao);
const temStatus = (status) => (fila) => fila.status === status;

// Filtros do topo da lista: cada um diz quais filas entram.
const FILTROS_DA_FILA = [
  { id: "atencao", label: "Atenção", inclui: exigeAtencao },
  { id: "pendente", label: "Pendentes", inclui: temStatus("pendente") },
  { id: "erro", label: "Erros", inclui: temStatus("erro") },
  { id: "impresso", label: "Impressas", inclui: temStatus("impresso") },
  { id: "todos", label: "Todas", inclui: () => true },
];

// ---- Aparência (classes por extenso para o Tailwind enxergar) --------------------------------
const SOMBRA_LEVE = "shadow-[0_1px_2px_rgba(1,46,70,0.05)]";
const BORDA_PADRAO = "border border-[var(--pp-border)]";
const CARTAO_BRANCO = `rounded-2xl ${BORDA_PADRAO} bg-white`;
const TEXTO_APOIO_PEQUENO = "text-xs text-[var(--pp-text-muted)]";
const ROTULO_SELO = "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase";

const ESTILO_BOTAO_REIMPRIMIR = {
  borda: "border-[rgba(243,133,37,0.3)]",
  texto: "text-[#F38525]",
  hover: "hover:bg-[rgba(243,133,37,0.08)]",
};
const ESTILO_BOTAO_MARCAR = {
  borda: "border-[rgba(47,158,82,0.3)]",
  texto: "text-[#2F9E52]",
  hover: "hover:bg-[rgba(47,158,82,0.08)]",
};
const ESTILO_BOTAO_CANCELAR = {
  borda: "border-[var(--pp-border)]",
  texto: "text-[var(--pp-text-body)]",
  hover: "hover:bg-[rgba(1,46,70,0.04)]",
};

const CHIP_SELECIONADO = "border-[#F38525] bg-[rgba(243,133,37,0.12)] text-[#F38525]";
const CHIP_COMUM = "border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]";

const BOTAO_SETA_PAGINA = [
  "flex h-8 min-w-[32px] items-center justify-center rounded-lg border border-[var(--pp-border)]",
  "bg-white px-2 text-sm font-semibold text-[var(--pp-text-body)] transition",
  "hover:bg-[rgba(1,46,70,0.04)] disabled:cursor-not-allowed disabled:opacity-40",
].join(" ");
const BOTAO_NUMERO_PAGINA = "flex h-8 min-w-[32px] items-center justify-center rounded-lg px-2 text-xs font-semibold transition";
const NUMERO_PAGINA_ATUAL = "bg-[#F38525] text-[#012E46]";
const NUMERO_PAGINA_OUTRO = "border border-[var(--pp-border)] bg-white text-[var(--pp-text-body)] hover:bg-[rgba(1,46,70,0.04)]";

const RESOLVIDA = { precisaIntervencao: false };

// ---- Ações sobre uma fila ----------------------------------------------------------------------
// Cada ação trava os botões da linha enquanto grava e destrava no fim, com sucesso ou erro.
function useAcoesDaFila(lojaInfo, atualizarStatus) {
  const [filaOcupada, setFilaOcupada] = useState(null);
  const contarTentativa = (fila) => (fila.tentativas || 0) + 1;

  const comLinhaTravada = async (fila, executar) => {
    setFilaOcupada(fila.id);
    try { await executar(); }
    finally { setFilaOcupada(null); }
  };

  const reimprimir = (fila) => comLinhaTravada(fila, async () => {
    const saiuNoPapel = await enviarFilaParaImpressora(fila, { lojaInfo });
    if (saiuNoPapel) {
      const jaEstavaImpresso = fila.status === "impresso";
      await atualizarStatus(fila.id, {
        status: jaEstavaImpresso ? "reimpresso" : "impresso",
        tentativas: contarTentativa(fila),
        ...RESOLVIDA,
      });
      return;
    }
    await atualizarStatus(fila.id, {
      status: "erro",
      erroMsg: MENSAGEM_REIMPRESSAO_FALHOU,
      tentativas: contarTentativa(fila),
      precisaIntervencao: true,
    });
  });

  const marcarImpresso = (fila) => comLinhaTravada(fila, () => atualizarStatus(fila.id, {
    status: "impresso",
    ...RESOLVIDA,
    tentativas: contarTentativa(fila),
  }));

  const cancelar = (fila) => comLinhaTravada(fila, () => atualizarStatus(fila.id, { status: "cancelado", ...RESOLVIDA }));

  return { processandoId: filaOcupada, reimprimir, marcarImpresso, cancelar };
}

// ---- Peças da tela ------------------------------------------------------------------------------
function FiltrosDeStatus({ selecionado, onEscolher }) {
  const classeDoChip = (id) => (id === selecionado ? CHIP_SELECIONADO : CHIP_COMUM);
  return (
    <div
      className="flex flex-wrap gap-2"
    >
      {FILTROS_DA_FILA.map((filtro) => (
        <button
          key={filtro.id}
          type="button"
          onClick={() => onEscolher(filtro.id)}
          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${classeDoChip(filtro.id)}`}
        >
          {filtro.label}
        </button>
      ))}
    </div>
  );
}

const TEXTO_CABECALHO = "Acompanhe se as comandas saíram automaticamente por setor. Itens em atenção precisam de manutenção ou reimpressão manual.";

function TituloDaTela() {
  return (
    <div
      className="flex items-start gap-4"
    >
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.1)] text-[#F38525]"
      >
        <Printer
          size={22}
          aria-hidden="true"
        />
      </span>
      <div>
        <h3 className="page-title text-lg font-semibold tracking-tight text-[var(--pp-text)] sm:text-xl">Impressões Setores</h3>
        <p className="mt-1 max-w-2xl text-[13px] leading-6 text-[var(--pp-text-muted)]">{TEXTO_CABECALHO}</p>
      </div>
    </div>
  );
}

function Cabecalho({ onRecarregar }) {
  const classeDoBotao = `inline-flex items-center gap-1.5 rounded-xl ${BORDA_PADRAO} bg-white px-4 py-2.5 text-[13px] font-semibold text-[var(--pp-text-body)] ${SOMBRA_LEVE} transition hover:bg-[rgba(1,46,70,0.04)]`;
  return (
    <div className={`relative overflow-hidden rounded-[2rem] ${BORDA_PADRAO} bg-white p-6 ${SOMBRA_LEVE}`}>
      <div
        className="relative flex flex-wrap items-start justify-between gap-4"
      >
        <TituloDaTela />
        <button type="button" onClick={() => onRecarregar?.()} className={classeDoBotao}>
          <RefreshCw
            size={14}
            aria-hidden="true"
          /> Atualizar
        </button>
      </div>
    </div>
  );
}

// Aviso do que impede a impressão de sair sozinha: filas paradas, impressora e categorias sem destino.
function AvisoManutencao({ emAtencao, impressoras, categorias }) {
  const nenhumaImpressoraAtiva = !impressoras.some((impressora) => impressora.ativo !== false);
  const categoriasSemDestino = categorias.filter((categoria) => categoria.active !== false && !categoria.impressoraId);
  const haPendencia = emAtencao > 0 || nenhumaImpressoraAtiva || categoriasSemDestino.length > 0;
  if (!haPendencia) return null;
  const naoListadas = categoriasSemDestino.length - MAX_CATEGORIAS_LISTADAS;

  return (
    <div
      className="rounded-2xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-4 py-3 text-sm text-[var(--pp-text-body)]"
    >
      <p
        className="flex items-center gap-2 font-semibold text-[#F38525]"
      >
        <AlertTriangle
          size={16}
          aria-hidden="true"
        />
        {"Manutenção necessária"}
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs text-[var(--pp-text-body)]">
        {emAtencao > 0 && (
          <li>{emAtencao} impressão(ões) pendente(s) ou com erro — reimprima ou marque como impresso.</li>
        )}
        {nenhumaImpressoraAtiva && (
          <li>
            Nenhuma impressora ativa — cadastre em Operação → Setor Impressoras e faça o teste de impressão.
          </li>
        )}
        {categoriasSemDestino.slice(0, MAX_CATEGORIAS_LISTADAS).map((categoria) => (
          <li key={categoria.id}>
            Categoria <b className="font-semibold">{categoria.nome}</b> sem impressora — vincule em Gestão → Categorias.
          </li>
        ))}
        {naoListadas > 0 && <li>+{naoListadas} outras categorias sem impressora.</li>}
      </ul>
    </div>
  );
}

function Resumo({ impressoes, emAtencao }) {
  const contar = (status) => impressoes.filter(temStatus(status)).length;
  const indicadores = [
    { rotulo: "Precisam atenção", valor: emAtencao, cor: "#F38525" },
    { rotulo: "Pendentes", valor: contar("pendente"), cor: "#012E46" },
    { rotulo: "Com erro", valor: contar("erro"), cor: "#C81E4A" },
    { rotulo: "Impressas", valor: contar("impresso") + contar("reimpresso"), cor: "#2F9E52" },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {indicadores.map(({ rotulo, valor, cor }) => (
        <div key={rotulo} className={`${CARTAO_BRANCO} p-3.5 ${SOMBRA_LEVE}`}>
          <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">{rotulo}</p>
          <p className="mt-1.5 text-xl font-semibold tabular-nums" style={{ color: cor }}>{valor}</p>
        </div>
      ))}
    </div>
  );
}

function BotaoDaFila({ estilo, travado, onClick, children }) {
  const classe = `rounded-xl border ${estilo.borda} bg-white px-3 py-1.5 text-xs font-semibold ${estilo.texto} ${SOMBRA_LEVE} transition ${estilo.hover} disabled:opacity-50`;
  return (
    <button type="button" disabled={travado} onClick={onClick} className={classe}>
      {children}
    </button>
  );
}

function ItemDaFila({ fila, travado, onReimprimir, onMarcarImpresso, onCancelar }) {
  const situacao = rotuloDoStatus(fila.status);
  const origemDoPedido = [rotuloMesa(fila.mesa) || "—", rotuloComanda(fila.comanda)].filter(Boolean).join(" · ");
  const resumoDosItens = (fila.itens || []).map((item) => `${item.quantity}x ${item.name}`).join(" · ");
  const podeMarcar = estaPendenteOuComErro(fila);
  const podeCancelar = fila.status !== "cancelado" && fila.status !== "impresso";

  return (
    <li className={`${CARTAO_BRANCO} p-4 shadow-[0_1px_2px_rgba(1,46,70,0.04)]`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div
          className="min-w-0"
        >
          <div
            className="flex flex-wrap items-center gap-2"
          >
            <span className={`${ROTULO_SELO} ${situacao.chip}`}>{situacao.label}</span>
            {fila.precisaIntervencao && (
              <span className="rounded-full bg-[rgba(200,30,74,0.12)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#C81E4A]">
                Intervenção</span>
            )}
            <p className="truncate text-sm font-semibold text-[var(--pp-text)]">
              {fila.setorNome} · #{fila.pedidoId}
            </p>
          </div>
          <p className={`mt-1 ${TEXTO_APOIO_PEQUENO}`}>
            {origemDoPedido} · {fila.atendimento || "—"}
            {fila.impressoraNome ? ` · Imp.: ${fila.impressoraNome}` : " · Sem impressora"}
            {fila.origem ? ` · Origem: ${fila.origem}` : ""}
          </p>
          <p className={`mt-1 truncate ${TEXTO_APOIO_PEQUENO}`}>{resumoDosItens || "Sem itens"}</p>
          {fila.erroMsg && (
            <p className="mt-1 flex items-start gap-1 text-xs font-semibold text-[#C81E4A]">
              <XCircle
                size={12}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              {fila.erroMsg}
            </p>
          )}
        </div>
        <div
          className="flex shrink-0 flex-wrap gap-1.5"
        >
          <BotaoDaFila estilo={ESTILO_BOTAO_REIMPRIMIR} travado={travado} onClick={() => onReimprimir(fila)}>
            {travado ? "…" : "Reimprimir"}
          </BotaoDaFila>
          {podeMarcar && (
            <BotaoDaFila estilo={ESTILO_BOTAO_MARCAR} travado={travado} onClick={() => onMarcarImpresso(fila)}>
              Marcar impresso
            </BotaoDaFila>
          )}
          {podeCancelar && (
            <BotaoDaFila estilo={ESTILO_BOTAO_CANCELAR} travado={travado} onClick={() => onCancelar(fila)}>
              Cancelar
            </BotaoDaFila>
          )}
        </div>
      </div>
    </li>
  );
}

function Paginacao({ atual, total, registros, onIr }) {
  const paginas = Array.from({ length: total }, (_, posicao) => posicao + 1);
  const classeDoNumero = (numero) => (numero === atual ? NUMERO_PAGINA_ATUAL : NUMERO_PAGINA_OUTRO);

  return (
    <div className={`mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--pp-border)] pt-3`}>
      <p className="text-[11px] text-[var(--pp-text-muted)]">Página {atual} de {total} · {registros} registro(s)</p>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button
          onClick={() => onIr((pagina) => Math.max(1, pagina - 1))}
          disabled={atual <= 1}
          aria-label="Página anterior"
          className={BOTAO_SETA_PAGINA}
        >
          ‹
        </button>
        {paginas.map((numero) => (
          <button
            key={numero}
            onClick={() => onIr(numero)}
            className={`${BOTAO_NUMERO_PAGINA} ${classeDoNumero(numero)}`}
          >
            {numero}
          </button>
        ))}
        <button
          onClick={() => onIr((pagina) => Math.min(total, pagina + 1))}
          disabled={atual >= total}
          aria-label="Próxima página"
          className={BOTAO_SETA_PAGINA}
        >
          ›
        </button>
      </div>
    </div>
  );
}

function ListaVazia() {
  return (
    <div
      className="py-10 text-center"
    >
      <CheckCircle2 className="mx-auto text-[#2F9E52]" size={28} aria-hidden="true" />
      <p className="mt-2 font-semibold text-[var(--pp-text)]">Nada pendente neste filtro</p>
      <p className="mt-1 text-sm text-[var(--pp-text-muted)]">As impressões automáticas por setor estão em dia.</p>
    </div>
  );
}

// Recorta a página pedida; se a lista encolheu (filas resolvidas), cai na última página que existe.
function paginarFilas(filas, paginaPedida) {
  const total = Math.max(1, Math.ceil(filas.length / REGISTROS_POR_PAGINA));
  const atual = Math.min(paginaPedida, total);
  const inicio = (atual - 1) * REGISTROS_POR_PAGINA;
  return { atual, total, daPagina: filas.slice(inicio, inicio + REGISTROS_POR_PAGINA) };
}

// Quadro branco com as filas da página (ou o aviso de lista vazia) e a paginação.
function QuadroDasFilas({ filas, pagina, acoes, processandoId, onIrParaPagina }) {
  return (
    <div className={`rounded-[2rem] ${BORDA_PADRAO} bg-white p-5 ${SOMBRA_LEVE}`}>
      {filas.length === 0 ? (
        <ListaVazia />
      ) : (
        <>
          <ul className="space-y-3">
            {pagina.daPagina.map((fila) => (
              <ItemDaFila
                key={fila.id}
                fila={fila}
                travado={processandoId === fila.id}
                onReimprimir={acoes.reimprimir}
                onMarcarImpresso={acoes.marcarImpresso}
                onCancelar={acoes.cancelar}
              />
            ))}
          </ul>
          {pagina.total > 1 && (
            <Paginacao atual={pagina.atual} total={pagina.total} registros={filas.length} onIr={onIrParaPagina} />
          )}
        </>
      )}
    </div>
  );
}

/**
 * Painel administrativo: monitora a fila de impressão por setor.
 * Mostra o que está pendente ou com erro, e permite reimprimir, marcar como impresso ou cancelar.
 */
export default function ImpressoesCozinhaAdmin({
  lojaInfo = null,
  impressoras = [],
  impressoes = [],
  categorias = [],
  onRecarregar = async () => {},
  onAtualizarStatus = async () => undefined,
}) {
  const [filtroAtivo, setFiltroAtivo] = useState("atencao");
  const [paginaPedida, setPaginaPedida] = useState(1);
  const { processandoId, ...acoes } = useAcoesDaFila(lojaInfo, onAtualizarStatus);

  const emAtencao = impressoes.filter(exigeAtencao).length;
  const filasDoFiltro = impressoes.filter(FILTROS_DA_FILA.find((filtro) => filtro.id === filtroAtivo).inclui);
  const pagina = paginarFilas(filasDoFiltro, paginaPedida);

  const escolherFiltro = (id) => {
    setFiltroAtivo(id);
    setPaginaPedida(1);
  };

  return (
    <main
      className="space-y-5"
    >
      <Cabecalho onRecarregar={onRecarregar} />
      <AvisoManutencao emAtencao={emAtencao} impressoras={impressoras} categorias={categorias} />
      <Resumo impressoes={impressoes} emAtencao={emAtencao} />
      <FiltrosDeStatus selecionado={filtroAtivo} onEscolher={escolherFiltro} />
      <QuadroDasFilas filas={filasDoFiltro} pagina={pagina} acoes={acoes} processandoId={processandoId} onIrParaPagina={setPaginaPedida} />
    </main>
  );
}
