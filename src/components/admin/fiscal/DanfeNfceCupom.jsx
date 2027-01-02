import { useState, useEffect } from "react";
import { Receipt } from "lucide-react";
import { formatCurrency } from "../../../lib/formatCurrency.js";
import { formatarChaveNfce } from "../../../lib/nfceService";
import PainelDetalhe from "../../ModalCentral.jsx";

// ── Cupom DANFE-NFC-e (simulado) + QR Code ──────────────────
// Renderiza o cupom fiscal em modal, com QR gerado do qr_url. Marcado como
// SIMULAÇÃO em todo lugar — nunca deve parecer um documento fiscal válido.
export default function DanfeNfceCupom({ nota, emitente = null, lojaInfo = null, onFechar }) {
  const [qrImg, setQrImg] = useState("");
  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!nota?.qrUrl) return;
      try {
        const QRCode = (await import("qrcode")).default;
        const img = await QRCode.toDataURL(nota.qrUrl, { width: 240, margin: 1, errorCorrectionLevel: "M", color: { dark: "#012E46", light: "#ffffff" } });
        if (vivo) setQrImg(img);
      } catch { /* qrcode indisponível: cupom segue sem imagem */ }
    })();
    return () => { vivo = false; };
  }, [nota?.qrUrl]);

  const doc = nota?.documento || {};
  const itens = doc.det || [];
  const emit = doc.emit || {};
  const nomeEmit = emit.razaoSocial || emit.nomeFantasia || emitente?.razaoSocial || lojaInfo?.nome || "Emitente";
  const dataFmt = (() => { try { return new Date(nota?.emitidaEm || doc?.ide?.dhEmi).toLocaleString("pt-BR"); } catch { return ""; } })();

  return (
    <PainelDetalhe ariaLabel="Cupom simulado" tamanho="md" icone={<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#012E46]/[0.07] text-[#012E46]" aria-hidden="true"><Receipt className="h-[18px] w-[18px]" /></span>}
      titulo="Cupom simulado" subtitulo="SIMULAÇÃO — SEM VALIDADE FISCAL" onFechar={onFechar}>
      <div className="pp-cupom mx-auto w-full max-w-[380px]">
        {/* Corpo do cupom (fonte mono, estilo bobina) */}
        <div className="px-5 py-4 text-[12px] text-[#111111]">
          <div className="mb-2 text-center">
            <p className="text-[13px] font-semibold text-[#012E46]">{nomeEmit}</p>
            {emit.documento && <p className="text-[11px] text-[#6B7280]">CNPJ {emit.documento}</p>}
            {(emit.logradouro || emit.municipio) && <p className="text-[11px] text-[#6B7280]">{[emit.logradouro, emit.numero, emit.bairro].filter(Boolean).join(", ")} — {emit.municipio}/{emit.uf}</p>}
          </div>
          <div className="my-2 border-t border-dashed border-[#D1D5DB]" />
          <p className="text-center text-[11px] font-semibold text-[#012E46]">DANFE NFC-e — Documento Auxiliar (simulado)</p>
          <p className="text-center text-[11px] text-[#6B7280]">mod. 65 · série {nota.serie} · nº {nota.numero}</p>
          <div className="my-2 border-t border-dashed border-[#D1D5DB]" />

          {/* Itens */}
          <div className="space-y-1">
            {itens.map((it) => (
              <div key={it.nItem} className="flex items-start justify-between gap-2">
                <span className="flex-1"><span className="text-[#6B7280]">{it.nItem}.</span> {it.nome} <span className="text-[#6B7280]">{it.quantidade}× {formatCurrency(it.valorUnitario)}</span></span>
                <span className="font-semibold">{formatCurrency(it.valorTotal)}</span>
              </div>
            ))}
            {itens.length === 0 && <p className="text-center text-[11px] text-[#6B7280]">Sem itens no documento.</p>}
          </div>

          <div className="my-2 border-t border-dashed border-[#D1D5DB]" />
          <div className="flex items-center justify-between text-[13px] font-semibold text-[#012E46]"><span>TOTAL</span><span>{formatCurrency(nota.valorTotal)}</span></div>
          <div className="flex items-center justify-between text-[11px] text-[#6B7280]"><span>Forma de pagamento</span><span>{doc?.pag?.forma || "Dinheiro"}</span></div>
          <div className="my-2 border-t border-dashed border-[#D1D5DB]" />

          {/* Chave + protocolo */}
          <p className="text-[10px] font-semibold uppercase text-[#6B7280]">Chave de acesso</p>
          <p className="break-all font-mono text-[11px] text-[#012E46]">{formatarChaveNfce(nota.chave)}</p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#6B7280]">
            <span>Protocolo {nota.protocolo || "—"}</span>
            <span className={`rounded-full px-2 py-0.5 font-semibold ${nota.status === "autorizada" ? "bg-[rgba(21,128,61,0.12)] text-[var(--pp-success-text)]" : "bg-[rgba(220,38,38,0.08)] text-[var(--pp-danger-text)]"}`}>{nota.status === "autorizada" ? "Autorizada (sim.)" : "Rejeitada"}</span>
          </div>
          {dataFmt && <p className="mt-0.5 text-[11px] text-[#6B7280]">Emitida em {dataFmt}</p>}

          {/* QR Code */}
          {qrImg && (
            <div className="mt-3 flex flex-col items-center">
              <img src={qrImg} alt="QR Code NFC-e (simulado)" className="h-40 w-40" />
              <p className="mt-1 text-center text-[10px] font-semibold text-[var(--pp-laranja)]">QR de simulação — não consultável na SEFAZ.</p>
            </div>
          )}
        </div>

      </div>
    </PainelDetalhe>
  );
}
