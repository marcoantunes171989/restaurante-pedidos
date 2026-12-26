// Cálculos do relatório de permanência: tempo que cada atendimento (comanda
// ou mesa) ficou aberto até o pagamento, médias, giro, horários de pico e
// o histórico do cliente. Só usa os pedidos já carregados.
import { agruparVisitas, canalDoPedido, chaveDia, intervaloPeriodo, mediana } from "../../lib/relatorios/analiseVendas.js";
import { estiloFonteImpressao } from "../../lib/fonteImpressao.js";
import { itemCombinaBusca } from "../../lib/buscaPedido";
import { chaveDoCliente, nomeDoCliente } from "../../lib/chaveDoCliente.js";
import { comandaVisivel } from "../../lib/numeroPedido.js";
import { LARANJA, PETROLEO } from "../../lib/estilosAdmin.js";
import { formatarDuracaoMin } from "../../lib/duracaoMin.js";
import { formatCurrency } from "../../lib/formatCurrency.js";
import { escHtml } from "../../lib/relatorios/exportacao.js";
import { totalComTaxa } from "../pedidoUtil";
import { ESTOQUE_STATUS } from "./coresDosEmblemas.js";
import { minutosEntreISO } from "./tempoEContato.js";

export const media = (valores) => (valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null);
const mediaOuZero = (valores) => media(valores) ?? 0;
const dataHoraCurta = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export { dataHoraCurta };

export const FAIXAS_DE_PERMANENCIA = [
  { rotulo: "Até 30 min", min: 0, max: 30, cor: "#2F9E52" },
  { rotulo: "31–60 min", min: 31, max: 60, cor: PETROLEO },
  { rotulo: "61–90 min", min: 61, max: 90, cor: "#5591B0" },
  { rotulo: "91–120 min", min: 91, max: 120, cor: LARANJA },
  { rotulo: "Acima de 120 min", min: 121, max: Infinity, cor: "#C81E4A" },
];

export function faixaDaPermanencia(minutos) {
  const faixa = FAIXAS_DE_PERMANENCIA.find((f) => minutos >= f.min && minutos <= f.max);
  return faixa ? faixa.rotulo : "—";
}

// Normal até a média, atenção acima dela e crítico acima do dobro.
export function situacaoDaPermanencia(minutos, mediaGeral) {
  if (mediaGeral <= 0) return "normal";
  if (minutos > mediaGeral * 2) return "critico";
  if (minutos > mediaGeral) return "atencao";
  return "normal";
}

export const variacaoSobre = (valor, referencia) => (referencia > 0 ? ((valor - referencia) / referencia) * 100 : null);

// Uma linha por atendimento: a comanda reutilizada depois do pagamento abre outra.
export function atendimentosDoPeriodo(pedidos) {
  const base = agruparVisitas(pedidos).map((c) => {
    const valor = c.pedidos.reduce((s, o) => s + totalComTaxa(o), 0);
    const prontos = c.pedidos.map((o) => o.prontoEmISO).filter(Boolean).sort();
    return {
      ...c,
      dia: new Date(c.inicio).toLocaleDateString("pt-BR", { weekday: "long" }),
      horaIni: new Date(c.inicio).getHours(),
      valor,
      itens: c.pedidos.reduce((s, o) => s + o.items.reduce((x, it) => x + it.quantity, 0), 0),
      ticketMedio: c.pedidos.length ? valor / c.pedidos.length : 0,
      tempoAtePagamento: prontos.length ? minutosEntreISO(prontos[prontos.length - 1], c.fim) : null,
      canal: canalDoPedido(c.pedidos[0]),
      formaPagamento: c.pedidos.find((o) => o.pagamentoForma)?.pagamentoForma || null,
    };
  });
  const mediaGeral = mediaOuZero(base.map((c) => c.minutos));
  const lista = base.map((c) => ({ ...c, status: situacaoDaPermanencia(c.minutos, mediaGeral), variacaoMedia: variacaoSobre(c.minutos, mediaGeral) }));
  return { lista, mediaGeral };
}

export function mediaDePreparoDosPedidos(pedidos) {
  return media(pedidos.filter((o) => o.preparoEmISO && o.prontoEmISO).map((o) => minutosEntreISO(o.preparoEmISO, o.prontoEmISO)));
}

// Histórico do cliente da comanda aberta: calculado só quando há comanda aberta.
export function historicoDoCliente(orders, chave) {
  if (!chave) return null;
  const doCliente = orders.filter((o) => chaveDoCliente(o) === chave && o.paymentStatus === "paid");
  if (doCliente.length === 0) return null;
  const totalGasto = doCliente.reduce((s, o) => s + totalComTaxa(o), 0);
  const datas = doCliente.map((o) => o.createdAtISO).filter(Boolean).sort();
  const ultimaVisita = datas[datas.length - 1] || null;
  const primeiraVisita = datas[0] || null;
  const mesesAtivo = primeiraVisita && ultimaVisita ? Math.max(1, (new Date(ultimaVisita) - new Date(primeiraVisita)) / (1000 * 60 * 60 * 24 * 30)) : 1;
  const contagem = {};
  doCliente.forEach((o) => o.items.forEach((it) => { contagem[it.name] = (contagem[it.name] || 0) + it.quantity; }));
  const produtoFavorito = Object.entries(contagem).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return {
    nome: nomeDoCliente(doCliente) || "Cliente", totalPedidos: doCliente.length, totalGasto,
    ticketMedio: totalGasto / doCliente.length, frequenciaMensal: doCliente.length / mesesAtivo, ultimaVisita, produtoFavorito,
  };
}

