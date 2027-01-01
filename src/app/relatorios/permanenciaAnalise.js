// Cálculos do relatório de permanência: tempo que cada atendimento (comanda
// ou mesa) ficou aberto até o pagamento, médias, giro, horários de pico e
// o histórico do cliente. Só usa os pedidos já carregados.
import { agruparVisitas, canalDoPedido, chaveDia, intervaloAnterior, mediana } from "../../lib/relatorios/analiseVendas.js";
import { chaveDoCliente, nomeDoCliente } from "../../lib/chaveDoCliente.js";
import { totalComTaxa } from "../pedidoUtil";
import { minutosEntreISO } from "./tempoEContato.js";

export const media = (valores) => (valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : null);
const mediaOuZero = (valores) => media(valores) ?? 0;
const dataHoraCurta = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export { dataHoraCurta };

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
  const intervalo = intervaloAnterior(periodo, ini, fim);
  if (!intervalo) return null;
  const [inicioAnterior, fimAnterior] = intervalo;
  const anteriores = orders.filter((o) => {
    if (!(o.paymentStatus === "paid" && o.createdAtISO && o.updatedAtISO)) return false;
    const d = new Date(o.createdAtISO);
    return d >= inicioAnterior && d <= fimAnterior;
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
