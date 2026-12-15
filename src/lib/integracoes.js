// ════════════════════════════════════════════════════════════
//  Painel de Integrações (administrador geral): transforma o relatório
//  app_integracoes_painel (migration 339) em linhas por empresa, custo
//  estimado e alertas. Sem acesso a banco aqui — só contas.
// ════════════════════════════════════════════════════════════
import { celulaCsv } from "./celulaCsv.js";

// controlavel = o servidor consegue bloquear; nas demais o limite é só alerta.
export const SERVICOS = [
  { id: "whatsapp", nome: "WhatsApp (envios)", unidade: "mensagens", controlavel: false, fornecedor: "Evolution API" },
  { id: "ia_whatsapp", nome: "IA no WhatsApp", unidade: "respostas", controlavel: true, fornecedor: "Anthropic (Claude)" },
  { id: "transcricao", nome: "Áudio para texto", unidade: "áudios", controlavel: true, fornecedor: "Whisper / OpenAI", soRegistro: true },
  { id: "copiloto", nome: "Copiloto IA", unidade: "chamadas", controlavel: true, fornecedor: "Anthropic (Claude)", soRegistro: true },
  { id: "campanha", nome: "Campanhas WhatsApp", unidade: "envios", controlavel: true, fornecedor: "Evolution API" },
  { id: "fiscal", nome: "Notas fiscais (SEFAZ)", unidade: "notas", controlavel: false, fornecedor: "SEFAZ" },
  { id: "pix", nome: "Cobranças Pix", unidade: "cobranças", controlavel: false, fornecedor: "Asaas / chave própria" },
  { id: "push", nome: "Notificações", unidade: "notificações", controlavel: false, fornecedor: "Web Push" },
  { id: "ifood", nome: "iFood", unidade: "pedidos", controlavel: false, fornecedor: "iFood" },
  { id: "email", nome: "E-mail", unidade: "e-mails", controlavel: false, fornecedor: "Resend" },
];

export const ALERTA_LIMITE = 0.8;
const DIAS_AVISO_CERTIFICADO = 30;

const num = (v) => Number(v) || 0;
const chave = (lojaId) => (lojaId == null ? "plataforma" : String(lojaId));

export const dataIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fmtNumero = (v) => new Intl.NumberFormat("pt-BR").format(num(v));
export const fmtBrl = (v) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(num(v));
export const fmtUsd = (v) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", maximumFractionDigits: num(v) > 0 && num(v) < 1 ? 4 : 2 }).format(num(v));

export function precoDoModelo(modelo, precos = []) {
  const m = String(modelo || "");
  return precos.find((p) => p.chave === m) || precos.find((p) => p.chave !== "usd_brl" && m.startsWith(p.chave)) || null;
}

/** Custo estimado em US$ de uma linha de tokens; null quando o modelo não tem preço. */
export function custoDosTokens(linha, precos) {
  const p = precoDoModelo(linha.modelo, precos);
  if (!p || p.entrada == null || p.saida == null) return null;
  return (num(linha.entrada) * num(p.entrada) + num(linha.saida) * num(p.saida)
    + num(linha.cache_leitura) * num(p.cache_leitura) + num(linha.cache_escrita) * num(p.cache_escrita)) / 1e6;
}

export function cotacaoDolar(precos = []) {
  const v = num(precos.find((p) => p.chave === "usd_brl")?.entrada);
  return v > 0 ? v : null;
}

function statusWhatsapp(w) {
  if (!w) return { texto: "Não configurado", tom: "neutro" };
  if (w.status === "conectado") return { texto: "Conectado", tom: "ok" };
  return { texto: "Desconectado", tom: "atencao" };
}

