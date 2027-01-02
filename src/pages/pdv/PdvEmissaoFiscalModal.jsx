// Dependências de terceiros
import { useEffect as useEfeito, useState as useEstado } from "react";

// Bibliotecas, hooks e componentes compartilhados
import { IconAlerta, IconCheck, IconFechar, IconImpressora, IconRecibo, IconSpinner } from "../../components/PrimeIcons";
import { etapasDaEmissao, progressoDaEmissao, SEGUNDOS_PARA_AVISAR_DEMORA } from "./pdvEtapasEmissao";

// Paleta igual à do AvisoNotaFiscal (src/components/fiscal/AvisoNotaFiscal.jsx):
// verde para autorizada, âmbar para contingência/alerta, vermelho para erro e petróleo para o que ainda corre.
const TOM_RESULTADO = {
  autorizada: "border-[#15803D]/30 bg-[#EAF6EE] text-[var(--pp-success)]",
  contingencia: "border-[#B26A00]/30 bg-[#FFF5E5] text-[#8A5200]",
  pendente: "border-[#B26A00]/30 bg-[#FFF5E5] text-[#8A5200]",
  erro: "border-[#DC2626]/30 bg-[var(--pp-danger-soft)] text-[var(--pp-danger-text)]",
};
const ICONE_RESULTADO = { autorizada: IconCheck, contingencia: IconAlerta, pendente: IconAlerta, erro: IconFechar };
// Selo do topo e barra de progresso acompanham a situação geral.
const COR_SITUACAO = {
  correndo: "bg-[#012E46]",
  autorizada: "bg-[var(--pp-success)]",
  contingencia: "bg-[#B26A00]",
  pendente: "bg-[#B26A00]",
  erro: "bg-[var(--pp-danger)]",
};
const BADGE_ETAPA = {
  aguardando: "border border-[var(--pp-border)] bg-white text-[var(--pp-text-muted)]",
  andamento: "bg-[#012E46] text-white",
  ok: "bg-[var(--pp-success)] text-white",
  alerta: "bg-[#B26A00] text-white",
  erro: "bg-[var(--pp-danger)] text-white",
};
const ICONE_ETAPA = { andamento: IconSpinner, ok: IconCheck, alerta: IconAlerta, erro: IconFechar };

function LinhaEtapa({ etapa, ordem, ultima, resumida }) {
  const Icone = ICONE_ETAPA[etapa.estado];
  const emDestaque = etapa.estado === "andamento";
  const aguardando = etapa.estado === "aguardando";
  const trilho = ultima ? "" : `pb-2 before:absolute before:left-[23px] before:top-10 before:-bottom-2 before:w-px ${etapa.estado === "ok" ? "before:bg-[#15803D]/40" : "before:bg-[var(--pp-border)]"}`;
  return (
    <li className={`relative ${trilho}`} data-passo={etapa.chave} data-estado={etapa.estado} aria-current={emDestaque ? "step" : undefined}>
      <div className={`flex gap-3 rounded-xl border px-2 py-2 ${emDestaque ? "border-[#012E46]/20 bg-[#012E46]/[0.04]" : "border-transparent"}`}>
        <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${BADGE_ETAPA[etapa.estado]}`} aria-hidden="true">
          {Icone ? <Icone width={15} height={15} /> : ordem}
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-start justify-between gap-2">
            <p className={`text-[13px] font-semibold ${aguardando ? "text-[var(--pp-text-muted)]" : "text-[var(--pp-text)]"}`}>{etapa.titulo}</p>
            <span className="shrink-0 text-xs tabular-nums text-[var(--pp-text-muted)]">{etapa.hora || etapa.situacao}</span>
          </div>
          {!(resumida && etapa.estado === "ok") && <p className="mt-0.5 text-[12px] leading-4 text-[var(--pp-text-muted)]">{etapa.explicacao}</p>}
          {etapa.detalhe && <p className="mt-1 break-words text-[12px] font-semibold leading-4 text-[var(--pp-text-body)]">{etapa.detalhe}</p>}
        </div>
      </div>
    </li>
  );
}

const BOTAO_CONTORNO = "flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]";

/** Topo do modal: selo, título, situação, botão de fechar e a barra de progresso. */
function TopoDoModal({ titulo, concluido, situacao, progresso, aoFechar }) {
  const Selo = concluido ? ICONE_RESULTADO[situacao] || IconFechar : IconRecibo;
  const cor = COR_SITUACAO[situacao] || COR_SITUACAO.erro;
  return (
    <div className="border-b border-[var(--pp-border)] px-4 pb-3 pt-4 sm:px-5">
      <div className="flex items-start gap-3">
        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white ${cor}`} aria-hidden="true">
          <Selo width={20} height={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold text-[var(--pp-text)] sm:text-lg">{titulo}</h2>
          <p className="mt-0.5 text-[13px] text-[var(--pp-text-muted)]">{concluido ? "Processo concluído" : "Comunicando com a SEFAZ…"}</p>
        </div>
        <button type="button" onClick={aoFechar} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] text-[var(--pp-text-body)] active:bg-[var(--pp-bg)]" aria-label="Fechar">
          <IconFechar width={16} height={16} />
        </button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-xs text-[var(--pp-text-muted)]">
        <span aria-live="polite">{progresso.rotulo}</span>
        <span className="tabular-nums">{progresso.porcento}%</span>
      </div>
      <div role="progressbar" aria-label="Andamento da emissão" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progresso.porcento} className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--pp-border)]">
        <div className={`h-full rounded-full transition-[width] duration-500 ${cor}`} style={{ width: `${progresso.porcento}%` }} />
      </div>
    </div>
  );
}

