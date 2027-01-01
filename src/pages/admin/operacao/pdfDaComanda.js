// Documento A4 da comanda, com a marca e o QR de consulta pública. Abre a janela de impressão; a pessoa salva em PDF.
import { BRANCO_CSS, LARANJA, PETROLEO } from "../../../lib/estilosAdmin.js";
import { estiloFonteImpressao } from "../../../lib/fonteImpressao.js";
import { formatCurrency } from "../../../lib/formatCurrency.js";
import { comandaVisivel, rotuloComanda, rotuloMesa, rotuloNumeroPedidoDia } from "../../../lib/numeroPedido";
import { SITUACOES } from "./comandas.js";

function fmtHoraComanda(iso) {
  if (!iso) return "—";
  const d = new Date(iso); if (isNaN(d.getTime())) return "—";
  const hh = String(d.getHours()).padStart(2, "0"), mm = String(d.getMinutes()).padStart(2, "0");
  const hoje = d.toDateString() === new Date().toDateString();
  return hoje ? `Hoje, ${hh}:${mm}` : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}, ${hh}:${mm}`;
}
function fmtDuracaoComanda(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return `${String(h).padStart(2, "0")}h ${String(r).padStart(2, "0")}min`;
}
function temposEtapaComanda(g) {
  const ms = (iso) => (iso ? new Date(iso).getTime() : null);
  const iniMs = ms(g.iso);
  const prepISO = g.pedidos.map((o) => o.preparoEmISO).filter(Boolean).sort()[0] || null;
  const pronISO = g.pedidos.map((o) => o.prontoEmISO).filter(Boolean).sort()[0] || null;
  const prepMs = ms(prepISO), pronMs = ms(pronISO), fimMs = ms(g.ultima);
  const delta = (a, b) => (a != null && b != null && b >= a ? Math.round((b - a) / 60000) : null);
  const marcos = {
    prepISO, pronISO,
    recebidoPreparo: delta(iniMs, prepMs),
    preparoPronto: delta(prepMs, pronMs),
    prontoFim: delta(pronMs, fimMs),
  };
  return marcos;
}

/** Abre a comanda para imprimir ou salvar em PDF. `c`: montarComanda. `catDe`: nome do item → categoria. */
export async function abrirPdfDaComanda(c, { catDe = {}, prefixoLoja = "", origin = "" } = {}) {
  const g = {
    pedidos: [c.pedido], comanda: c.pedido.command, mesa: c.mesa, cliente: c.cliente, externo: c.externa, iso: c.desde, ultima: c.ultima, sit: c.sit, finalizado: c.encerrada,
    total: c.subtotal, taxa: c.taxa, totalComTaxa: c.total, itens: c.itens.reduce((a, i) => a + i.qtd, 0), mins: c.minutos || 0, duracao: c.minutos || 0, forma: c.forma,
  };
  const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  // Abre a janela AGORA (dentro do clique) para não cair no bloqueador de pop-up;
  // o QR é gerado logo depois, de forma assíncrona, antes de escrever o conteúdo.
  const j = window.open("", "_blank", "width=820,height=1040");
  if (!j) return false;
  const sit = { label: SITUACOES[g.sit][0] };
  const t = temposEtapaComanda(g);
  const taxaPDF = g.taxa || 0;
  const totalComTaxaPDF = g.totalComTaxa ?? (g.total + taxaPDF);
  const fin = g.sit === "finalizada" ? `Pago${g.forma ? ` · ${g.forma}` : ""}` : g.sit === "aguardando_pagamento" ? "Pagamento pendente" : g.sit === "cancelada" ? "Cancelada" : "Em aberto";
  const kpi = (l, v) => `<div class="kpi"><span class="kl">${l}</span><span class="kv">${v}</span></div>`;
  const etapa = (l, v) => (v == null ? "" : `<div class="et"><span class="el">${l}</span><span class="ev">${v} min</span></div>`);
  const passo = (l, iso) => (!iso ? "" : `<div class="ts"><span class="td"></span><span class="tl">${l}</span><span class="tv">${fmtHoraComanda(iso)}</span></div>`);

  // ── Mini-resumo: itens mais pedidos (por quantidade) e valor por categoria ──
  const porItem = {}, porCat = {};
  g.pedidos.forEach((o) => (o.items || []).forEach((it) => {
    const q = it.quantity || 0, v = (it.price || 0) * q;
    if (!porItem[it.name]) porItem[it.name] = { nome: it.name, qtd: 0, valor: 0 };
    porItem[it.name].qtd += q; porItem[it.name].valor += v;
    const categoria = catDe[it.name] || "Outros";
    if (!porCat[categoria]) porCat[categoria] = { nome: categoria, qtd: 0, valor: 0 };
    porCat[categoria].qtd += q; porCat[categoria].valor += v;
  }));
  const topItens = Object.values(porItem).sort((a, b) => b.qtd - a.qtd || b.valor - a.valor).slice(0, 6);
  const cats = Object.values(porCat).sort((a, b) => b.valor - a.valor).slice(0, 6);
  const maxQtd = Math.max(1, ...topItens.map((i) => i.qtd));
  const maxVal = Math.max(1, ...cats.map((c) => c.valor));
  const larguraBarra = (v, max) => Math.max(6, Math.round((v / max) * 100));
  const barItem = (i) => `<div class="rb"><div class="rbh"><span class="rbl">${esc(i.nome)}</span><span class="rbv">${i.qtd} un · ${formatCurrency(i.valor)}</span></div><div class="rbt"><div class="rbf rbf-o" style="width:${larguraBarra(i.qtd, maxQtd)}%"></div></div></div>`;
  const barCat = (c) => `<div class="rb"><div class="rbh"><span class="rbl">${esc(c.nome)}</span><span class="rbv">${formatCurrency(c.valor)} · ${c.qtd} un</span></div><div class="rbt"><div class="rbf rbf-p" style="width:${larguraBarra(c.valor, maxVal)}%"></div></div></div>`;
  const resumoHTML = topItens.length ? `<h3>Resumo da comanda</h3><div class="resumo">
      <div class="rcard"><h4>Itens mais pedidos</h4>${topItens.map(barItem).join("")}</div>
      <div class="rcard"><h4>Valor por categoria</h4>${cats.map(barCat).join("")}</div>
    </div>` : "";

  // ── QR Code de consulta pública por comanda (/cardapio?e=PREFIXO&c=COMANDA) ──
  let qrHTML = "";
  try {
    const pref = (prefixoLoja || String(g.comanda || "").split("-")[0] || "").toUpperCase();
    const base = origin || (typeof window !== "undefined" ? window.location.origin : "");
    if (comandaVisivel(g.comanda) && pref && base) {
      const url = `${base}/cardapio?e=${encodeURIComponent(pref)}&c=${encodeURIComponent(g.comanda)}&consulta=1`;
      const { default: QRCode } = await import("qrcode");
      const qrData = await QRCode.toDataURL(url, { width: 320, margin: 1, color: { dark: PETROLEO, light: "#ffffff" }, errorCorrectionLevel: "H" });
      qrHTML = `<div class="qr"><img src="${qrData}" alt="QR de consulta da comanda ${esc(g.comanda)}"/><span>Consultar comanda</span></div>`;
    }
  } catch { /* sem QR se a geração falhar — o documento continua válido */ }

  const pedidos = g.pedidos.map((o, idx) => `
    <div class="ped">
      <div class="ph"><b>${esc(rotuloNumeroPedidoDia(o) || `Pedido ${idx + 1}`)}</b><span>${fmtHoraComanda(o.createdAtISO)}</span></div>
      ${o.items.map((it) => `<div class="it"><span><b>${it.quantity}×</b> ${esc(it.name)}${it.observation ? ` <i>— ${esc(it.observation)}</i>` : ""}</span><span>${formatCurrency((it.price || 0) * (it.quantity || 0))}</span></div>`).join("")}
    </div>`).join("");
  const htmlDaComanda = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Comanda ${esc(comandaVisivel(g.comanda) || g.mesa || "")}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#2B2320; margin:0; }
    .top { display:flex; justify-content:space-between; align-items:flex-start; border-bottom:3px solid ${LARANJA}; padding-bottom:12px; }
    .brand { font-size:20px; font-weight:800; } .brand b{ color:${LARANJA}; }
    .brand .sub{ display:block; font-size:11px; font-weight:600; color:#8A7D73; margin-top:2px; }
    .cod { text-align:right; } .cod .c{ font-family:'Inter', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; font-size:16px; font-weight:800; }
    .badge{ display:inline-block; margin-top:4px; padding:3px 10px; border-radius:999px; font-size:11px; font-weight:800; border:1px solid ${PETROLEO}; color:${PETROLEO}; }
    .meta{ margin:10px 0 16px; font-size:12px; color:#8A7D73; }
    .kpis{ display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:16px; }
    .kpi{ border:1px solid #EAE0D6; border-radius:10px; padding:8px 10px; }
    .kl{ display:block; font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:#8A7D73; }
    .kv{ display:block; font-size:16px; font-weight:800; margin-top:2px; }
    h3{ font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:#8A7D73; margin:0 0 8px; }
    .resumo{ display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:16px; }
    .rcard{ border:1px solid #EAE0D6; border-radius:10px; padding:10px 12px; }
    .rcard h4{ font-size:10px; text-transform:uppercase; letter-spacing:.06em; color:#8A7D73; margin:0 0 8px; font-weight:800; }
    .rb{ margin-bottom:7px; } .rb:last-child{ margin-bottom:0; }
    .rbh{ display:flex; justify-content:space-between; gap:10px; font-size:11px; margin-bottom:3px; }
    .rbl{ font-weight:700; color:#2B2320; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .rbv{ color:#8A7D73; white-space:nowrap; font-weight:700; }
    .rbt{ height:7px; border-radius:999px; background:#F1E9E0; overflow:hidden; }
    .rbf{ height:100%; border-radius:999px; } .rbf-o{ background:${LARANJA}; } .rbf-p{ background:${PETROLEO}; }
    .qr{ margin-top:10px; display:flex; flex-direction:column; align-items:flex-end; }
    .qr img{ width:88px; height:88px; border:1px solid #EAE0D6; border-radius:8px; padding:3px; background:#fff; }
    .qr span{ font-size:8.5px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:#8A7D73; margin-top:3px; }
    .etapas{ display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px; }
    .et{ border:1px solid #EAE0D6; border-left:3px solid ${PETROLEO}; border-radius:8px; padding:6px 10px; }
    .el{ font-size:11px; font-weight:700; color:#2B2320; } .ev{ display:block; font-size:14px; font-weight:800; color:${PETROLEO}; }
    .tl-wrap{ display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px; }
    .ts{ display:flex; align-items:center; gap:6px; border:1px solid #EAE0D6; border-radius:8px; padding:5px 10px; font-size:12px; }
    .td{ width:8px; height:8px; border-radius:50%; background:${LARANJA}; display:inline-block; } .tv{ color:#8A7D73; }
    .fin{ display:flex; justify-content:space-between; align-items:center; border:1px solid #EAE0D6; background:${BRANCO_CSS}; border-radius:10px; padding:10px 12px; margin-bottom:16px; }
    .fin .fl{ font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:#8A7D73; } .fin .fs{ font-weight:700; } .fin .ft{ font-size:20px; font-weight:800; }
    .ped{ border:1px solid #EAE0D6; border-radius:10px; padding:10px; margin-bottom:8px; }
    .ph{ display:flex; justify-content:space-between; font-size:12px; margin-bottom:6px; color:#2B2320; } .ph span{ color:#8A7D73; }
    .it{ display:flex; justify-content:space-between; gap:12px; font-size:13px; padding:2px 0; } .it i{ color:#8A7D73; font-style:italic; }
    .foot{ margin-top:18px; border-top:1px solid #EAE0D6; padding-top:8px; font-size:10px; color:#8A7D73; text-align:center; }
  </style></head><body>
    <div class="top">
      <div class="brand">PEDIDO <b>PRIME</b><span class="sub">Controle de Comandas · Relatório da comanda</span></div>
      <div class="cod"><div class="c">${esc(comandaVisivel(g.comanda) ? rotuloComanda(g.comanda) : rotuloMesa(`Mesa ${g.mesa || "—"}`))}</div><span class="badge">${sit.label}</span>${qrHTML}</div>
    </div>
    <div class="meta">${esc(g.mesa || "Externo")}${g.cliente ? ` · ${esc(g.cliente)}` : ""} · ${g.externo ? "Externo" : "Atendimento local"} — aberta em ${fmtHoraComanda(g.iso)}</div>
    <div class="kpis">
      ${kpi("Pedidos", g.pedidos.length)}${kpi("Itens", g.itens)}${kpi("Subtotal", formatCurrency(g.total))}
      ${kpi("Taxa de serviço", formatCurrency(taxaPDF))}${kpi("Total c/ taxa", formatCurrency(totalComTaxaPDF))}${kpi(g.finalizado ? "Duração total" : "Aberta há", fmtDuracaoComanda(g.finalizado ? g.duracao : g.mins))}
    </div>
    ${resumoHTML}
    ${(t.recebidoPreparo != null || t.preparoPronto != null || t.prontoFim != null) ? `<h3>Tempo de preparo por etapa</h3><div class="etapas">${etapa("Recebido → Preparo", t.recebidoPreparo)}${etapa("Preparo → Pronto", t.preparoPronto)}${etapa("Pronto → Finalização", t.prontoFim)}</div>` : ""}
    <h3>Linha do tempo</h3><div class="tl-wrap">${passo("Abertura", g.iso)}${passo("Início do preparo", t.prepISO)}${passo("Pronto", t.pronISO)}${passo("Última movimentação", g.ultima)}</div>
    <div class="fin"><div><div class="fl">Financeiro</div><div class="fs">${fin}${taxaPDF > 0 ? ` · Subtotal ${formatCurrency(g.total)} + Taxa ${formatCurrency(taxaPDF)}` : ""}</div></div><div class="ft">${formatCurrency(totalComTaxaPDF)}</div></div>
    <h3>Pedidos e itens</h3>${pedidos}
    <div class="foot">Gerado por Pedido Prime em ${new Date().toLocaleString("pt-BR")}</div>
    <script>window.onload=function(){window.print();}</script>
  </body></html>`;
  const documentoDaJanela = j.document;
  documentoDaJanela.write(htmlDaComanda);
  documentoDaJanela.close();
  return true;
}