/** Situação atual (configuração) de cada integração da empresa. */
export function situacaoDoServico(loja, servico) {
  const w = loja?.whatsapp;
  switch (servico) {
    case "whatsapp": return statusWhatsapp(w);
    case "ia_whatsapp": return w?.ia_ativa ? { texto: "IA ligada na empresa", tom: "ok" } : { texto: "IA desligada na empresa", tom: "neutro" };
    case "fiscal": {
      const f = loja?.fiscal;
      if (!f || (!f.nfce && !f.nfe)) return { texto: "Não configurado", tom: "neutro" };
      const ambiente = { producao: "Produção", homologacao: "Homologação", simulacao: "Simulação" }[f.ambiente] || f.ambiente || "—";
      return { texto: ambiente, tom: f.ambiente === "producao" ? "ok" : "neutro" };
    }
    case "pix":
      if (w?.asaas_ativo) return { texto: "Asaas ativo", tom: "ok" };
      return w?.pix_provedor ? { texto: "Chave própria", tom: "neutro" } : { texto: "Não configurado", tom: "neutro" };
    case "push": return num(loja?.push_dispositivos) > 0 ? { texto: `${loja.push_dispositivos} aparelho(s)`, tom: "ok" } : { texto: "Sem aparelhos", tom: "neutro" };
    case "ifood": {
      const i = loja?.ifood;
      if (!i) return { texto: "Não configurado", tom: "neutro" };
      if (!i.ativo) return { texto: "Desativado", tom: "neutro" };
      return i.homologado ? { texto: "Ativo", tom: "ok" } : { texto: "Ativo, sem homologação", tom: "atencao" };
    }
    default: return null;
  }
}

/** Uso do mês frente ao limite: null sem limite; nivel = ok | atencao | estourado. */
export function consumoDoLimite(usado, limite) {
  if (limite == null) return null;
  const fracao = num(limite) === 0 ? (num(usado) > 0 ? 1 : 0) : num(usado) / num(limite);
  const nivel = fracao >= 1 ? "estourado" : fracao >= ALERTA_LIMITE ? "atencao" : "ok";
  return { fracao, nivel };
}

export function montarPainel(dados = {}, agora = new Date()) {
  const precos = dados.precos || [];
  const controles = new Map((dados.controles || []).map((c) => [`${c.loja_id}:${c.servico}`, c]));
  const mes = new Map((dados.usos_mes || []).map((u) => [`${chave(u.loja_id)}:${u.servico}`, num(u.usos)]));
  const pix = new Map((dados.pix || []).map((p) => [chave(p.loja_id), p]));

  const porLoja = new Map();
  const pegar = (id) => {
    const k = chave(id);
    if (!porLoja.has(k)) porLoja.set(k, { usos: {}, falhas: {}, custo: 0, semPreco: new Set(), tokens: [] });
    return porLoja.get(k);
  };
  for (const u of dados.usos || []) {
    const l = pegar(u.loja_id);
    l.usos[u.servico] = num(l.usos[u.servico]) + num(u.usos);
    l.falhas[u.servico] = num(l.falhas[u.servico]) + num(u.falhas);
  }
  for (const t of dados.tokens || []) {
    const l = pegar(t.loja_id);
    const custo = custoDosTokens(t, precos);
    if (custo == null) l.semPreco.add(t.modelo);
    else l.custo += custo;
    l.tokens.push({ ...t, custo });
  }

  const alertas = [];
  const linha = (loja) => {
    const id = loja.id;
    const base = porLoja.get(chave(id)) || { usos: {}, falhas: {}, custo: 0, semPreco: new Set(), tokens: [] };
    const servicos = SERVICOS.map((s) => {
      const controle = controles.get(`${id}:${s.id}`) || null;
      const usadoMes = mes.get(`${chave(id)}:${s.id}`) || 0;
      return {
        ...s, controle, usadoMes,
        uso: num(base.usos[s.id]), falhas: num(base.falhas[s.id]),
        situacao: situacaoDoServico(loja, s.id),
        limite: consumoDoLimite(usadoMes, controle?.limite_mensal),
        liberado: controle ? controle.liberado !== false : true,
      };
    });
    const nome = loja.nome || "Plataforma";
    for (const s of servicos) {
      if (!s.liberado) alertas.push({ nivel: "info", lojaId: id, loja: nome, texto: `${s.nome} desligado pelo administrador.` });
      if (s.limite && s.limite.nivel !== "ok") {
        const bloqueia = s.controle?.bloquear_no_limite && s.limite.nivel === "estourado";
        alertas.push({
          nivel: s.limite.nivel === "estourado" ? "critico" : "atencao", lojaId: id, loja: nome,
          texto: `${s.nome}: ${fmtNumero(s.usadoMes)} de ${fmtNumero(s.controle.limite_mensal)} ${s.unidade} no mês${bloqueia ? " — bloqueado" : ""}.`,
        });
      }
    }
    if (loja.certificado_validade) {
      const dias = Math.floor((new Date(loja.certificado_validade) - agora) / 86400000);
      if (dias < 0) alertas.push({ nivel: "critico", lojaId: id, loja: nome, texto: "Certificado digital vencido." });
      else if (dias <= DIAS_AVISO_CERTIFICADO) alertas.push({ nivel: "atencao", lojaId: id, loja: nome, texto: `Certificado digital vence em ${dias} dia(s).` });
    }
    if (loja.whatsapp?.robo_ativo && loja.whatsapp.status !== "conectado") {
      alertas.push({ nivel: "atencao", lojaId: id, loja: nome, texto: "Robô ligado, mas o WhatsApp está desconectado." });
    }
    if (num(base.falhas.whatsapp) >= 5 && num(base.falhas.whatsapp) > num(base.usos.whatsapp) * 0.05) {
      alertas.push({ nivel: "atencao", lojaId: id, loja: nome, texto: `${fmtNumero(base.falhas.whatsapp)} mensagens de WhatsApp não foram entregues no período.` });
    }
    if (num(base.falhas.fiscal) > 0) {
      alertas.push({ nivel: "atencao", lojaId: id, loja: nome, texto: `${fmtNumero(base.falhas.fiscal)} nota(s) rejeitada(s) ou com erro no período.` });
    }
    const totalUso = servicos.reduce((t, s) => t + s.uso, 0) + num(base.usos.whatsapp_recebidas);
    return {
      ...loja, servicos, recebidas: num(base.usos.whatsapp_recebidas), custo: base.custo,
      semPreco: [...base.semPreco], tokens: base.tokens, pix: pix.get(chave(id)) || null, totalUso,
    };
  };

  const lojas = (dados.lojas || []).map(linha);
  const plataforma = porLoja.has("plataforma") ? linha({ id: null, nome: "Plataforma (sem empresa)", ativo: true }) : null;
  if (plataforma) lojas.push(plataforma);
  lojas.sort((a, b) => b.custo - a.custo || b.totalUso - a.totalUso || String(a.nome).localeCompare(String(b.nome), "pt-BR"));

  const ordem = { critico: 0, atencao: 1, info: 2 };
  alertas.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);

  const total = (id) => lojas.reduce((t, l) => t + (l.servicos.find((s) => s.id === id)?.uso || 0), 0);
  return {
    lojas, alertas,
    totais: {
      custo: lojas.reduce((t, l) => t + l.custo, 0),
      semPreco: [...new Set(lojas.flatMap((l) => l.semPreco))],
      whatsapp: total("whatsapp"), ia: total("ia_whatsapp") + total("copiloto"), fiscal: total("fiscal"),
      pixPago: (dados.pix || []).reduce((t, p) => t + num(p.valor_pago), 0),
    },
    cotacao: cotacaoDolar(precos),
  };
}

