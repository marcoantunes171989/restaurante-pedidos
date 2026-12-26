import { formatCurrency } from "./pdvHelpers";

/** Vendas já pagas que ficaram sem NFC-e: emitir de novo (sem duplicar) ou dispensar o aviso. */
export default function PdvAvisoVendaSemNota({ vendas, reemitindo, onEmitir, onDispensar }) {
  if (!vendas.length) return null;
  return (
    <section role="alert" className="max-h-[30dvh] shrink-0 overflow-y-auto border-b border-[#B26A00]/30 bg-[#FFF5E5] px-3 py-2" data-testid="vendas-sem-nota">
      <p className="text-[13px] font-semibold text-[#8A5200]">Venda sem nota fiscal</p>
      <ul className="mt-1 space-y-1">
        {vendas.slice(0, 3).map((v) => (
          <li key={v.codigo} className="flex flex-wrap items-center gap-2 text-[12px] text-[#8A5200]">
            <span className="min-w-0 flex-[1_1_12rem]"><b>{formatCurrency(v.total)}</b>{v.mesa ? ` · ${v.mesa}` : ""} — {v.estado === "emitindo" ? "a emissão foi interrompida" : v.detalhe || "a nota não foi gerada"}</span>
            <button type="button" onClick={() => onEmitir(v)} disabled={!!reemitindo} data-testid="emitir-venda-sem-nota" className="btn-laranja min-h-11 rounded-xl px-3 text-[12px] font-semibold text-[#012E46] disabled:opacity-60">{reemitindo === v.codigo ? "Emitindo…" : "Emitir agora"}</button>
            <button type="button" onClick={() => onDispensar(v)} disabled={!!reemitindo} className="min-h-11 rounded-xl border border-[#B26A00]/40 bg-white px-3 text-[12px] font-semibold text-[#8A5200]">Dispensar</button>
          </li>
        ))}
      </ul>
      {vendas.length > 3 && <p className="mt-1 text-[12px] text-[#8A5200]">e mais {vendas.length - 3} venda(s) sem nota.</p>}
    </section>
  );
}
