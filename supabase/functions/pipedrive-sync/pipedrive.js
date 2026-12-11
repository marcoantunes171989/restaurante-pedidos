// Integração com o Pipedrive (CRM de vendas do Pedido Prime) — regras PURAS e cliente com fetch injetado.
//
// Sentido: Pedido Prime → Pipedrive para leads que JÁ RESPONDERAM (interessado/respondeu); nunca a lista
// fria inteira (minimização de dados e custo). Pipedrive → Pedido Prime: quando o negócio é ganho/perdido,
// o status do lead acompanha (convertido / sem_interesse), sem mexer em quem pediu para sair.
//
// Autenticação: token da conta no segredo PIPEDRIVE_API_TOKEN (header x-api-token). Nunca vai para o banco.
// Referência da API: https://developers.pipedrive.com/docs/api/v1

export const BASE_PADRAO = "https://api.pipedrive.com/v1";

/** Só entram no Pipedrive leads que interagiram e não pediram para sair. */
export const STATUS_QUE_VAO = ["respondeu", "interessado"];

export class ErroPipedrive extends Error {
  constructor(mensagem, { status = 0, limite = false } = {}) {
    super(mensagem);
    this.name = "ErroPipedrive";
    this.status = status;
    this.limite = limite; // 429: parar e tentar depois
  }
}

const so = (s) => String(s ?? "").replace(/\D/g, "");