/** Série diária de uma integração no intervalo (dias sem uso entram com zero). */
export function serieDiaria(usos = [], servico, de, ate, lojaId = undefined) {
  const soma = new Map();
  for (const u of usos) {
    if (u.servico !== servico || (lojaId !== undefined && chave(u.loja_id) !== chave(lojaId))) continue;
    soma.set(u.dia, num(soma.get(u.dia)) + num(u.usos));
  }
  const dias = [];
  const d = new Date(`${de}T12:00:00`);
  const fim = new Date(`${ate}T12:00:00`);
  while (d <= fim && dias.length < 367) {
    const iso = dataIso(d);
    dias.push({ dia: iso, valor: soma.get(iso) || 0 });
    d.setDate(d.getDate() + 1);
  }
  return dias;
}

export function csvDoPainel(painel) {
  const cab = ["Empresa", "Integração", "Consumo no período", "Unidade", "Falhas", "Usado no mês", "Limite mensal", "Liberado", "Custo IA estimado (US$) da empresa"];
  const linhas = painel.lojas.flatMap((l) => l.servicos
    .filter((s) => s.uso || s.falhas || s.usadoMes || s.controle)
    .map((s) => [l.nome, s.nome, s.uso, s.unidade, s.falhas, s.usadoMes, s.controle?.limite_mensal ?? "", s.liberado ? "Sim" : "Não", l.custo.toFixed(4).replace(".", ",")]));
  return [cab, ...linhas].map((r) => r.map(celulaCsv).join(";")).join("\r\n");
}