// Compara com o período anterior de mesma duração, sem nova consulta.
export function comparativoComAnterior({ orders, periodo, ini, fim, mediaGeral, qtdAtual }) {
  if (periodo === "tudo") return null;
  const [inicio, fimDoPeriodo] = intervaloPeriodo(periodo, ini, fim);
  if (!inicio || inicio.getTime() <= 0) return null;
  const duracao = fimDoPeriodo.getTime() - inicio.getTime();
  const anteriores = orders.filter((o) => {
    if (!(o.paymentStatus === "paid" && o.createdAtISO && o.updatedAtISO)) return false;
    const d = new Date(o.createdAtISO);
    return d >= new Date(inicio.getTime() - duracao - 1) && d <= new Date(inicio.getTime() - 1);
  });
  if (anteriores.length === 0) return null;
  const minutosAnteriores = agruparVisitas(anteriores).map((v) => v.minutos);
  const mediaAnterior = mediaOuZero(minutosAnteriores);
  const variacao = (atual, anterior) => (anterior > 0 ? ((atual - anterior) / anterior) * 100 : (atual > 0 ? 100 : null));
  return {
    mediaAnterior, comandasAnterior: minutosAnteriores.length,
    variacaoMedia: variacao(mediaGeral, mediaAnterior), variacaoComandas: variacao(qtdAtual, minutosAnteriores.length),
  };
}

// Giro das mesas e intervalo médio entre dois atendimentos da mesma mesa.
export function giroDasMesas(lista) {
  const noSalao = lista.filter((c) => c.canal === "Mesa / QR Code" && c.mesa);
  const mesas = new Set(noSalao.map((c) => c.mesa));
  const porMesa = {};
  noSalao.forEach((c) => { (porMesa[c.mesa] ||= []).push(c); });
  const intervalos = [];
  Object.values(porMesa).forEach((doMesa) => {
    const ordenados = [...doMesa].sort((a, b) => new Date(a.inicio) - new Date(b.inicio));
    for (let i = 1; i < ordenados.length; i++) {
      const mesmoDia = chaveDia(ordenados[i - 1].fim) === chaveDia(ordenados[i].inicio);
      const intervalo = mesmoDia ? minutosEntreISO(ordenados[i - 1].fim, ordenados[i].inicio) : null;
      if (intervalo != null) intervalos.push(intervalo);
    }
  });
  return { giroMedio: mesas.size ? noSalao.length / mesas.size : null, intervaloMedio: media(intervalos) };
}

// Permanência típica (mediana) de cada hora de abertura e a hora mais demorada.
export function horariosDePermanencia(lista) {
  const quantidade = {};
  lista.forEach((c) => { quantidade[c.horaIni] = (quantidade[c.horaIni] || 0) + 1; });
  const horarios = Object.entries(quantidade).map(([h, n]) => ({
    hora: Number(h), media: mediana(lista.filter((c) => c.horaIni === Number(h)).map((c) => c.minutos)), n,
  }));
  const maisDemorado = horarios.length ? horarios.reduce((melhor, d) => (d.media > melhor.media ? d : melhor)) : null;
  return { horarios, maisDemorado };
}

const NOMES_DOS_DIAS = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"];

export function permanenciaPorDiaDaSemana(lista) {
  return NOMES_DOS_DIAS.map((nome) => {
    const doDia = lista.filter((c) => c.dia.startsWith(nome));
    return { rotulo: nome.slice(0, 3), valor: Math.round(mediana(doDia.map((c) => c.minutos)) ?? 0), qtd: doDia.length };
  });
}

export function permanenciaPorHora(horarios, mediaGeral) {
  return [...horarios]
    .sort((a, b) => ((a.hora + 18) % 24) - ((b.hora + 18) % 24))
    .map((h) => ({ rotulo: `${String(h.hora).padStart(2, "0")}h`, valor: Math.round(h.media), qtd: h.n, variacao: variacaoSobre(h.media, mediaGeral) }));
}

const duasCasas = (hora) => String(hora).padStart(2, "0");

