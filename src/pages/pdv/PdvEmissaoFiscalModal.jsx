import { IconAlerta, IconCheck, IconFechar, IconImpressora, IconSpinner } from "../../components/PrimeIcons";

// Mesmo tom de cores do AvisoNotaFiscal (src/components/fiscal/AvisoNotaFiscal.jsx):
// verde = autorizada, âmbar = contingência/alerta, vermelho = erro, petróleo = em andamento.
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

/**
 * Modal de emissão fiscal (NF-e/NFC-e, Passo 3 "Fechar" do PDV): mostra, em
 * tempo real, os passos verdadeiros da comunicação com a SEFAZ (nada animado
 * por timer — cada linha vem de `onPasso` em src/lib/fiscal/emissaoPdv.js) e,
 * ao final, o resultado com o botão de impressão: quem decide quando imprimir
 * é o estabelecimento, não o sistema sozinho.
 * @param {object[]} passos    [{ chave, estado:'andamento'|'ok'|'alerta'|'erro', titulo, detalhe?, hora }]
 * @param {object|null} resultado  resultado final de emitirNotaDaVenda/emitirReservada, ou null enquanto roda
 */
export default function PdvEmissaoFiscalModal({ nfe, numero, passos = [], resultado, onImprimir, onFechar }) {
  const titulo = `Emissão da ${nfe ? "NF-e" : "NFC-e"}${numero ? ` nº ${numero}` : ""}`;
  const concluido = !!resultado;
  const podeImprimir = concluido && !!resultado.documentoId && ["autorizada", "contingencia"].includes(resultado.estado);
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" data-testid="emissao-fiscal-modal">
      <div role="dialog" aria-modal="true" aria-label={titulo} className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-[var(--pp-border)] bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--pp-border)] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[var(--pp-text)] sm:text-lg">{titulo}</h2>
            <p className="mt-0.5 text-sm text-[var(--pp-text-muted)]">{concluido ? "Processo concluído" : "Comunicando com a SEFAZ…"}</p>
          </div>
          <button type="button" onClick={onFechar} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--pp-border)] text-[var(--pp-text-body)] active:bg-[var(--pp-bg)]" aria-label="Fechar">
            <IconFechar width={16} height={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          <ol aria-label="Passos da emissão, em ordem cronológica">
            {passos.map((p, i) => <LinhaPasso key={p.chave} passo={p} ultimo={i === passos.length - 1} />)}
          </ol>
          {concluido && (
            <div role="status" aria-live="polite" className={`mt-4 rounded-2xl border px-3 py-3 text-left text-sm ${TOM_RESULTADO[resultado.estado] || TOM_RESULTADO.erro}`}>
              <p className="font-bold">{resultado.titulo}</p>
              {resultado.detalhe && <p className="mt-0.5 text-[13px]">{resultado.detalhe}</p>}
            </div>
          )}
        </div>
        <div className="space-y-2 border-t border-[var(--pp-border)] px-4 py-3 sm:px-5">
          {podeImprimir && (
            <button
              type="button"
              onClick={() => onImprimir(resultado)}
              className="btn-laranja flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-[#012E46]"
            >
              <IconImpressora width={16} height={16} /> Imprimir {nfe ? "DANFE" : "cupom"}{resultado.estado === "contingencia" ? " (2 vias)" : ""}
            </button>
          )}
          <button
            type="button"
            onClick={onFechar}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-[var(--pp-border)] text-sm font-semibold text-[var(--pp-text-body)]"
          >
            {concluido ? "Fechar" : "Continuar no PDV"}
          </button>
        </div>
      </div>
    </div>
  );
}
