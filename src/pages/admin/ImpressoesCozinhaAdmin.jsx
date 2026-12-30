import { PageHeader, PrimeButton } from "../../components/Prime";
import Paginacao from "../../components/Paginacao.jsx";
import { AcaoDaLinha, AcoesDaLinha, CLASSE_LINHA, CLASSE_LISTA, FiltroContado, Situacao } from "../../components/Lista.jsx";
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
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
  { id: "impresso", label: "Impressas", inclui: (fila) => ["impresso", "reimpresso"].includes(fila.status) },
  { id: "todos", label: "Todas", inclui: () => true },
];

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
const TEXTO_CABECALHO = "Acompanhe se as comandas saíram automaticamente por setor. Itens em atenção precisam de manutenção ou reimpressão manual.";

function Cabecalho({ onRecarregar }) {
  return (
    <PageHeader titulo="Impressões Setores" descricao={TEXTO_CABECALHO}
      acao={<PrimeButton variante="ghost" onClick={() => onRecarregar?.()}><RefreshCw size={16} aria-hidden="true" /> Atualizar</PrimeButton>} />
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
      className="rounded-xl border border-[rgba(243,133,37,0.3)] bg-[rgba(243,133,37,0.06)] px-4 py-3 text-sm text-[var(--pp-text-body)]"
    >
      <p
        className="flex items-center gap-2 font-semibold text-[#012E46]"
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
        {categoriasSemDestino.length > 0 && (
          <li>
            Categorias sem impressora: <b className="font-semibold">{categoriasSemDestino.slice(0, MAX_CATEGORIAS_LISTADAS).map((categoria) => categoria.nome).join(", ")}</b>
            {naoListadas > 0 && ` e mais ${naoListadas}`}. Vincule em Gestão → Categorias.
          </li>
        )}
      </ul>
    </div>
  );
}

const TOM_DO_STATUS = { erro: "erro", pendente: "destaque", impresso: "ok", reimpresso: "ok" };

function ItemDaFila({ fila, travado, onReimprimir, onMarcarImpresso, onCancelar }) {
  const situacao = rotuloDoStatus(fila.status);
  const origemDoPedido = [rotuloMesa(fila.mesa) || "—", rotuloComanda(fila.comanda)].filter(Boolean).join(" · ");
  const resumoDosItens = (fila.itens || []).map((item) => `${item.quantity}x ${item.name}`).join(" · ");
  const podeMarcar = estaPendenteOuComErro(fila);
  const podeCancelar = fila.status !== "cancelado" && fila.status !== "impresso";
  // Erro já pede intervenção: só repete a palavra quando a situação não diz isso sozinha.
  const avisaIntervencao = fila.precisaIntervencao && fila.status !== "erro";

  return (
    <li className={CLASSE_LINHA}>
      <div className="min-w-0 flex-[1_1_16rem]">
        <p className="pp-cabe text-sm font-medium text-[var(--pp-text)]">{fila.setorNome} · #{fila.pedidoId}</p>
        <p className="pp-cabe text-[13px] text-[var(--pp-text)]">{resumoDosItens || "Sem itens"}</p>
        <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">
          {origemDoPedido} · {fila.atendimento || "—"}
          {fila.impressoraNome ? ` · Imp.: ${fila.impressoraNome}` : " · Sem impressora"}
          {fila.origem ? ` · Origem: ${fila.origem}` : ""}
        </p>
        {fila.erroMsg && (
          <p className="flex items-start gap-1 text-[13px] text-[#C81E4A]">
            <XCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {fila.erroMsg}
          </p>
        )}
      </div>
      <span className="shrink-0 sm:min-w-24"><Situacao tom={TOM_DO_STATUS[fila.status]}>{situacao.label}{avisaIntervencao && ", precisa de intervenção"}</Situacao></span>
      <AcoesDaLinha>
        <AcaoDaLinha disabled={travado} onClick={() => onReimprimir(fila)}>{travado ? "…" : "Reimprimir"}</AcaoDaLinha>
        {podeMarcar && <AcaoDaLinha disabled={travado} onClick={() => onMarcarImpresso(fila)}>Marcar impresso</AcaoDaLinha>}
        {podeCancelar && <AcaoDaLinha perigo disabled={travado} onClick={() => onCancelar(fila)}>Cancelar</AcaoDaLinha>}
      </AcoesDaLinha>
    </li>
  );
}

function ListaVazia() {
  return (
    <div
      className="rounded-xl border border-dashed border-[var(--pp-border)] py-10 text-center"
    >
      <CheckCircle2 className="mx-auto text-[#1F7A3D]" size={28} aria-hidden="true" />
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
    <main className="space-y-5">
      <Cabecalho onRecarregar={onRecarregar} />
      <AvisoManutencao emAtencao={emAtencao} impressoras={impressoras} categorias={categorias} />
      <FiltroContado valor={filtroAtivo} onMudar={escolherFiltro}
        opcoes={FILTROS_DA_FILA.map(({ id, label, inclui }) => [id, label, impressoes.filter(inclui).length])} />
      {filasDoFiltro.length === 0 ? <ListaVazia /> : (
        <>
          <ul className={CLASSE_LISTA} aria-label="Impressões">
            {pagina.daPagina.map((fila) => (
              <ItemDaFila key={fila.id} fila={fila} travado={processandoId === fila.id}
                onReimprimir={acoes.reimprimir} onMarcarImpresso={acoes.marcarImpresso} onCancelar={acoes.cancelar} />
            ))}
          </ul>
          <Paginacao pagina={pagina.atual} totalPaginas={pagina.total} total={filasDoFiltro.length} porPagina={REGISTROS_POR_PAGINA} onMudar={setPaginaPedida} rotulo="impressões" />
        </>
      )}
    </main>
  );
}