// Relaciona a hora de maior faturamento com a de maior permanência.
export function textoPicoDeFaturamento(pedidos, maisDemorado) {
  const porHora = {};
  pedidos.filter((o) => o.paymentStatus === "paid" && o.createdAtISO).forEach((o) => {
    const h = new Date(o.createdAtISO).getHours();
    porHora[h] = (porHora[h] || 0) + totalComTaxa(o);
  });
  const horaPico = Object.entries(porHora).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (horaPico == null || !maisDemorado) return null;
  if (Number(horaPico) === maisDemorado.hora) {
    return `O horário de pico de faturamento (${duasCasas(horaPico)}h) coincide com o de maior permanência — o giro de mesas nesse horário é o principal limitador de faturamento adicional.`;
  }
  return `O horário de pico de faturamento (${duasCasas(horaPico)}h) não coincide com o de maior permanência (${duasCasas(maisDemorado.hora)}h) — a demora não parece limitar o horário mais forte de vendas.`;
}

export const FILTROS_DE_PERMANENCIA_VAZIOS = { mesa: "", canal: "todos", status: "todos", faixa: "todas", somenteAcimaMedia: false };

export const filtrosDePermanenciaAtivos = (f) => !!f.mesa || f.canal !== "todos" || f.status !== "todos" || f.faixa !== "todas" || f.somenteAcimaMedia;

export function filtrarAtendimentos(lista, { busca, filtros: f, mediaGeral }) {
  const termo = busca.trim().toLowerCase();
  return lista.filter((c) => {
    if (termo && !itemCombinaBusca(busca, [comandaVisivel(c.comanda), c.mesa, c.canal, c.formaPagamento], c.pedidos)) return false;
    if (f.mesa.trim() && String(c.mesa || "").toLowerCase() !== f.mesa.trim().toLowerCase()) return false;
    if (f.canal !== "todos" && c.canal !== f.canal) return false;
    if (f.status !== "todos" && c.status !== f.status) return false;
    if (f.faixa !== "todas" && faixaDaPermanencia(c.minutos) !== f.faixa) return false;
    if (f.somenteAcimaMedia && c.minutos <= mediaGeral) return false;
    return true;
  });
}

const CAMPOS_DE_TEXTO = ["comanda", "mesa", "canal", "status"];

export function ordenarAtendimentos(lista, { campo, dir }) {
  const sentido = dir === "asc" ? 1 : -1;
  return [...lista].sort((x, y) => {
    if (CAMPOS_DE_TEXTO.includes(campo)) return sentido * String(x[campo] ?? "").localeCompare(String(y[campo] ?? ""), "pt-BR");
    if (campo === "inicio" || campo === "fim") return sentido * (new Date(x[campo]) - new Date(y[campo]));
    return sentido * ((x[campo] ?? 0) - (y[campo] ?? 0));
  });
}

const rotuloDaSituacao = (status) => ESTOQUE_STATUS[status]?.label || status;

// CSV com ponto e vírgula e BOM, aberto direto no Excel.
export function csvDaPermanencia(lista) {
  const linhas = lista.map((c) => [
    c.comanda, c.mesa || "", c.canal, new Date(c.inicio).toLocaleString("pt-BR"), new Date(c.fim).toLocaleString("pt-BR"),
    c.minutos, c.valor.toFixed(2), c.ticketMedio.toFixed(2), c.itens, rotuloDaSituacao(c.status),
  ].join(";") + "\n");
  return "\uFEFF" + "Comanda;Mesa;Canal;Abertura;Fechamento;Permanencia (min);Valor;Ticket medio;Itens;Status\n" + linhas.join("");
}

export function htmlDaPermanencia(lista, empresa, mediaGeral) {
  const linhas = lista.map((c) => `<tr><td>${escHtml(c.comanda)}</td><td>${escHtml(c.mesa || "—")}</td><td>${c.canal}</td><td>${formatarDuracaoMin(c.minutos)}</td><td class="r">${formatCurrency(c.valor)}</td><td>${rotuloDaSituacao(c.status)}</td></tr>`).join("");
  const css = [
    "@page { size: A4; margin: 14mm; }",
    "* { box-sizing: border-box; }",
    "body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; }",
    "h1 { font-size: 18px; margin-bottom: 4px; }",
    "p.sub { color:#64748b; font-size: 11px; margin-bottom: 16px; }",
    "table { width: 100%; border-collapse: collapse; font-size: 11px; }",
    "th { text-align: left; text-transform: uppercase; letter-spacing: .5px; font-size: 9px; color: #64748b; border-bottom: 2px solid #e2e8f0; padding: 6px 8px; }",
    "td { padding: 7px 8px; border-bottom: 1px solid #f1f5f9; }",
    "td.r, th.r { text-align: right; }",
  ].join("\n      ");
  return [
    `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Permanência — ${empresa}</title>`,
    "    <style>",
    `      ${css}`,
    "    </style></head><body>",
    `      <h1>Relatório de Permanência — ${empresa}</h1>`,
    `      <p class="sub">${lista.length} comanda(s) · Permanência média ${formatarDuracaoMin(Math.round(mediaGeral))}</p>`,
    '      <table><thead><tr><th>Comanda</th><th>Mesa</th><th>Canal</th><th>Permanência</th><th class="r">Valor</th><th>Status</th></tr></thead>',
    `      <tbody>${linhas}</tbody></table>`,
    "      <script>window.onload=function(){window.print();}</script>",
    "    </body></html>",
  ].join("\n");
}
