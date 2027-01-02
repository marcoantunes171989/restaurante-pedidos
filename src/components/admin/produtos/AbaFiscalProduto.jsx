import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { PrimeButton } from "../../Prime.jsx";
import { mudancasDoHistorico } from "../../../lib/fiscal/resumoFiscalProduto.js";
import { PRIORIDADE_DO_PRODUTO_ATIVA } from "../../../lib/fiscalService.js";

/** Aviso no topo da aba: pronto para nota, ou o que falta. */
export function SituacaoFiscal({ resumo }) {
  const { pronto, semRegra, problemas } = resumo;
  const Icone = pronto ? CircleCheck : CircleAlert;
  return (
    <div role="status" data-testid="produto-situacao-fiscal" className={`flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${pronto ? "bg-[#EAF6EE] text-[var(--pp-success)]" : "bg-[#FEF3E2] text-[#8A5200]"}`}>
      <Icone className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold">{pronto ? "Pronto para nota" : "Ainda não sai em nota fiscal"}</p>
        {pronto && <p>Este produto tem os dados que a nota precisa.</p>}
        {!pronto && <p>Você já pode vender este produto. {semRegra ? "Para emitir nota, escolha um parâmetro fiscal e informe o NCM." : "Para emitir nota, falta resolver:"}</p>}
        {!pronto && !semRegra && <ul className="mt-1 list-disc pl-5">{problemas.map((p) => <li key={p}>{p}</li>)}</ul>}
      </div>
    </div>
  );
}

/** Quadro "O que vai sair na nota", com a origem de cada dado. */
export function QuadroDaNota({ resumo }) {
  return (
    <section data-testid="produto-quadro-nota" className="rounded-xl border border-[var(--pp-border)] bg-white p-4">
      <h4 className="text-base font-semibold text-[#012E46]">O que vai sair na nota</h4>
      <p className="text-[13px] text-[var(--pp-text-muted)]">{PRIORIDADE_DO_PRODUTO_ATIVA ? "Quando o produto tem NCM, CFOP ou CEST próprio, é ele que vale." : "A regra da loja vale primeiro. O dado do produto completa o que ela não tem."}</p>
      <dl className="mt-2">
        {resumo.linhas.map((l) => (
          <div key={l.campo} className="flex flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-[var(--pp-border)] py-2.5 text-sm">
            <dt className="flex-[1_1_190px]"><span className="block font-semibold text-[var(--pp-text)]">{l.rotulo}</span><span className="block text-xs text-[var(--pp-text-muted)]">{l.ajuda}</span></dt>
            <dd className={`flex-[1_1_110px] ${l.falta ? "font-semibold text-[#8A5200]" : "text-[var(--pp-text)]"}`}>{l.valor}</dd>
            <dd className="flex-[0_1_140px] text-[13px] font-semibold text-[#012E46]">{l.origem}</dd>
          </div>
        ))}
      </dl>
      {resumo.semUso.map((x) => (
        <p key={x.campo} className="mt-2 text-[13px] font-semibold text-[#8A5200]">O {x.campo} deste produto ({x.doProduto}) não está em uso: a nota sai com {x.naNota}, da regra da loja.</p>
      ))}
    </section>
  );
}

/** Histórico das mudanças fiscais do produto. "Reverter" devolve os valores ao formulário; só grava quando a pessoa salva. */
export function HistoricoFiscal({ produtoId, buscar, nomeDoVinculo, onRestaurar }) {
  const [registros, setRegistros] = useState(null); // null = carregando
  const [restaurado, setRestaurado] = useState(null);
  useEffect(() => {
    let vivo = true;
    Promise.resolve(buscar(produtoId)).then((r) => { if (vivo) setRegistros(r || []); }, () => { if (vivo) setRegistros([]); });
    return () => { vivo = false; };
  }, [produtoId, buscar]);
  return (
    <details data-testid="produto-historico-fiscal" className="rounded-xl border border-[var(--pp-border)] bg-white">
      <summary className="min-h-12 cursor-pointer content-center px-4 text-sm font-semibold text-[#012E46]">Histórico de mudanças{registros?.length ? ` (${registros.length})` : ""}</summary>
      <div className="border-t border-[var(--pp-border)] px-4 py-2 text-sm">
        {registros === null && <p className="py-2 text-[var(--pp-text-muted)]">Carregando…</p>}
        {registros?.length === 0 && <p className="py-2 text-[var(--pp-text-muted)]">Nenhuma mudança fiscal registrada neste produto.</p>}
        {(registros || []).map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pp-border)] py-2.5 last:border-0">
            <div className="min-w-0 flex-1 basis-56">
              {mudancasDoHistorico(r, nomeDoVinculo).map((m) => <p key={m.rotulo} className="break-words font-semibold text-[var(--pp-text)]">{m.rotulo}: {m.de} → {m.para}</p>)}
              <p className="text-[13px] text-[var(--pp-text-muted)]">{new Date(r.criadoEm).toLocaleString("pt-BR")}{r.usuario ? `, por ${r.usuario}` : ""}</p>
            </div>
            <PrimeButton variante="ghost" onClick={() => { onRestaurar(r.antes); setRestaurado(r.id); }}>Reverter</PrimeButton>
            {restaurado === r.id && <p role="status" className="basis-full text-[13px] font-semibold text-[#8A5200]">Valores anteriores no formulário. Confira o quadro acima e toque em Salvar para valer.</p>}
          </div>
        ))}
        <p className="py-2 text-[13px] text-[var(--pp-text-muted)]">Notas já emitidas não mudam quando você altera o produto.</p>
      </div>
    </details>
  );
}
