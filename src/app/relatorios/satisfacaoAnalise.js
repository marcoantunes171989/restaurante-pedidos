// Cálculos do relatório de satisfação: filtros, médias por pergunta, NPS,
// comparativo com o período anterior, temas dos comentários e insights.
// As respostas já chegam carregadas; nada aqui consulta o banco.
import { itemCombinaBusca } from "../../lib/buscaPedido";
import { estiloFonteImpressao } from "../../lib/fonteImpressao.js";
import { LARANJA, PETROLEO } from "../../lib/estilosAdmin.js";
import { chaveDia, intervaloPeriodo } from "../../lib/relatorios/analiseVendas.js";

export const PERGUNTAS_DA_PESQUISA = [
  { key: "exp_geral", label: "Experiência geral" },
  { key: "facilidade", label: "Facilidade do pedido" },
  { key: "tempo", label: "Tempo de atendimento" },
  { key: "qualidade", label: "Qualidade dos produtos" },
  { key: "cardapio", label: "Clareza do cardápio" },
  { key: "atendimento", label: "Atendimento da equipe" },
  { key: "status_pedido", label: "Comunicação do status" },
  { key: "recomendacao", label: "Recomendaria o local" },
];

// Categorização por palavra-chave, feita no navegador (nenhum dado pessoal
// sai dele). Um comentário pode ter mais de um tema; sem acerto vira "Outros".
const temaComPalavras = (tema, palavras) => ({ tema, palavras });

const TEMAS_DOS_COMENTARIOS = [
  temaComPalavras("Atendimento", [
    "atendimento", "atenciosa", "atencioso", "educad", "grosseir", "simpátic",
    "simpatic", "garçom", "garçonete", "equipe", "funcionári",
  ]),
  temaComPalavras("Tempo de espera", [
    "demora", "demorou", "lento", "devagar", "espera", "atraso",
    "atrasou", "rápido", "rapido", "agilidade", "demorad",
  ]),
  temaComPalavras("Produto", [
    "produto", "prato", "porção", "porcao", "sabor", "gosto",
    "temperatura", "fria", "frio", "quente", "lanche",
  ]),
  temaComPalavras("Qualidade", [
    "qualidade", "excelente", "ótimo", "otimo", "péssimo",
    "pessimo", "horrível", "horrivel", "maravilhos",
  ]),
  temaComPalavras("Cardápio", ["cardápio", "cardapio", "opções", "opcoes", "variedade", "menu"]),
  temaComPalavras("Preço", ["preço", "preco", "caro", "barato", "valor", "custo"]),
  temaComPalavras("Ambiente", [
    "ambiente", "limpeza", "limpo", "suj", "barulho",
    "música", "musica", "decoração", "decoracao",
  ]),
  temaComPalavras("Comunicação", [
    "comunicação", "comunicacao", "informou", "avisou",
    "acompanhamento", "status do pedido",
  ]),
];

export function temasDoComentario(texto) {
  const minusculo = (texto || "").toLowerCase();
  const temas = TEMAS_DOS_COMENTARIOS.filter((c) => c.palavras.some((p) => minusculo.includes(p))).map((c) => c.tema);
  return temas.length ? temas : ["Outros"];
}

const mediaOuNulo = (vals) => (vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null);
const notaValida = (v) => v != null && v > 0;
export const notasValidasDe = (notas) => Object.values(notas || {}).filter(notaValida);

export const mediaNotasValidas = (notas) => mediaOuNulo(notasValidasDe(notas));

export function classificacaoDaMedia(media) {
  if (media === null || media === undefined) return null;
  if (media >= 4.5) return { label: "Excelente", cor: "#2F9E52" };
  if (media >= 3.5) return { label: "Bom", cor: PETROLEO };
  if (media >= 2.5) return { label: "Atenção", cor: LARANJA };
  return { label: "Crítico", cor: "#C81E4A" };
}

export const rotuloDoCanal = (o) => (o === "externo" ? "Delivery" : o === "mesa" ? "Mesa" : (o || "Outro"));
export function telefoneMascarado(telefone) {
  const digitos = String(telefone || "").replace(/\D/g, "");
  return digitos.length >= 4 ? `****-${digitos.slice(-4)}` : "—";
}

