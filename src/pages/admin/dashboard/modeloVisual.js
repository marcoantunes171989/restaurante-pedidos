// Transforma os números do período ("d") nos textos, larguras e cores que a tela desenha.
// Função pura: não busca dados nem guarda estado.
const N = "#012E46", L = "#F38525", A = "#2A6F92", C = "#89B4CA", R = "#C81E4A", G = "#2F9E52", ROSA = "#E8A0B0";
const RAMPA = [[233, 240, 244], [181, 206, 219], [110, 159, 184], [42, 111, 146], [1, 46, 70]];
export const COR_CANAL = { "Mesa / QR Code": N, "Balcão": C, "Externo / Delivery": L, WhatsApp: A };
const SEM_DADOS = "Sem dados no período.";

const int = (v) => Math.round(v).toLocaleString("pt-BR");
const rs = (v) => (v < 0 ? "−" : "") + "R$ " + int(Math.abs(v));
const mil = (v) => (Math.abs(v) >= 1000 ? (v / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " mil" : int(v));
const eixo = (v) => (v >= 1000 ? (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));
const pc = (v) => v.toFixed(2) + "%";
const dec = (v) => v.toFixed(1).replace(".", ",") + "%";
const soma = (a) => a.reduce((s, x) => s + x, 0);
const maior = (a) => Math.max(0, ...a);
const parte = (v, m) => (m > 0 ? (v / m) * 100 : 0);

function redondo(v, passos) {
  if (!(v > 0)) return passos[0];
  const base = 10 ** Math.floor(Math.log10(v));
  return (passos.find((p) => p * base >= v) ?? 10) * base;
}
const topoDoEixo = (v) => redondo(v, [1, 1.2, 1.6, 2, 2.4, 3, 4, 6, 8, 10]);
const topoDaSerie = (v) => redondo((v * 1.05) / 4, [1, 2, 2.5, 5, 10]) * 4;

function corDoCalor(t) {
  const k = Math.min(3, Math.floor(t * 4)), f = t * 4 - k;
  return "rgb(" + RAMPA[k].map((a, i) => Math.round(a + (RAMPA[k + 1][i] - a) * f)).join(",") + ")";
}
function arcos(fatias) {
  const total = soma(fatias.map((f) => f.valor));
  let ini = 0;
  return fatias.filter((f) => f.valor > 0).map((f) => {
    const p = parte(f.valor, total), vao = p < 100 ? 0.7 : 0, traco = Math.max(p - vao, 0.3);
    const arco = { cor: f.cor, traco: traco.toFixed(2) + " " + (100 - traco).toFixed(2), desl: (-ini).toFixed(2) };
    ini += p;
    return arco;
  });
}

/**
 * @param d dados do período (formato na seção 6 do guia); bloco ausente = null
 * @param ui { tip, hi, sobre(e, titulo, valor, indice), sair, irPara, periodos }
 */
export function montarVisual(d, ui) {
  const over = (t, v, i = -1) => (e) => ui.sobre(e, t, v, i);
  const vazio = {};
  const bloco = (chave, ok, texto = SEM_DADOS) => { if (!ok) vazio[chave] = d.avisos?.[chave] || texto; return ok; };
  const T = d.faturamento || 0;

  // ── Visão geral ──
  const pts = d.serie || [], n = Math.max(pts.length, 1);
  bloco("serie", pts.length > 0 && T > 0);
  const temAnt = pts.some((p) => p.anterior != null);
  const teto = topoDaSerie(maior(pts.flatMap((p) => [p.valor, p.anterior || 0])));
  const X = (i) => ((i + 0.5) / n) * 1000, Y = (v) => 248 * (1 - v / teto);
  const cam = (k) => pts.map((p, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(p[k] || 0).toFixed(1)).join(" ") || "M0 248";
  const linha = cam("valor");
  const ip = pts.reduce((m, p, i) => (p.valor > pts[m].valor ? i : m), 0);
  const passo = Math.ceil(n / 8);
  const cresc = d.faturamentoAnterior > 0 ? (T / d.faturamentoAnterior - 1) * 100 : null;
  bloco("meta", d.meta > 0, "Meta não cadastrada.");
  const mp = d.meta > 0 ? (T / d.meta) * 100 : 0;

  // ── Gerencial ──
  const hs = d.horas || [], hm = maior(hs.map((x) => x.valor));
  bloco("horas", hm > 0);
  const horas = hs.map((x, i) => ({ l: hs.length > 16 && i % 2 ? "" : x.rotulo, h: pc(parte(x.valor, hm) * 0.88), cor: x.valor === hm ? L : N, topo: x.valor === hm ? rs(x.valor) : "", over: over(x.rotulo + " · média por dia", rs(x.valor)) }));
  const cs = (d.canais || []).map((x) => ({ ...x, cor: COR_CANAL[x.rotulo] || "#9CA3AF" })), ct = soma(cs.map((x) => x.valor));
  bloco("canais", ct > 0);
  const kd = d.preparo || [], km = maior(kd.flatMap((x) => [x.min, x.meta || 0])) * 1.2;
  bloco("preparo", kd.length > 0);
  const mapa = d.calor || { horas: [], linhas: [] }, cm = maior(mapa.linhas.flatMap((r) => r.valores));
  bloco("calor", cm > 0);
  const tops = d.produtos || [], tm = maior(tops.map((x) => x.qtd));
  bloco("produtos", tm > 0);
  const mx = d.matriz?.itens || [];
  bloco("matriz", mx.length > 1, "Cadastre o custo dos produtos para ver a margem.");
  const qs = mx.map((x) => x.qtd), ms = mx.map((x) => x.margem);
  const escala = (v, lista, a, b) => { const lo = Math.min(...lista), hi = Math.max(...lista); return hi > lo ? a + ((v - lo) / (hi - lo)) * (b - a) : (a + b) / 2; };
  const mX = (v) => escala(v, qs, 14.6, 86.2), mY = (v) => escala(v, ms, 13.3, 80);
  const dentro = (v) => Math.min(100, Math.max(0, v));
  const pilha = (a, k1, k2, topo, dica) => {
    const m = maior(a.map((x) => x[k1] + x[k2]));
    return a.map((x) => ({ l: x.rotulo, t: topo(x[k1] + x[k2]), n: pc(parte(x[k1], m) * 0.86), r: pc(parte(x[k2], m) * 0.86), over: over(x.dica || x.rotulo, dica(x)) }));
  };
  const cl = d.clientes || [];
  bloco("clientes", cl.some((x) => x.novos + x.recorrentes > 0));
  const lista = (a, k, f) => { const m = maior(a.map((x) => x[k])); return a.map((x) => ({ l: x.rotulo, p: f(x[k]), w: pc(parte(x[k], m)), over: over(x.rotulo, f(x[k])) })); };
  bloco("cancelamentos", (d.cancelamentos || []).length > 0, "Nenhum cancelamento no período.");

  // ── Financeiro ──
  const r = d.resultado;
  bloco("resultado", !!r && r.receita > 0);
  const et = [];
  if (r) {
    let saldo = r.receita;
    et.push(["Receita", 0, r.receita, N, r.receita]);
    for (const [l, v] of [["Produtos", r.produtos], ["Impostos", r.impostos], ["Taxas", r.taxas], ["Despesas", r.despesas]]) {
      if (v == null) continue;
      et.push([l, Math.max(saldo - v, 0), Math.max(Math.min(v, saldo), 0), ROSA, -v]);
      saldo -= v;
    }
    et.push([saldo < 0 ? "Prejuízo" : "Lucro", 0, Math.min(Math.abs(saldo), r.receita), saldo < 0 ? R : G, saldo]);
  }
  const dre = et.map(([l, b, h, cor, v]) => ({ l, cor, b: pc(parte(b, r.receita) * 0.9), h: pc(parte(h, r.receita) * 0.9), t: pc(parte(b + h, r.receita) * 0.9), v: (v < 0 ? "−" : "") + mil(Math.abs(v)) }));
  bloco("despesas", (d.despesas || []).length > 0);
  const pares = (a, k1, k2, n1, n2) => {
    const m = topoDoEixo(maior(a.flatMap((x) => [x[k1], x[k2]])));
    return [a.map((x) => ({ l: x.rotulo, a: pc(parte(x[k1], m)), b: pc(parte(x[k2], m)), over: over(x.rotulo, n1 + " " + rs(x[k1]) + " · " + n2 + " " + rs(x[k2])) })),
      [[m, 0], [m / 2, 50], [0, 100]].map(([v, y]) => ({ l: eixo(v), y: y + "%" }))];
  };
  bloco("fluxo", (d.fluxo || []).some((x) => x.entradas + x.saidas > 0));
  bloco("contas", (d.contas || []).some((x) => x.receber + x.pagar > 0), "Nenhuma conta pendente.");
  const [fluxo, fluxoY] = pares(d.fluxo || [], "entradas", "saidas", "Entradas", "Saídas");
  const [contas, contasY] = pares(d.contas || [], "receber", "pagar", "Receber", "Pagar");
  const pg = d.pagamentos || [], pt = soma(pg.map((x) => x.valor)), pm = maior(pg.map((x) => x.valor));
  bloco("pagamentos", pt > 0);

  // ── Fiscal ──
  const nd = d.notasDia || [], nm = maior(nd.map((x) => x.nfce + x.nfe));
  bloco("notasDia", nm > 0, "Nenhuma nota no período.");
  const in1 = nd.findIndex((x) => x.nfce + x.nfe === nm);
  const nt = d.notas || { autorizadas: 0, emitidas: 0 }, ap = parte(nt.autorizadas, nt.emitidas);
  bloco("notas", nt.emitidas > 0, "Nenhuma nota no período.");
  const cb = d.cobertura || { nfce: 0, nfe: 0, total: 0 };
  const cbf = [["NFC-e", cb.nfce, N], ["NF-e", cb.nfe, A], ["Sem nota", Math.max(cb.total - cb.nfce - cb.nfe, 0), L]].map(([rotulo, valor, cor]) => ({ rotulo, valor, cor }));
  const cbt = soma(cbf.map((x) => x.valor));
  bloco("cobertura", cb.total > 0);
  bloco("tributos", (d.tributos || []).some((x) => x.estaduais + x.federais > 0));
  bloco("pendencias", (d.pendencias || []).some((x) => x.qtd > 0), "Nenhuma nota a resolver.");

  const tip = ui.tip;
  return {
    vazio, periodos: ui.periodos.map((p) => ({ l: p.rotulo, on: p.ativo, bg: p.ativo ? "#fff" : "transparent", fg: p.ativo ? N : "#fff", pick: p.escolher })),
    subtitulo: [d.loja, d.intervalo, d.atualizado].filter(Boolean).join(" · "), rodape: d.rodape, irPara: ui.irPara, sair: ui.sair,
    tituloSerie: "Faturamento por " + (d.granularidade || "dia"), tituloNotas: "Notas emitidas por " + (d.granularidade || "dia"),
    total: rs(T), totalCurto: rs(T), cresc: cresc == null ? "" : (cresc < 0 ? "↓ " : "↑ ") + dec(Math.abs(cresc)), crescCor: cresc < 0 ? R : "#1F7A3D",
    yt: [4, 3, 2, 1, 0].map((k) => ({ l: eixo((teto * k) / 4), y: pc((1 - k / 4) * 100) })),
    linha, linhaAnt: temAnt ? cam("anterior") : "M0 0", area: linha + " L" + X(n - 1).toFixed(1) + " 248 L" + X(0).toFixed(1) + " 248 Z",
    pico: { x: pc(X(ip) / 10), y: pc(Y(pts[ip]?.valor || 0) / 2.48), l: rs(pts[ip]?.valor || 0), dx: ip > n * 0.85 ? "-85%" : ip < n * 0.1 ? "-15%" : "-50%" },
    faixas: pts.map((p, i) => ({ x: pc((i / n) * 100), w: pc(100 / n), cor: ui.hi === i ? "#8494A1" : "transparent", over: over((p.dica || p.rotulo) + (p.anterior != null ? " · anterior " + rs(p.anterior) : ""), rs(p.valor), i) })),
    xt: pts.map((p, i) => ({ x: pc(X(i) / 10), l: p.rotulo, i })).filter((t) => t.i % passo === 0),
    meta: rs(d.meta || 0), metaPct: Math.round(mp) + "%", metaDash: Math.min(100, mp).toFixed(1) + " 200", metaAria: Math.round(mp) + "% da meta do período",
    horas, pedidos: int(d.qtdPagos || 0), arcosCanais: arcos(cs), canais: cs.map((x) => ({ l: x.rotulo, p: Math.round(parte(x.valor, ct)) + "%", cor: x.cor })),
    kds: kd.map((x) => ({ l: x.rotulo, v: Math.round(x.min) + " min", w: pc(parte(x.min, km)), m: x.meta ? pc(parte(x.meta, km)) : "-9999px", cor: x.meta && x.min > x.meta ? L : N })),
    colunasCalor: "38px repeat(" + Math.max(mapa.horas.length, 1) + ", minmax(0, 1fr))", calorHoras: mapa.horas.map((h, i) => ({ l: mapa.horas.length > 16 && i % 2 ? "" : h })),
    heat: mapa.linhas.map((q) => ({ d: q.dia, cells: q.valores.map((x, h) => ({ cor: corDoCalor(cm ? x / cm : 0), over: over(q.dia + " · " + mapa.horas[h], int(x) + " pedidos em média") })) })),
    top: tops.map((x, i) => ({ l: x.rotulo, q: int(x.qtd), w: pc(parte(x.qtd, tm)), cor: i ? N : L, over: over(x.rotulo, int(x.qtd) + " unidades") })),
    corteX: pc(mx.length ? dentro(mX(d.matriz.corteQtd)) : 50), corteY: pc(mx.length ? dentro(mY(d.matriz.corteMargem)) : 50),
    matriz: mx.map((x, i) => ({ n: i + 1, l: x.rotulo, x: pc(mX(x.qtd)), y: pc(mY(x.margem)), cor: x.qtd > d.matriz.corteQtd && x.margem > d.matriz.corteMargem ? L : N, over: over(x.rotulo + " · " + int(x.qtd) + " un.", "Margem " + Math.round(x.margem) + "%") })),
    cli: pilha(cl, "novos", "recorrentes", int, (x) => x.novos + " novos · " + x.recorrentes + " recorrentes"),
    cancel: lista(d.cancelamentos || [], "qtd", int), dre, desp: lista(d.despesas || [], "valor", rs), fluxo, fluxoY, contas, contasY,
    pagos: pg.map((x) => ({ l: x.rotulo, p: Math.round(parte(x.valor, pt)) + "%", w: pc(parte(x.valor, pm)), over: over(x.rotulo, rs(x.valor)) })),
    docGap: n > 16 ? "4px" : "12px",
    docs: nd.map((x, i) => ({ t: i === in1 ? int(nm) : "", n: pc(parte(x.nfe, nm) * 0.86), r: pc(parte(x.nfce, nm) * 0.86), over: over(x.rotulo, x.nfce + " NFC-e · " + x.nfe + " NF-e") })),
    autN: int(nt.autorizadas), emiN: int(nt.emitidas), autPct: dec(ap), autDash: ap.toFixed(1) + " 200", autAria: dec(ap) + " das notas autorizadas",
    arcosNotas: arcos(cbf), cobertura: cbf.map((x) => ({ l: x.rotulo, p: Math.round(parte(x.valor, cbt)) + "%", cor: x.cor })), comNota: Math.round(parte(cb.nfce + cb.nfe, cbt)) + "%",
    trib: pilha(d.tributos || [], "estaduais", "federais", (v) => mil(v).replace(" mil", "k"), (x) => "Estaduais " + rs(x.estaduais) + " · Federais " + rs(x.federais)),
    resolver: lista(d.pendencias || [], "qtd", int),
    temTip: !!tip, tx: (tip?.x || 0) + "px", ty: (tip ? tip.y - 14 : 0) + "px", tt: tip?.t || "", tv: tip?.v || "",
    tdx: tip && tip.x < 130 ? "0" : tip && typeof window !== "undefined" && tip.x > window.innerWidth - 130 ? "-100%" : "-50%",
  };
}
