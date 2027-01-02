import { ImagePlus, Printer, User } from "lucide-react";
import { useEffect, useState } from "react";
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";
import { gerarLoginQRTexto } from "../../../lib/loginQr";
import { PrimeButton, PrimeModal } from "../../Prime.jsx";

// Cartão de QR de login (gerar / imprimir), aberto em Usuário × Acesso.
// O que foi digitado entra na janela de impressão como texto, nunca como HTML.
const LINHA_DA_URL = "flex gap-2";
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export default function QRLoginCardModal({ usuario, nomeEmpresa, onFechar }) {
  const [qrUrl, setQrUrl]   = useState("");
  const [imgUrl, setImgUrl] = useState("");   // imagem opcional (data URL ou link)
  const [erroImg, setErroImg] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const payload = gerarLoginQRTexto(usuario);

  // Gera o QR (data URL) a partir do payload de login
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const QRCode = (await import("qrcode")).default;
        const url = await QRCode.toDataURL(payload, { width: 520, margin: 1, errorCorrectionLevel: "M", color: { dark: "#0f172a", light: "#ffffff" } });
        if (vivo) setQrUrl(url);
      } catch { /* ignora */ }
    })();
    return () => { vivo = false; };
  }, [payload]);

  // Upload de imagem local (PNG/JPEG, máx. 2MB) → data URL
  function aoEscolherArquivo(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setErroImg("");
    const tiposOk = ["image/png", "image/jpeg"];
    if (!tiposOk.includes(f.type)) { setErroImg("Use uma imagem PNG ou JPEG."); return; }
    if (f.size > 2 * 1024 * 1024) { setErroImg("A imagem deve ter no máximo 2 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => setImgUrl(String(reader.result || ""));
    reader.readAsDataURL(f);
  }
  function aplicarUrl() {
    const u = urlInput.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) { setErroImg("Informe uma URL http(s) válida."); return; }
    setErroImg(""); setImgUrl(u);
  }

  function imprimir() {
    const w = window.open("", "_blank", "width=420,height=640");
    if (!w) return;
    const imgHtml = imgUrl ? `<img src="${esc(imgUrl)}" alt="" style="width:84px;height:84px;border-radius:18px;object-fit:cover;border:1px solid #e2e8f0" />` : "";
    w.document.write(`<!doctype html><html><head><meta charset="utf-8">${estiloFonteImpressao()}<title>QR de login — ${esc(usuario.name)}</title>
      <style>
        *{box-sizing:border-box;font-family: 'Inter', 'Segoe UI', Arial, sans-serif}
        body{margin:0;padding:24px;color:#0f172a;display:flex;justify-content:center}
        .card{width:340px;border:1px solid #e2e8f0;border-radius:22px;padding:24px;text-align:center}
        .top{display:flex;align-items:center;gap:12px;justify-content:center;margin-bottom:14px}
        .nome{font-size:20px;font-weight:800;margin:0}
        .sub{margin:2px 0 0;color:#475569;font-size:13px;font-weight:700}
        .qr{margin:14px auto 6px;width:240px;height:240px}
        .qr img{width:100%;height:100%}
        .rodape{margin-top:8px;color:#667085;font-size:11px;font-weight:700}
        .marca{margin-top:4px;color:#94a3b8;font-size:10px}
      </style></head><body>
      <div class="card">
        <div class="top">${imgHtml}<div style="text-align:left">
          <p class="nome">${esc(usuario.name)}</p>
          <p class="sub">${esc(nomeEmpresa)}</p>
          <p class="sub" style="color:#012E46">${esc(usuario.role || "—")}</p>
        </div></div>
        <div class="qr"><img src="${qrUrl}" alt="QR de login" /></div>
        <p class="sub" style="margin-top:6px">Usuário: <b>${esc(usuario.usuario || "—")}</b></p>
        <p class="rodape">Na tela de login, toque em "Entrar com QR Code" e depois digite a senha.</p>
        <p class="marca">Pedido Prime • Acesso por QR</p>
      </div>
      <script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
      </body></html>`);
    w.document.close();
  }

  return (
    <PrimeModal titulo="QR de login" onFechar={onFechar} maxWidth="max-w-md"
      footer={<>
        <PrimeButton variante="ghost" onClick={onFechar}>Fechar</PrimeButton>
        <PrimeButton onClick={imprimir} disabled={!qrUrl}><Printer className="h-4 w-4" aria-hidden="true" /> Imprimir QR de login</PrimeButton>
      </>}>
        <div className="space-y-4">
          {/* Cartão de visualização */}
          <div className="rounded-xl border border-[var(--pp-border)] bg-white p-5 text-center text-[var(--pp-text)]">
            <div className="flex items-center justify-center gap-3">
              {imgUrl
                ? <img src={imgUrl} alt="" className="h-16 w-16 rounded-xl object-cover border border-[var(--pp-border)]" />
                : <span className="flex h-16 w-16 items-center justify-center rounded-xl bg-[rgba(1,46,70,0.06)] text-[#012E46]"><User className="h-7 w-7" aria-hidden="true" /></span>}
              <div className="text-left">
                <p className="text-lg font-semibold leading-tight">{usuario.name}</p>
                <p className="text-xs font-semibold text-[var(--pp-text-muted)]">{nomeEmpresa}</p>
                <p className="text-xs font-semibold text-[#012E46]">{usuario.role || "—"}</p>
              </div>
            </div>
            <div className="mx-auto mt-4 h-48 w-48">
              {qrUrl ? <img src={qrUrl} alt="QR de login" className="h-full w-full" /> : <div className="flex h-full w-full items-center justify-center text-xs text-[var(--pp-text-muted)]">gerando QR…</div>}
            </div>
            <p className="mt-2 text-xs font-semibold text-[var(--pp-text-muted)]">Login rápido • aponte na tela de login</p>
          </div>

          {/* Imagem opcional (URL ou arquivo PNG/JPEG ≤ 2MB) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-[var(--pp-text-muted)]">Imagem (opcional) — PNG/JPEG, máx. 2 MB</p>
            <div className={LINHA_DA_URL}>
              <input aria-label="Endereço da imagem (URL)" value={urlInput} onChange={(e) => setUrlInput(e.target.value)} placeholder="Cole uma URL https://…"
                className="w-full rounded-xl border border-[var(--pp-border)] bg-white px-3 py-2.5 text-xs text-[var(--pp-text)] outline-none focus:border-[#012E46] placeholder:text-[var(--pp-text-muted)]" />
              <PrimeButton onClick={aplicarUrl} variante="ghost" className="shrink-0">Usar</PrimeButton>
            </div>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#012E46]/25 bg-[rgba(1,46,70,0.06)] px-3 py-2.5 text-xs font-semibold text-[#012E46] hover:bg-[rgba(1,46,70,0.1)] transition">
              <ImagePlus className="h-4 w-4" aria-hidden="true" /> Escolher arquivo do dispositivo
              <input type="file" accept="image/png,image/jpeg" onChange={aoEscolherArquivo} className="hidden" />
            </label>
            {imgUrl && <PrimeButton onClick={() => { setImgUrl(""); setUrlInput(""); }} variante="danger">Remover imagem</PrimeButton>}
            {erroImg && <p className="text-xs font-semibold text-[var(--pp-danger)]">{erroImg}</p>}
          </div>
        </div>
    </PrimeModal>
  );
}