export const FILTROS_DA_PESQUISA_VAZIOS = { busca: "", canal: "todos", nota: "todas", pergunta: "todas", comentario: "todos", somenteDetratores: false };

export function filtrarRespostas(pesquisas, f, pedidoDaPesquisa) {
  return pesquisas.filter((q) => {
    const digitosDoTelefone = String(q.clienteTelefone || "").replace(/\D/g, "");
    if (f.busca.trim() && !itemCombinaBusca(f.busca, [q.clienteTelefone, digitosDoTelefone, q.comentario, q.origem], [pedidoDaPesquisa.get(q.pedidoId)])) return false;
    if (f.canal !== "todos" && q.origem !== f.canal) return false;
    const temComentario = !!(q.comentario || "").trim();
    if (f.comentario === "com" && !temComentario) return false;
    if (f.comentario === "sem" && temComentario) return false;
    if (f.nota !== "todas") {
      const alvo = Number(f.nota);
      if (f.pergunta !== "todas") { if (q.notas?.[f.pergunta] !== alvo) return false; }
      else if (!Object.values(q.notas || {}).some((v) => v === alvo)) return false;
    }
    if (f.somenteDetratores && !(q.notas?.recomendacao != null && q.notas.recomendacao <= 2)) return false;
    return true;
  });
}

// Média e distribuição de 1 a 5 de cada pergunta.
export function mediasPorPergunta(lista) {
  return PERGUNTAS_DA_PESQUISA.map((p) => {
    const vals = lista.map((q) => q.notas?.[p.key]).filter(notaValida);
    return { ...p, media: vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0, n: vals.length, dist: [1, 2, 3, 4, 5].map((n) => vals.filter((v) => v === n).length) };
  });
}

// NPS na escala 1–5: 4–5 promovem, 3 é neutro e 1–2 detratam.
export function resumoDoNps(respostas) {
  const recomendacoes = respostas.map((q) => q.notas?.recomendacao).filter(notaValida);
  const promotores = recomendacoes.filter((v) => v >= 4).length;
  const neutros = recomendacoes.filter((v) => v === 3).length;
  const detratores = recomendacoes.filter((v) => v <= 2).length;
  const nps = recomendacoes.length ? Math.round(((promotores - detratores) / recomendacoes.length) * 100) : null;
  return { promotores, neutros, detratores, nps };
}

export function comparativoComAnterior({ todasPesquisas, periodo, ini, fim, mediaGeral, nps, qtdAtual }) {
  if (periodo === "tudo") return null;
  const [inicio, fimDoPeriodo] = intervaloPeriodo(periodo, ini, fim);
  if (!inicio || inicio.getTime() <= 0) return null;
  const duracao = fimDoPeriodo.getTime() - inicio.getTime();
  const inicioAnterior = new Date(inicio.getTime() - duracao - 1);
  const fimAnterior = new Date(inicio.getTime() - 1);
  const anteriores = todasPesquisas.filter(({ criadoEmISO }) => {
    if (!criadoEmISO) return false;
    const respondidaEm = new Date(criadoEmISO);
    return respondidaEm >= inicioAnterior && respondidaEm <= fimAnterior;
  });
  if (anteriores.length === 0) return null;
  const mediaAnterior = mediaOuNulo(anteriores.flatMap((q) => notasValidasDe(q.notas))) ?? 0;
  const npsAnterior = resumoDoNps(anteriores).nps;
  const porPergunta = {};
  PERGUNTAS_DA_PESQUISA.forEach((p) => { porPergunta[p.key] = mediaOuNulo(anteriores.map((q) => q.notas?.[p.key]).filter(notaValida)); });
  return {
    respostas: anteriores.length, mediaGeral: mediaAnterior, nps: npsAnterior,
    variacaoMedia: mediaAnterior > 0 ? ((mediaGeral - mediaAnterior) / mediaAnterior) * 100 : null,
    variacaoNps: npsAnterior != null && nps != null ? nps - npsAnterior : null,
    variacaoRespostas: ((qtdAtual - anteriores.length) / anteriores.length) * 100,
    mediasPorPergunta: porPergunta,
  };
}

