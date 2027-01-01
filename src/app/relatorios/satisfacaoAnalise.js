// Cálculos do relatório de satisfação: filtros, médias por pergunta, NPS,
// comparativo com o período anterior, temas dos comentários e insights.
// As respostas já chegam carregadas; nada aqui consulta o banco.
import { intervaloAnterior } from "../../lib/relatorios/analiseVendas.js";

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

export const rotuloDoCanal = (o) => (o === "externo" ? "Delivery" : o === "mesa" ? "Mesa" : o === "whatsapp" ? "WhatsApp" : (o || "Outro"));
export function telefoneMascarado(telefone) {
  const digitos = String(telefone || "").replace(/\D/g, "");
  return digitos.length >= 4 ? `****-${digitos.slice(-4)}` : "—";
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
  const intervalo = intervaloAnterior(periodo, ini, fim);
  if (!intervalo) return null;
  const [inicioAnterior, fimAnterior] = intervalo;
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

export function temasMaisFrequentes(comentarios) {
  const contagem = {};
  comentarios.forEach((q) => temasDoComentario(q.comentario).forEach((t) => { contagem[t] = (contagem[t] || 0) + 1; }));
  const ordenados = Object.entries(contagem).sort((a, b) => b[1] - a[1]);
  return { top: ordenados.length ? { tema: ordenados[0][0], n: ordenados[0][1] } : null, distribuicao: ordenados };
}
