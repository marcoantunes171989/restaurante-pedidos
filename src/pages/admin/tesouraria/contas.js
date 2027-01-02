// Contas e textos da Conferência da Tesouraria. Nada aqui consulta o banco.
import { formaDoMovimento } from "../../../lib/caixaResumo.js";
import { comparar } from "../../../lib/tesouraria.js";
import { reais } from "../../../components/painel/valores.js";

export const DIAS_DO_RESUMO = 30;
export const NOTAS = [200, 100, 50, 20, 10, 5, 2];
const DIA_MS = 864e5;
const centavos = (v) => Math.round((Number(v) || 0) * 100);

export const comSinal = (v) => (v > 0 ? `+ ${reais(v)}` : v < 0 ? `− ${reais(-v)}` : reais(0));
export const diaEHora = (iso) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(", ", " às ") : "—");
export const hora = (iso) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
export const nomeDoCaixa = (c) => [c.pdv || c.codigo || `Caixa ${c.id}`, c.operador].filter(Boolean).join(", ");
export const dadosDoCaixa = (c) => [c.pdv && c.codigo, `fechou em ${diaEHora(c.fechadoEm)}`].filter(Boolean).join(", ");

const meiaNoite = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Dias de calendário desde o fechamento: fechou ontem às 23h40 = 1. */
export const diasParado = (iso, agora = new Date()) => (iso ? Math.max(0, Math.round((meiaNoite(agora) - meiaNoite(new Date(iso))) / DIA_MS)) : 0);

/** [texto, tom] do caixa a conferir. */
export function situacaoPendente(c, agora) {
  if (c.contagens) return ["Contado, falta concluir", "atencao"];
  const dias = diasParado(c.fechadoEm, agora);
  return dias > 1 ? [`Parado há ${dias} dias`, "ruim"] : [dias ? "Ontem" : "Hoje", ""];
}
/** [texto, tom] do caixa conferido. Antes da migration 401 não há resultado gravado. */
export function situacaoConferida({ resultado: r }) {
  if (!r) return ["Conferido", ""];
  if (r.bateu) return ["Bateu", "bom"];
  return r.diferenca === 0 ? ["Formas trocadas", "atencao"] : [comSinal(r.diferenca), r.diferenca < 0 ? "ruim" : "atencao"];
}

export const recentes = (lista, campo, agora = new Date()) => lista.filter((x) => x[campo] && agora - new Date(x[campo]) <= DIAS_DO_RESUMO * DIA_MS);
export const naoBateu = (c) => !!c.resultado && !c.resultado.bateu;
export const somarDiferencas = (caixas) => caixas.reduce((s, c) => s + centavos(c.resultado?.diferenca), 0) / 100;

/** Quem mais diverge primeiro: [{ operador, caixas, divergentes, saldo }]. Só caixas com resultado gravado. */
export function porOperador(caixas) {
  const grupos = new Map();
  for (const c of caixas.filter((x) => x.resultado)) {
    const nome = c.operador || "Sem operador";
    grupos.set(nome, [...(grupos.get(nome) || []), c]);
  }
  return [...grupos].map(([operador, dele]) => ({ operador, caixas: dele.length, divergentes: dele.filter(naoBateu).length, saldo: somarDiferencas(dele) }))
    .sort((a, b) => b.divergentes - a.divergentes || a.saldo - b.saldo || a.operador.localeCompare(b.operador, "pt-BR"));
}

/** Total das notas e moedas; `null` enquanto nada foi digitado. */
export function totalDasNotas(quantas, moedas) {
  if (moedas == null && NOTAS.every((n) => quantas[n] == null || quantas[n] === "")) return null;
  return (NOTAS.reduce((s, n) => s + (Number(quantas[n]) || 0) * n * 100, 0) + centavos(moedas)) / 100;
}

const DINHEIRO = /dinheiro/i;
/**
 * Como o sistema chegou ao valor do dinheiro: [{ nome, valor, apoio }]. `null` quando a soma não fecha com o esperado
 * do banco (caixa antigo, forma renomeada): melhor não mostrar do que mostrar conta errada.
 */