// Média das notas e NPS de cada dia com respostas, em ordem cronológica.
export function evolucaoPorDia(lista) {
  const dias = {};
  for (const resposta of lista) {
    if (!resposta.criadoEmISO) continue;
    const chave = chaveDia(resposta.criadoEmISO);
    const rotulo = new Date(resposta.criadoEmISO).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    dias[chave] ||= { label: rotulo, notas: [], rec: [], respostas: 0 };
    const doDia = dias[chave];
    doDia.notas.push(...notasValidasDe(resposta.notas));
    if (resposta.notas?.recomendacao != null) doDia.rec.push(resposta.notas.recomendacao);
    doDia.respostas += 1;
  }
  return Object.entries(dias).sort((a, b) => a[0].localeCompare(b[0])).map(([chave, v]) => {
    const promotores = v.rec.filter((x) => x >= 4).length;
    const detratores = v.rec.filter((x) => x <= 2).length;
    return {
      chave, rotulo: v.label, valor: Number((mediaOuNulo(v.notas) ?? 0).toFixed(2)), qtd: v.respostas,
      nps: v.rec.length ? Math.round(((promotores - detratores) / v.rec.length) * 100) : null,
    };
  });
}

export function temasMaisFrequentes(comentarios) {
  const contagem = {};
  comentarios.forEach((q) => temasDoComentario(q.comentario).forEach((t) => { contagem[t] = (contagem[t] || 0) + 1; }));
  const ordenados = Object.entries(contagem).sort((a, b) => b[1] - a[1]);
  return { top: ordenados.length ? { tema: ordenados[0][0], n: ordenados[0][1] } : null, distribuicao: ordenados };
}

// Médias das notas agrupadas por uma chave (hora ou canal) de cada resposta.
function mediasAgrupadas(lista, chaveDe) {
  const grupos = {};
  lista.forEach((q) => {
    const chave = chaveDe(q);
    if (chave == null) return;
    const notas = notasValidasDe(q.notas);
    if (!notas.length) return;
    (grupos[chave] ||= []).push(...notas);
  });
  return Object.entries(grupos).map(([chave, vals]) => ({ chave, media: vals.reduce((s, v) => s + v, 0) / vals.length, n: vals.length }));
}

export function mediasPorHora(lista) {
  return mediasAgrupadas(lista, (q) => (q.criadoEmISO ? new Date(q.criadoEmISO).getHours() : null))
    .map(({ chave, media, n }) => ({ hora: Number(chave), media, n }));
}

export function mediasPorCanal(lista) {
  return mediasAgrupadas(lista, (q) => q.origem || "outro").map(({ chave, media, n }) => ({ canal: chave, media, n }));
}

// Produto mais presente nos pedidos de avaliações baixas (média ≤ 2,5).
export function produtoLigadoANotasBaixas(lista, orders) {
  const contagem = {};
  lista.filter((q) => { const m = mediaNotasValidas(q.notas); return m != null && m <= 2.5 && q.pedidoId; }).forEach((q) => {
    const pedido = orders.find((o) => o.id === q.pedidoId);
    pedido?.items.forEach((it) => { contagem[it.name] = (contagem[it.name] || 0) + 1; });
  });
  return Object.entries(contagem).sort((a, b) => b[1] - a[1])[0] || null;
}

export function insightsDaSatisfacao({ comparativo, elogio, reclamacao, piorHorario, qtdHorarios, produtoBaixa }) {
  const lista = [];
  if (comparativo?.variacaoMedia != null && comparativo.variacaoMedia <= -10) lista.push({ titulo: "Queda relevante de satisfação", texto: `Média geral caiu ${Math.abs(comparativo.variacaoMedia).toFixed(0)}% frente ao período anterior.`, tom: "danger" });
  if (elogio) lista.push({ titulo: "Elogio recorrente", texto: `Tema "${elogio.tema}" aparece em ${elogio.n} comentário(s) com nota alta (4-5).`, tom: "success" });
  if (reclamacao) lista.push({ titulo: "Reclamação recorrente", texto: `Tema "${reclamacao.tema}" aparece em ${reclamacao.n} comentário(s) com nota baixa (≤2,5).`, tom: "danger" });
  if (piorHorario && qtdHorarios > 1) lista.push({ titulo: "Horário com pior avaliação", texto: `${String(piorHorario.hora).padStart(2, "0")}h tem a menor média (${piorHorario.media.toFixed(1)}★, ${piorHorario.n} resposta(s)).`, tom: "warning" });
  if (produtoBaixa) lista.push({ titulo: "Produto ligado a notas baixas", texto: `"${produtoBaixa[0]}" apareceu em ${produtoBaixa[1]} pedido(s) com avaliação baixa.`, tom: "danger" });
  return lista;
}