/** Tempo de espera pela SEFAZ; depois de um tempo, explica que dá para seguir vendendo. */
function EsperaDaSefaz() {
  const [segundos, setSegundos] = useEstado(0);
  useEfeito(() => {
    const inicio = Date.now();
    const relogio = setInterval(() => setSegundos(Math.floor((Date.now() - inicio) / 1000)), 1000);
    return () => clearInterval(relogio);
  }, []);
  const demorou = segundos >= SEGUNDOS_PARA_AVISAR_DEMORA;
  return (
    <p className={`mt-3 rounded-xl border px-3 py-2 text-[12px] leading-4 ${demorou ? TOM_RESULTADO.pendente : "border-[var(--pp-border)] bg-[var(--pp-bg)] text-[var(--pp-text-muted)]"}`}>
      {demorou
        ? "A SEFAZ está demorando mais que o normal. Pode continuar no PDV: a venda já está gravada e a emissão segue em segundo plano."
        : "A venda já está gravada. Você pode continuar no PDV enquanto a nota é emitida."}
      <span className="tabular-nums"> Tempo: {segundos} s.</span>
    </p>
  );
}

/** Mensagem que explica, depois da escolha, o que aconteceu com o documento. */
function RespostaDoOperador({ resposta, nomeDocumento: rotuloDocumento }) {
  const classe = "mt-3 text-[12px] text-[var(--pp-text-muted)]";
  if (resposta === "visualizar") return <p role="status" className={classe}>{rotuloDocumento} aberto para visualização.</p>;
  if (resposta === "salvar") return <p role="status" className={classe}>Nota salva. Veja em Fiscal › Notas Emitidas quando quiser imprimir.</p>;
  return null;
}

/** Resultado final da emissão, na cor do estado (autorizada, contingência, erro…). */
function ResultadoDaEmissao({ resultado }) {
  const tom = TOM_RESULTADO[resultado.estado] || TOM_RESULTADO.erro;
  return (
    <div role="status" aria-live="polite" className={`mt-3 rounded-xl border px-3 py-3 text-left text-sm ${tom}`}>
      <p className="font-semibold">{resultado.titulo}</p>
      {resultado.detalhe && <p className="mt-0.5 text-[13px]">{resultado.detalhe}</p>}
    </div>
  );
}

function PerguntaVisualizar({ nomeDocumento: rotuloDocumento }) {
  const caixa = "mt-3 rounded-xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-3 text-left";
  return (
    <div className={caixa}>
      <p className="text-sm font-semibold text-[var(--pp-text)]">Deseja visualizar o {rotuloDocumento}?</p>
      <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">Se não quiser agora, a nota já está salva — é só abrir depois em Fiscal › Notas Emitidas.</p>
    </div>
  );
}

