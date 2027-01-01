// QR Code do cardápio: a imagem e a folha com um cartão por mesa.
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";

export async function gerarQr(texto) {
  const QRCode = (await import("qrcode")).default;
  return QRCode.toDataURL(texto, { width: 520, margin: 1, color: { dark: "#0f172a", light: "#ffffff" } });
}

const html = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Abre a janela de impressão. Devolve false quando o navegador bloqueia. */
export function imprimirQrDasMesas({ mesas, qrPorMesa, nomeLoja }) {
  const janela = window.open("", "_blank", "width=820,height=900");
  if (!janela) return false;
  const cartoes = mesas.map((n) => `<div class="card"><p class="t">${html(nomeLoja)}</p><p class="m">Mesa ${html(n)}</p><div class="qr"><img src="${qrPorMesa[n] || ""}" /></div><p class="h">Aponte a câmera e faça seu pedido</p><p class="s">Peça e acompanhe pelo seu celular</p></div>`).join("");
  janela.document.write(`<!doctype html><html><head><meta charset="utf-8">${estiloFonteImpressao()}<title>QR Code das mesas</title>
<style>*{box-sizing:border-box;font-family:'Inter','Segoe UI',Arial,sans-serif}body{margin:0;padding:16px;color:#012E46}.grid{display:flex;flex-wrap:wrap;gap:14px;justify-content:center}.card{width:300px;border:1px solid #D3E0E7;border-radius:18px;padding:20px;text-align:center;page-break-inside:avoid}.card p{margin:0}.t{font-size:13px;font-weight:600;color:#5B6577}.m{margin-top:4px!important;font-size:26px;font-weight:700}.qr{width:230px;height:230px;margin:12px auto}.qr img{width:100%}.h{font-size:13px;font-weight:600}.s{margin-top:2px!important;font-size:12px;color:#5B6577}</style></head>
<body><div class="grid">${cartoes}</div><script>window.onload=function(){setTimeout(function(){window.print()},400)}</script></body></html>`);
  janela.document.close();
  return true;
}