export function composicaoDoDinheiro({ abertura, movimentos, esperado }) {
  if (abertura == null || !movimentos || esperado == null) return null;
  const emDinheiro = movimentos.filter((m) => ["venda", "estorno"].includes(m.tipo) && DINHEIRO.test(formaDoMovimento(m)));
  const vendas = emDinheiro.reduce((s, m) => s + (m.tipo === "estorno" ? -1 : 1) * centavos(m.valor), 0);
  const daGaveta = movimentos.filter((m) => m.tipo === "suprimento" || m.tipo === "sangria");
  const linhas = [
    { nome: "Fundo de abertura", valor: abertura }, { nome: "Vendas em dinheiro", valor: vendas / 100 },
    ...daGaveta.map((m) => ({
      nome: `${m.tipo === "sangria" ? "Sangria" : "Suprimento"} das ${hora(m.criadoEmISO)}`, valor: (m.tipo === "sangria" ? -1 : 1) * m.valor,
      apoio: [m.descricao, m.autorizadoPorNome && `autorizado por ${m.autorizadoPorNome}`].filter(Boolean).join(", "),
    })),
  ];
  return linhas.reduce((s, l) => s + centavos(l.valor), 0) === centavos(esperado) ? linhas : null;
}

/** O título do resultado diz o que aconteceu, sem precisar ler a tabela. */
export function manchete(resumo, semExplicacao) {
  if (resumo.bateu) return "Tudo certo, o caixa bateu";
  if (!semExplicacao.length) return "O total bate, mas há formas trocadas";
  const [unica] = semExplicacao;
  const onde = semExplicacao.length === 1 ? ` em ${/dinheiro/i.test(unica.forma) ? unica.forma.toLowerCase() : unica.forma}` : "";
  return `${resumo.diferenca < 0 ? "Faltam" : "Sobram"} ${reais(Math.abs(resumo.diferenca))}${onde}`;
}

const escapar = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Comprovante da conferência em A4, com assinatura de quem operou e de quem conferiu. */
export function htmlDoComprovante({ resultado: r, caixa, loja }) {
  const resumo = comparar(r.formas);
  const linha = (l) => `<tr><td>${escapar(l.forma)}</td><td class="n">${reais(l.contado)}</td><td class="n">${reais(l.esperado)}</td><td class="n">${l.contado == null ? "—" : comSinal(l.diferenca)}</td></tr>`;
  const par = (n, v) => (v ? `<p><b>${n}:</b> ${escapar(v)}</p>` : "");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><title>Conferência ${escapar(r.codigo || r.caixaId)}</title><style>
  @page{size:A4;margin:18mm}body{font:13px/1.6 Arial,sans-serif;color:#111;margin:0}h1{font-size:19px;margin:0 0 4px}
  table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #999;padding:6px 10px;text-align:left}.n{text-align:right;white-space:nowrap}tfoot td{font-weight:bold}p{margin:4px 0}
  .assinaturas{display:flex;gap:40px;margin-top:64px}.assinaturas span{flex:1;border-top:1px solid #111;text-align:center;padding-top:4px}</style></head><body>
  <h1>Conferência da tesouraria</h1><p>${escapar(loja || "")}</p>${par("Caixa", nomeDoCaixa(caixa))}${par("Código", r.codigo)}${par("Fechamento", diaEHora(caixa.fechadoEm))}
  ${par("Conferido por", [r.conferidoPor, r.conferidoEm && diaEHora(r.conferidoEm)].filter(Boolean).join(", "))}
  <table><thead><tr><th>Forma</th><th class="n">Contado</th><th class="n">Sistema</th><th class="n">Diferença</th></tr></thead><tbody>${resumo.linhas.map(linha).join("")}</tbody>
  <tfoot>${linha({ forma: "Total", ...resumo })}</tfoot></table>
  ${par("Fundo de troco do próximo turno", r.proximoFundo == null ? "" : reais(r.proximoFundo))}${par("Motivo da diferença", r.justificativa)}
  <div class="assinaturas"><span>${escapar(caixa.operador || "Operador")}</span><span>${escapar(r.conferidoPor || "Tesouraria")}</span></div>
  <script>window.onload=function(){window.print();}</script></body></html>`;
}