function BotoesDaPergunta({ aoVisualizar, aoSalvar }) {
  const classeSim = "btn-petroleo flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold";
  const classeNao = `${BOTAO_CONTORNO} flex-1`;
  return (
    <div className="flex gap-2">
      <button type="button" onClick={aoVisualizar} className={classeSim}>
        <IconImpressora width={16} height={16} /> Sim, visualizar
      </button>
      <button type="button" onClick={aoSalvar} className={classeNao}>Não, só salvar</button>
    </div>
  );
}

function BotaoAbrirDeNovo({ nomeDocumento: rotuloDocumento, aoAbrir }) {
  return (
    <button
      type="button"
      onClick={aoAbrir}
      className={`${BOTAO_CONTORNO} w-full`}
    >
      <IconImpressora width={16} height={16} /> Abrir {rotuloDocumento} de novo
    </button>
  );
}

// Modal de emissão fiscal (NF-e/NFC-e, passo "Fechar" do PDV), sempre no centro da tela. Mostra o
// roteiro inteiro da emissão; cada etapa só muda de situação quando o aviso real chega por `onPasso`
// (src/lib/fiscal/emissaoPdv.js) — nada é animado por timer. No fim, pergunta se o estabelecimento
// quer ver o DANFE/cupom agora ou deixar salvo (fica em Fiscal › Notas Emitidas).
// @param {object[]} passos    [{ chave, estado:'andamento'|'ok'|'alerta'|'erro', titulo, detalhe?, hora }]
// @param {object|null} resultado  resultado final de emitirNotaDaVenda/emitirReservada, ou null enquanto roda
// @param {(resultado:object)=>void} onVisualizar  abre o DANFE/cupom numa janela, sem imprimir sozinho
// @param {(resultado:object)=>void} [onSalvar]    o operador escolheu não visualizar agora (nota já está salva)
function PdvEmissaoFiscalModal({ nfe, numero, passos = [], resultado, onVisualizar, onSalvar, onFechar }) {
  const [escolha, setEscolha] = useEstado(null); // null | "visualizar" | "salvar"
  const concluido = !!resultado;
  const titulo = `Emissão da ${nfe ? "NF-e" : "NFC-e"}${numero ? ` nº ${numero}` : ""}`;
  const estadoAceito = concluido && ["autorizada", "contingencia"].includes(resultado.estado);
  const podeVisualizar = estadoAceito && !!resultado.documentoId;
  const rotuloDocumento = nfe ? "DANFE" : "cupom";
  const etapas = etapasDaEmissao({ passos, nfe, concluido });
  const progresso = progressoDaEmissao({ etapas, resultado });
  const visualizar = () => {
    onVisualizar(resultado);
    setEscolha("visualizar");
  };
  const salvar = () => {
    onSalvar?.(resultado);
    setEscolha("salvar");
  };
  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-[#012E46]/60 p-3 sm:p-4" data-testid="emissao-fiscal-modal">
      <div role="dialog" aria-modal="true" aria-label={titulo} className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-[var(--pp-border)] bg-white">
        <TopoDoModal titulo={titulo} concluido={concluido} situacao={concluido ? resultado.estado : "correndo"} progresso={progresso} aoFechar={onFechar} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4">
          {concluido && <ResultadoDaEmissao resultado={resultado} />}
          {podeVisualizar && !escolha && <PerguntaVisualizar nomeDocumento={rotuloDocumento} />}
          {podeVisualizar && <RespostaDoOperador resposta={escolha} nomeDocumento={rotuloDocumento} />}
          <ol aria-label="Passos da emissão, em ordem cronológica" className={concluido ? "mt-3" : ""}>
            {etapas.map((e, i) => <LinhaEtapa key={e.chave} etapa={e} ordem={i + 1} ultima={i === etapas.length - 1} resumida={concluido} />)}
          </ol>
          {!concluido && <EsperaDaSefaz />}
        </div>
        <div className="space-y-2 border-t border-[var(--pp-border)] px-4 py-3 sm:px-5">
          {podeVisualizar && !escolha && <BotoesDaPergunta aoVisualizar={visualizar} aoSalvar={salvar} />}
          {podeVisualizar && escolha === "visualizar" && <BotaoAbrirDeNovo nomeDocumento={rotuloDocumento} aoAbrir={visualizar} />}
          <button
            type="button"
            onClick={onFechar}
            className={`${BOTAO_CONTORNO} w-full`}
          >
            {concluido ? "Fechar" : "Continuar no PDV"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default PdvEmissaoFiscalModal;
