// CRM do WhatsApp — validação pura do que o painel grava (testável, sem rede).
// Usada pela ação "crm_salvar" da Edge Function e espelhada em src/lib/crmWhatsapp.js.

export const ETAPAS_MANUAIS = ["novo", "interessado", "frio", "primeira_compra", "recorrente", "vip", "inativo", "perdido", "apresentacao", "aguardando_retorno", "sem_interesse"];
export const ORIGENS_CONTATO = ["instagram", "indicacao", "cardapio", "google", "balcao", "evento", "outro"];

/** Telefone do CRM = DDD + número (sem 55). Null se inválido. */
export function chaveTelefone(valor) {
  const d = String(valor ?? "").replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d.slice(2);
  return d.length === 10 || d.length === 11 ? d : null;
}

function limparTags(tags) {
  const vistos = new Set();
  const out = [];
  for (const t of Array.isArray(tags) ? tags : []) {
    const tag = String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
    const k = tag.toLowerCase();
    if (!tag || vistos.has(k)) continue;
    vistos.add(k);
    out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * Valida o pedido de gravação. Só entram no resultado os campos enviados
 * (atualização parcial). Retorna { erro } ou { telefone, campos }.
 */
export function validarAnotacaoCrm(body = {}) {
  const telefone = chaveTelefone(body.telefone);
  if (!telefone) return { erro: "Telefone inválido: informe DDD + número." };
  const campos = {};
  if ("etapa_manual" in body) {
    const e = body.etapa_manual;
    if (e !== null && e !== "" && !ETAPAS_MANUAIS.includes(e)) return { erro: "Etapa inválida." };
    campos.etapa_manual = e || null;
  }
  if ("tags" in body) campos.tags = limparTags(body.tags);
  if ("observacao" in body) campos.observacao = String(body.observacao ?? "").trim().slice(0, 1000) || null;
  if ("proximo_contato_em" in body) {
    if (!body.proximo_contato_em) campos.proximo_contato_em = null;
    else {
      const d = new Date(body.proximo_contato_em);
      if (Number.isNaN(d.getTime())) return { erro: "Data do próximo contato inválida." };
      campos.proximo_contato_em = d.toISOString();
    }
  }
  if ("nao_contatar" in body) campos.nao_contatar = body.nao_contatar === true;
  if ("origem_aquisicao" in body) {
    const o = String(body.origem_aquisicao ?? "").trim().toLowerCase();
    if (o && !ORIGENS_CONTATO.includes(o)) return { erro: "Origem inválida." };
    campos.origem_aquisicao = o || null;
  }
  if (Object.keys(campos).length === 0) return { erro: "Nada para salvar." };
  return { telefone, campos };
}

// ── Opt-out / opt-in pelo próprio cliente ───────────────────────
const semAcento = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// Mensagem inteira (sem pontuação/emoji); frase longa nunca conta — evita falso positivo
// em "para de fritar a batata" ou "vou sair mais tarde".
const limpar = (s) => semAcento(s).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const PARAR = /^(parar|pare|sair|stop|descadastrar|descadastra|nao quero (mais )?(receber|mensagens?|contato|propagandas?|promocoes)|nao (me )?(mande|envie|chame) mais( mensagens?)?|pode parar( de (mandar|enviar) mensagens?)?|pare de (me )?(mandar|enviar|chamar)( mensagens?)?|(me )?(tire|tira|remova) (da|dessa) lista|sair da lista)$/;
const VOLTAR = /^(voltar|volta|reativar|quero receber|pode (mandar|enviar|voltar)|quero voltar a receber)$/;

/**
 * O cliente pediu para não receber mais contato da loja? ("PARAR", "SAIR",
 * "não quero receber mensagens"…). Só vale a mensagem INTEIRA, curta.
 * Retorna "parar" | "voltar" | null. "voltar" só faz sentido para quem está bloqueado.
 */
export function detectarOptOut(texto) {
  const t = limpar(texto);
  if (!t || t.length > 60) return null;
  if (PARAR.test(t)) return "parar";
  if (VOLTAR.test(t)) return "voltar";
  return null;
}

export function textoOptOut(nome) {
  return `Tudo bem${nome ? `, ${nome}` : ""}! Não vamos mais te procurar com novidades ou promoções. 🙏\n\nOs avisos dos seus pedidos continuam normalmente, e se quiser pedir é só mandar uma mensagem. Para voltar a receber novidades, responda *VOLTAR*.`;
}

export function textoOptIn(nome) {
  return `Combinado${nome ? `, ${nome}` : ""}! Você voltou a receber nossas novidades. 😊`;
}