export function ordenarComentarios(comentarios, ordem) {
  const instante = (q) => new Date(q.criadoEmISO || 0);
  const nota = (q) => mediaNotasValidas(q.notas) ?? 0;
  return [...comentarios].sort((a, b) => {
    if (ordem === "antigos") return instante(a) - instante(b);
    if (ordem === "maiorNota") return nota(b) - nota(a);
    if (ordem === "menorNota") return nota(a) - nota(b);
    return instante(b) - instante(a);
  });
}

// CSV com BOM e CRLF; campos entre aspas.
export function csvDaSatisfacao(lista) {
  const campo = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const cabecalho = ["Data", "Pedido", "Origem", "Mesa", "Telefone", "Exp. geral", "Facilidade", "Tempo", "Qualidade", "Cardápio", "Atendimento", "Status pedido", "Recomendação", "Comentário"];
  const linhas = lista.map((q) => [
    q.criadoEmISO ? new Date(q.criadoEmISO).toLocaleString("pt-BR") : "", q.pedidoId || "", q.origem || "", q.mesa || "", q.clienteTelefone || "",
    ...["exp_geral", "facilidade", "tempo", "qualidade", "cardapio", "atendimento", "status_pedido", "recomendacao"].map((k) => q.notas?.[k] ?? ""),
    (q.comentario || "").replace(/[\r\n]+/g, " "),
  ].map(campo).join(";"));
  return "\uFEFF" + [cabecalho.map(campo).join(";"), ...linhas].join("\r\n");
}

export function htmlDaSatisfacao({ comentarios, empresa, totalRespostas, mediaGeral, nps }) {
  const linhas = comentarios.map((q) => `<tr><td>${q.criadoEmISO ? new Date(q.criadoEmISO).toLocaleString("pt-BR") : "—"}</td><td>${mediaNotasValidas(q.notas)?.toFixed(1) ?? "—"}</td><td>${rotuloDoCanal(q.origem)}</td><td>${(q.comentario || "").replace(/</g, "&lt;")}</td></tr>`).join("");
  return [
    `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">${estiloFonteImpressao()}<title>Satisfação — ${empresa}</title>`,
    "    <style>",
    "      @page { size: A4; margin: 14mm; } * { box-sizing: border-box; }",
    "      body { font-family: 'Inter', 'Segoe UI', Arial, sans-serif; color:#0f172a; margin:0; }",
    "      h1 { font-size: 18px; margin-bottom: 4px; } p.sub { color:#64748b; font-size: 11px; margin-bottom: 16px; }",
    "      table { width: 100%; border-collapse: collapse; font-size: 11px; }",
    "      th { text-align: left; text-transform: uppercase; letter-spacing: .5px; font-size: 9px; color: #64748b; border-bottom: 2px solid #e2e8f0; padding: 6px 8px; }",
    "      td { padding: 7px 8px; border-bottom: 1px solid #f1f5f9; }",
    "    </style></head><body>",
    `      <h1>Relatório de Satisfação — ${empresa}</h1>`,
    `      <p class="sub">${totalRespostas} resposta(s) · Média geral ${mediaGeral.toFixed(1)} · NPS ${nps ?? "—"}</p>`,
    `      <table><thead><tr><th>Data</th><th>Nota</th><th>Canal</th><th>Comentário</th></tr></thead><tbody>${linhas}</tbody></table>`,
    "      <script>window.onload=function(){window.print();}</script>",
    "    </body></html>",
  ].join("\n");
}