/** Telefone no formato internacional que o Pipedrive entende (+55DDDNÚMERO). */
export function telefoneE164(tel) {
  const d = so(tel);
  if (d.length === 10 || d.length === 11) return `+55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return `+${d}`;
  return "";
}

export function montarOrganizacao(lead) {
  return { name: String(lead.nome_fantasia || "Estabelecimento").slice(0, 150) };
}

export function montarPessoa(lead, orgId) {
  const fone = telefoneE164(lead.telefone);
  return {
    name: String(lead.nome_fantasia || "Contato").slice(0, 150),
    ...(orgId ? { org_id: orgId } : {}),
    ...(fone ? { phone: [{ value: fone, primary: true, label: "mobile" }] } : {}),
  };
}

export function montarNegocio(lead, { pipelineId, stageId, personId, orgId }) {
  return {
    title: `${String(lead.nome_fantasia || "Lead").slice(0, 120)} — Pedido Prime`,
    person_id: personId,
    ...(orgId ? { org_id: orgId } : {}),
    ...(pipelineId ? { pipeline_id: pipelineId } : {}),
    ...(stageId ? { stage_id: stageId } : {}),
  };
}

const ROTULO_SEGMENTO = { restaurante: "Restaurante", lanchonete: "Lanchonete", bar: "Bar", padaria: "Padaria", marmitaria: "Marmitaria", buffet: "Bufê", food_truck: "Food truck", pizzaria: "Pizzaria", hamburgueria: "Hamburgueria", acaiteria: "Açaí e sorvetes", churrascaria: "Churrascaria", japonesa: "Japonesa", pastelaria: "Pastelaria" };

/** Nota com a origem do lead (transparência: de onde veio e quando). */
export function montarNota(lead) {
  const linhas = [
    "Lead do Pedido Prime (captação por WhatsApp).",
    `Origem: ${lead.origem === "cnpj_rfb" ? "base pública de CNPJ (Receita Federal)" : (lead.origem || "—")}${lead.fonte_data ? `, extração de ${lead.fonte_data}` : ""}`,
    `Segmento: ${ROTULO_SEGMENTO[lead.segmento] || lead.segmento || "—"}${lead.cnae_principal ? ` (CNAE ${lead.cnae_principal})` : ""}`,
    `Cidade: ${lead.municipio || "—"}${lead.uf ? `/${lead.uf}` : ""}`,
    lead.cnpj ? `CNPJ: ${lead.cnpj}` : "",
    `Situação no funil: ${lead.status || "—"}`,
  ];
  return linhas.filter(Boolean).join("\n");
}

/** Quem pode ir: respondeu/interessou, ainda sem negócio e fora da lista de bloqueio. */
export function leadsPendentes(leads, bloqueados = new Set()) {
  return (leads || []).filter((l) => STATUS_QUE_VAO.includes(l.status) && !l.pipedrive_deal_id && l.telefone && !bloqueados.has(l.telefone));
}

/**
 * Status do lead a partir do evento do webhook do Pipedrive (v1: current; v2: data).
 * Devolve { status } ou null (nada a fazer). Nunca reverte opt_out.
 */
export function statusDoEvento(evento, statusAtual) {
  if (statusAtual === "opt_out") return null;
  const neg = evento?.current ?? evento?.data ?? null;
  const s = neg?.status;
  if (s === "won" && statusAtual !== "convertido") return { status: "convertido" };
  if (s === "lost" && !["sem_interesse", "convertido"].includes(statusAtual)) return { status: "sem_interesse" };
  return null;
}

/** Cliente HTTP mínimo (fetch injetado → testável). */
export function criarPipedrive({ token, base = BASE_PADRAO, fetchFn = globalThis.fetch, timeoutMs = 15000 }) {
  if (!token) throw new ErroPipedrive("Token do Pipedrive não configurado (segredo PIPEDRIVE_API_TOKEN).");
  async function chamar(metodo, caminho, corpo) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    let r;
    try {
      r = await fetchFn(`${base}${caminho}`, {
        method: metodo, signal: ctl.signal,
        headers: { "x-api-token": token, "Content-Type": "application/json", Accept: "application/json" },
        ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      });
    } catch (e) {
      throw new ErroPipedrive(`Pipedrive não respondeu: ${e?.message || e}`);
    } finally { clearTimeout(t); }
    let dados = null;
    try { dados = await r.json(); } catch { /* corpo vazio */ }
    if (r.status === 429) throw new ErroPipedrive("Limite de requisições do Pipedrive atingido.", { status: 429, limite: true });
    if (!r.ok || dados?.success === false) throw new ErroPipedrive(String(dados?.error || dados?.message || `Erro ${r.status} no Pipedrive`).slice(0, 200), { status: r.status });
    return dados;
  }
  return {
    async pipelines() {
      const r = await chamar("GET", "/pipelines");
      return (r.data || []).map((p) => ({ id: p.id, nome: p.name }));
    },
    async etapas(pipelineId) {
      const r = await chamar("GET", `/stages?pipeline_id=${encodeURIComponent(pipelineId)}`);
      return (r.data || []).map((e) => ({ id: e.id, nome: e.name, ordem: e.order_nr }));
    },
    /** Pessoa já existente com este telefone (evita duplicar). */
    async pessoaPorTelefone(telefone) {
      const fone = telefoneE164(telefone);
      if (!fone) return null;
      const r = await chamar("GET", `/persons/search?term=${encodeURIComponent(fone)}&fields=phone&exact_match=true&limit=1`);
      const item = r.data?.items?.[0]?.item;
      return item ? { id: item.id, orgId: item.organization?.id ?? null } : null;
    },
    async criarOrganizacao(lead) { return (await chamar("POST", "/organizations", montarOrganizacao(lead))).data.id; },
    async criarPessoa(lead, orgId) { return (await chamar("POST", "/persons", montarPessoa(lead, orgId))).data.id; },
    async criarNegocio(lead, opc) { return (await chamar("POST", "/deals", montarNegocio(lead, opc))).data.id; },
    async criarNota(lead, { dealId, personId }) {
      await chamar("POST", "/notes", { content: montarNota(lead), deal_id: dealId, person_id: personId });
    },
    /** Assina o webhook de negócio atualizado (ganho/perdido). */
    async registrarWebhook({ url, usuario, senha }) {
      const r = await chamar("POST", "/webhooks", { subscription_url: url, event_action: "updated", event_object: "deal", http_auth_user: usuario, http_auth_password: senha });
      return r.data?.id ?? null;
    },
  };
}

/**
 * Envia os leads pendentes. `gravar(leadId, campos)` salva os ids no banco.
 * Idempotente: quem já tem negócio não é tocado; falha em um lead não derruba os outros;
 * 429 interrompe o lote (continua na próxima rodada).
 */
export async function sincronizarLeads({ leads, cliente, config = {}, gravar, bloqueados = new Set(), limite = 25, agora = () => new Date().toISOString() }) {
  const lote = leadsPendentes(leads, bloqueados).slice(0, Math.max(1, limite));
  const relatorio = { tentados: lote.length, enviados: 0, jaExistiam: 0, falhas: [], interrompido: false, restantes: 0 };
  for (let i = 0; i < lote.length; i++) {
    const lead = lote[i];
    try {
      let pessoa = await cliente.pessoaPorTelefone(lead.telefone);
      if (pessoa) relatorio.jaExistiam += 1;
      let orgId = pessoa?.orgId ?? null;
      if (!pessoa) {
        orgId = await cliente.criarOrganizacao(lead);
        pessoa = { id: await cliente.criarPessoa(lead, orgId), orgId };
      }
      const dealId = await cliente.criarNegocio(lead, { pipelineId: config.pipelineId, stageId: config.stageId, personId: pessoa.id, orgId });
      await cliente.criarNota(lead, { dealId, personId: pessoa.id }).catch(() => {}); // a nota é opcional
      await gravar(lead.id, { pipedrive_person_id: pessoa.id, pipedrive_deal_id: dealId, pipedrive_sync_em: agora() });
      relatorio.enviados += 1;
    } catch (e) {
      relatorio.falhas.push({ lead_id: lead.id, erro: String(e?.message || e).slice(0, 160) });
      if (e?.limite) { relatorio.interrompido = true; relatorio.restantes = lote.length - i - 1; break; }
    }
  }
  return relatorio;
}
