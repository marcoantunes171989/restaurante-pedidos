import { useEffect, useState } from "react";
import { FilterChip, PrimeButton } from "../../components/Prime";
import { formatarNumeroWhats } from "../../lib/whatsappAutomatico";
import { CANAIS_LINK, linkDeVendas, textoDoLink } from "../../../supabase/functions/whatsapp-evolution/linkVendas.js";

// Link e QR Code de vendas: quem escreve por ele entra no funil e o robô responde na hora.
const qrDe = (link, width) => import("qrcode").then((m) => (m.default || m).toDataURL(link, { margin: 2, width, errorCorrectionLevel: "M", color: { dark: "#012E46", light: "#FFFFFF" } }));

export default function LinkVendasFunil({ numero, roboLigado }) {
  const [canal, setCanal] = useState(CANAIS_LINK[0]);
  const [qr, setQr] = useState({ link: "", imagem: "" });
  const [aviso, setAviso] = useState("");
  const link = linkDeVendas(numero, canal);
  useEffect(() => {
    if (!link) return undefined;
    let vivo = true;
    qrDe(link, 320).then((imagem) => { if (vivo) setQr({ link, imagem }); }).catch(() => {});
    return () => { vivo = false; };
  }, [link]);
  const imagem = qr.link === link ? qr.imagem : "";
  const copiar = () => Promise.resolve(navigator.clipboard?.writeText(link)).then(() => setAviso("Link copiado.")).catch(() => setAviso("Não foi possível copiar. Selecione o link e copie."));
  const baixar = async () => {
    try {
      const a = document.createElement("a");
      a.href = await qrDe(link, 1200);
      a.download = `qrcode-pedido-prime-${canal.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "-")}.png`;
      a.click();
      setAviso("QR Code baixado.");
    } catch { setAviso("Não foi possível gerar o QR Code."); }
  };
  return (
    <section aria-label="Link e QR Code de vendas" className="flex flex-col gap-3 rounded-xl border border-[var(--pp-border)] bg-white p-4">
      <div>
        <h3 className="font-semibold text-[var(--pp-text)]">Link e QR Code de vendas</h3>
        <p className="text-xs text-[var(--pp-text-muted)]">Quem escreve por aqui entra direto no funil, e o robô responde na hora. Escolha onde vai divulgar para saber de onde veio cada cliente.</p>
      </div>
      {!link ? <p role="status" className="text-xs font-semibold text-[#8A5200]">Conecte o WhatsApp em WhatsApp → Configurações para gerar o link.</p> : (
        <>
          {!roboLigado && <p role="status" className="text-xs font-semibold text-[#8A5200]">Ligue o robô do funil: desligado, quem usar o link cai no atendimento da loja.</p>}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Onde vai divulgar">
            {CANAIS_LINK.map((c) => <FilterChip key={c} size="sm" selected={canal === c} label={c} onClick={() => { setCanal(c); setAviso(""); }} />)}
          </div>
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="h-40 w-40 shrink-0 overflow-hidden rounded-xl border border-[var(--pp-border)]">{imagem && <img src={imagem} alt={`QR Code de vendas para ${canal}`} className="h-full w-full" />}</div>
            <div className="flex min-w-0 max-w-full flex-1 flex-col gap-2">
              <p className="text-xs text-[var(--pp-text-muted)]">WhatsApp {formatarNumeroWhats(numero)}. A pessoa envia: <strong className="text-[var(--pp-text)]">{textoDoLink(canal)}</strong></p>
              <p data-testid="link-vendas" className="select-all break-all rounded-xl bg-[rgba(1,46,70,0.06)] px-3 py-2 text-[13px] text-[var(--pp-text-body)]">{link}</p>
              <div className="flex flex-wrap gap-2"><PrimeButton onClick={copiar}>Copiar link</PrimeButton><PrimeButton variante="ghost" onClick={baixar}>Baixar QR Code</PrimeButton></div>
              <p aria-live="polite" className="min-h-[1rem] text-xs font-semibold text-[var(--pp-success)]">{aviso}</p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
