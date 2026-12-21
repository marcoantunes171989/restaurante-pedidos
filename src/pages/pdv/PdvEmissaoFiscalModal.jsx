// Dependências de terceiros
import { useState as useEstado } from "react";

// Bibliotecas, hooks e componentes compartilhados
import { IconAlerta, IconCheck, IconFechar, IconImpressora, IconSpinner } from "../../components/PrimeIcons";

// Paleta igual à do AvisoNotaFiscal (src/components/fiscal/AvisoNotaFiscal.jsx):
// verde para autorizada, âmbar para contingência/alerta, vermelho para erro e petróleo para o que ainda corre.
const TOM_RESULTADO = {
  autorizada: "border-[#1F7A3D]/30 bg-[#EAF6EE] text-[#1F7A3D]",
  contingencia: "border-[#B26A00]/30 bg-[#FFF5E5] text-[#8A5200]",
  pendente: "border-[#B26A00]/30 bg-[#FFF5E5] text-[#8A5200]",
  erro: "border-[#B42318]/30 bg-[#FDECEA] text-[#B42318]",
};
const BADGE_PASSO = {
  andamento: "bg-[#012E46] text-white",
  ok: "bg-[#1F7A3D] text-white",
  alerta: "bg-[#B26A00] text-white",
  erro: "bg-[#B42318] text-white",
};
const ICONE_PASSO = { andamento: IconSpinner, ok: IconCheck, alerta: IconAlerta, erro: IconFechar };

function LinhaPasso({ passo, ultimo }) {
  const Icone = ICONE_PASSO[passo.estado] || IconSpinner;
  return (
    <li
      className={`relative flex gap-3 ${ultimo ? "" : "pb-4 before:absolute before:left-[15px] before:top-8 before:-bottom-1 before:w-px before:bg-[var(--pp-border)]"}`}
      data-passo={passo.chave}
      data-estado={passo.estado}
    >
      <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full ${BADGE_PASSO[passo.estado] || BADGE_PASSO.andamento}`} aria-hidden="true">
        <Icone width={15} height={15} />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] font-semibold text-[var(--pp-text)]">{passo.titulo}</p>
          {passo.hora && <span className="shrink-0 text-[11px] text-[var(--pp-text-muted)]">{passo.hora}</span>}
        </div>
        {passo.detalhe && <p className="mt-0.5 text-[12px] leading-4 text-[var(--pp-text-muted)]">{passo.detalhe}</p>}
      </div>
    </li>
  );
}

const BOTAO_CONTORNO = "flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]";

/** Topo do modal: título, situação e o botão de fechar. */
function TopoDoModal({ titulo, concluido, aoFechar }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-[var(--pp-text)] sm:text-lg">{titulo}</h2>
        <p className="mt-0.5 text-sm text-[var(--pp-text-muted)]">{concluido ? "Processo concluído" : "Comunicando com a SEFAZ…"}</p>
      </div>
      <button type="button" onClick={aoFechar} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] text-[var(--pp-text-body)] active:bg-[var(--pp-bg)]" aria-label="Fechar">
        <IconFechar width={16} height={16} />
      </button>
    </div>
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
    <div role="status" aria-live="polite" className={`mt-4 rounded-2xl border px-3 py-3 text-left text-sm ${tom}`}>
      <p className="font-semibold">{resultado.titulo}</p>
      {resultado.detalhe && <p className="mt-0.5 text-[13px]">{resultado.detalhe}</p>}
    </div>
  );
}

function PerguntaVisualizar({ nomeDocumento: rotuloDocumento }) {
  const caixa = "mt-3 rounded-2xl border border-[var(--pp-border)] bg-[var(--pp-bg)] px-3 py-3 text-left";
  return (
    <div className={caixa}>
      <p className="text-sm font-semibold text-[var(--pp-text)]">Deseja visualizar o {rotuloDocumento}?</p>
      <p className="mt-0.5 text-[12px] text-[var(--pp-text-muted)]">Se não quiser agora, a nota já está salva — é só abrir depois em Fiscal › Notas Emitidas.</p>
    </div>
  );
}

function BotoesDaPergunta({ aoVisualizar, aoSalvar }) {
  const classeSim = "btn-laranja flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-[#012E46]";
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

// Modal de emissão fiscal (NF-e/NFC-e, passo "Fechar" do PDV). Mostra ao vivo os passos reais da
// conversa com a SEFAZ (nada é animado por timer: cada linha chega por `onPasso`, em
// src/lib/fiscal/emissaoPdv.js) e, no fim, o resultado. Não abre a impressão sozinho: pergunta se
// o estabelecimento quer ver o DANFE/cupom agora ou deixar salvo (fica em Fiscal › Notas Emitidas).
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
  const visualizar = () => {
    onVisualizar(resultado);
    setEscolha("visualizar");
  };
  const salvar = () => {
    onSalvar?.(resultado);
    setEscolha("salvar");
  };
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" data-testid="emissao-fiscal-modal">
      <div role="dialog" aria-modal="true" aria-label={titulo} className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-3xl">
        <TopoDoModal titulo={titulo} concluido={concluido} aoFechar={onFechar} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          <ol aria-label="Passos da emissão, em ordem cronológica">
            {passos.map((p, i) => <LinhaPasso key={p.chave} passo={p} ultimo={i === passos.length - 1} />)}
          </ol>
          {concluido && <ResultadoDaEmissao resultado={resultado} />}
          {podeVisualizar && !escolha && <PerguntaVisualizar nomeDocumento={rotuloDocumento} />}
          {podeVisualizar && <RespostaDoOperador resposta={escolha} nomeDocumento={rotuloDocumento} />}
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
