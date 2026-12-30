// agente.js (banco + envio) com um banco em memória: conversa completa, retomada, lembrete e opt-out.
import { describe, expect, it, vi } from "vitest";
import { criarAgente } from "../../supabase/functions/whatsapp-evolution/agente.js";
import { linkDeVendas, lerPedidoDoLink, textoDoLink } from "../../supabase/functions/whatsapp-evolution/linkVendas.js";
import { lerRetornoIA } from "../../supabase/functions/whatsapp-evolution/retornoFunil.js";

const data = (v) => (typeof v === "string" && /^\d{4}-/.test(v) ? new Date(v).getTime() : v);
function bancoFalso(inicial = {}) {
  const tabelas = structuredClone(inicial);
  let seq = 0;
  const from = (nome) => {
    const linhas = () => (tabelas[nome] ||= []);
    const filtros = [];
    let acao = "select", carga, um = false, contar = false;
    const q = {
      select: (_c, o) => { contar = Boolean(o?.head); return q; },
      insert: (v) => { acao = "insert"; carga = v; return q; },
      update: (v) => { acao = "update"; carga = v; return q; },
      upsert: (v, o) => { acao = "upsert"; carga = { v, chaves: o.onConflict.split(",") }; return q; },
      eq: (k, v) => { const [c, j] = k.split("->>"); filtros.push((l) => (j ? l[c]?.[j] === v : data(l[k]) === data(v))); return q; },
      neq: (k, v) => { filtros.push((l) => l[k] !== v); return q; },
      is: (k) => { filtros.push((l) => l[k] == null); return q; },
      in: (k, v) => { filtros.push((l) => v.includes(l[k])); return q; },
      gt: (k, v) => { filtros.push((l) => l[k] != null && data(l[k]) > data(v)); return q; },
      gte: (k, v) => { filtros.push((l) => l[k] != null && data(l[k]) >= data(v)); return q; },
      lte: (k, v) => { filtros.push((l) => l[k] != null && data(l[k]) <= data(v)); return q; },
      order: () => q,
      limit: () => q,
      single: () => { um = true; return q; },
      maybeSingle: () => { um = true; return q; },
      then: (ok, falha) => Promise.resolve().then(() => {
        let res;
        if (acao === "insert") {
          res = [{ id: ++seq, status: nome === "tab_agente_agendamento" ? "marcado" : undefined, estado: "a_contatar", followups: 0, opcoes: [], criado_em: "2026-12-01T10:00:00Z", ...carga }];
          linhas().push(...res);
        } else if (acao === "upsert") {
          const achada = linhas().find((l) => carga.chaves.every((k) => l[k] === carga.v[k]));
          if (achada) Object.assign(achada, carga.v); else linhas().push({ ...carga.v });
          res = [];
        } else {
          res = linhas().filter((l) => filtros.every((f) => f(l)));
          if (acao === "update") res.forEach((l) => Object.assign(l, carga));
        }
        if (contar) return { count: res.length, error: null };
        return { data: um ? res[0] ? { ...res[0] } : null : res.map((l) => ({ ...l })), error: null };
      }).then(ok, falha),
    };
    return q;
  };
  return { from, tabelas };
}

const AGORA = new Date("2026-12-14T11:00:00-03:00");
const cfg = { loja_id: 1, status: "conectado", robo_ativo: true };
const conversa = { id: 7, jid: "551896992216@s.whatsapp.net" };

function montar(extra = {}) {
  const db = bancoFalso({ tab_agente_config: [{ loja_id: 1, ativo: true, config: {} }], tab_whatsapp_config: [cfg], ...extra });
  const enviados = [];
  const agente = criarAgente({
    db, enviar: async (_c, conv, texto) => { enviados.push({ para: conv.jid, texto }); },
    conversaDe: async (_l, jid) => ({ id: 9, jid }), registrarMensagem: async () => ({ id: 1 }),
    pausaAte: () => "2026-12-14T16:00:00Z", roboPausado: () => false,
  });
  return { db, enviados, agente };
}
const falar = async (agente, texto, telefone = "18996992216") => agente.aoReceber({
  cfg, config: await agente.configDe(1), conversa, telefone, nome: "Ana", texto, agora: AGORA,
});

describe("agente no banco", () => {
  it("do 1º contato à apresentação marcada, confirmada e lembrada", async () => {
    const { db, enviados, agente } = montar();
    for (const t of ["oi", "sim", "Cantina", "Prudente", "bar", "8", "os dois", "papel", "1", "sim"]) await falar(agente, t);
    const [lead] = db.tabelas.tab_agente_lead;
    expect(lead).toMatchObject({ estado: "agendado", estabelecimento: "Cantina", origem: "whatsapp", proxima_acao_em: null });
    expect(db.tabelas.tab_agente_agendamento).toEqual([expect.objectContaining({ status: "confirmado", lead_id: lead.id })]);
    expect(db.tabelas.tab_whatsapp_crm_contato[0]).toMatchObject({ telefone: "18996992216", funil: "captacao", etapa_manual: "interessado" });
    const antes = enviados.length;
    const inicio = new Date(db.tabelas.tab_agente_agendamento[0].inicio);
    await agente.rotina(new Date(inicio.getTime() - 30 * 60_000));
    await agente.rotina(new Date(inicio.getTime() - 29 * 60_000));
    expect(enviados.length).toBe(antes + 1);
    expect(enviados.at(-1).texto).toContain("daqui a pouco");
  });

  it("remarcar desmarca o horário antigo", async () => {
    const { db, agente } = montar();
    for (const t of ["oi", "sim", "Cantina", "Prudente", "bar", "8", "os dois", "papel", "1", "remarcar", "1"]) await falar(agente, t);
    expect(db.tabelas.tab_agente_agendamento.map((a) => a.status)).toEqual(["cancelado", "marcado"]);
  });

  it("cancelar tira o aviso de apresentação marcada do Atendimento", async () => {
    const { db, agente } = montar({ tab_whatsapp_conversa: [{ id: 7 }] });
    for (const t of ["oi", "sim", "Cantina", "Prudente", "bar", "8", "os dois", "papel", "1", "cancelar"]) await falar(agente, t);
    expect(db.tabelas.tab_whatsapp_conversa[0].precisa_equipe_motivo).toBe("Apresentação desmarcada pelo cliente");
  });

  it("faz o 1º contato de quem autorizou, um por execução e dentro do teto do dia", async () => {
    const leads = [1, 2, 3].map((i) => ({ id: 100 + i, loja_id: 1, telefone: `1899999000${i}`, origem: "manual", estado: "a_contatar", followups: 0, consentimento_em: "2026-12-14T09:00:00Z", proxima_acao_em: "2026-12-14T12:00:00Z" }));
    const { enviados, agente } = montar({ tab_agente_lead: leads, tab_agente_config: [{ loja_id: 1, ativo: true, config: { limite_contato_dia: 2 } }] });
    await agente.rotina(AGORA);
    expect(enviados).toHaveLength(1);
    await agente.rotina(AGORA);
    await agente.rotina(AGORA);
    expect(enviados).toHaveLength(2);
    expect(enviados[0].para).toBe("5518999990001@s.whatsapp.net");
  });

  it("não fala com quem pediu para parar, nem pela forma sem o 9", async () => {
    const { enviados, agente } = montar({ tab_whatsapp_crm_contato: [{ loja_id: 1, telefone: "18996992216", nao_contatar: true }] });
    expect(await falar(agente, "oi", "1896992216")).toEqual({ acao: "bloqueado" });
    expect(enviados).toHaveLength(0);
  });

  it("PARAR encerra e desmarca", async () => {
    const { db, agente } = montar();
    for (const t of ["oi", "sim", "Cantina", "Prudente", "bar", "8", "os dois", "papel", "1"]) await falar(agente, t);
    await agente.aoSair({ lojaId: 1, telefone: "18996992216", agora: AGORA });
    expect(db.tabelas.tab_agente_lead[0].estado).toBe("encerrado");
    expect(db.tabelas.tab_agente_agendamento[0].status).toBe("cancelado");
  });

  it("desligado não assume a conversa", async () => {
    const { agente } = montar({ tab_agente_config: [{ loja_id: 1, ativo: false, config: {} }] });
    expect(await agente.configDe(1)).toBeNull();
  });
});

describe("contato da base de CNPJ, sem autorização", () => {
  const fila = (n) => Array.from({ length: n }, (_, i) => ({ id: 200 + i, loja_id: 1, telefone: `1899888${String(i).padStart(4, "0")}`, origem: "captacao", estabelecimento: `Lanches ${i}`, estado: "a_contatar", followups: 0, liberado_em: "2026-12-14T09:00:00Z", proxima_acao_em: "2026-12-14T12:00:00Z", captacao_lead_id: 500 + i }));

  it("nunca recebe a 1ª mensagem sozinho, nem com a chave antiga ainda ligada no banco", async () => {
    const { enviados, agente } = montar({ tab_agente_lead: fila(3), tab_agente_config: [{ loja_id: 1, ativo: true, config: { frio_ativo: true, frio_limite_dia: 10 } }] });
    await agente.rotina(AGORA);
    expect(enviados).toHaveLength(0);
  });
  it("resposta automática não move o cadastro", async () => {
    const lead = { ...fila(1)[0], estado: "apresentado", apresentado_em: "2026-12-14T12:00:00Z", proxima_acao_em: null };
    const { db, enviados, agente } = montar({ tab_agente_lead: [lead] });
    expect(await falar(agente, "Agradecemos o seu contato!", lead.telefone)).toEqual({ acao: "resposta_automatica" });
    expect(enviados).toHaveLength(0);
    expect(db.tabelas.tab_agente_lead[0].estado).toBe("apresentado");
  });
});

describe("funil no mesmo número da loja modelo", () => {
  const LOJA = 9; const VENDAS = 9; // funil centralizado na dona do WhatsApp (Burger Station)
  const cfgLoja = { loja_id: LOJA, status: "conectado", robo_ativo: true };
  const MSG = "Olá, pessoal da Pizzaria Exemplo! Sou o Marco Antônio. Posso te mostrar?";
  const cartao = (id, estado, telefone, extra = {}) => ({ id, loja_id: VENDAS, estado, telefone, origem: "pesquisa", estabelecimento: `Pizzaria ${id}`, cidade: "Araçatuba", segmento: "Pizzaria", mesas: null, canais: null, sistema_atual: null, nome: null, opcoes: [], followups: 0, perfil: {}, proxima_acao_em: null, ...extra });
  const montarFunil = (leads, config = {}) => montar({
    tab_agente_config: [{ loja_id: VENDAS, ativo: true, config: { numero_loja_id: LOJA, horarios: ["09:00", "10:00"], duracao_min: 50, ...config } }],
    tab_whatsapp_config: [cfgLoja], tab_agente_lead: leads,
  });
  const chega = async ({ agente }, texto, { telefone = null, jid = "x@s.whatsapp.net" } = {}) => {
    const dono = await agente.donoDaConversa({ lojaId: LOJA, telefone, jid });
    if (!dono) return "loja";
    return (await agente.aoReceber({ cfg: cfgLoja, config: dono.config, lead: dono.lead, conversa, nome: "", texto, agora: AGORA })).acao;
  };

  it("só quem já foi iniciado no funil fala com o agente; os outros ficam com a loja", async () => {
    const m = montarFunil([cartao(1, "contatado", "18999990001"), cartao(2, "para_contatar", "18999990002"), cartao(3, "encerrado", "18999990003")]);
    expect(await chega(m, "quero um x-burger", { telefone: "18988887777" })).toBe("loja");
    expect(await chega(m, "tem pizza?", { telefone: "18999990002" })).toBe("loja");
    expect(await chega(m, "oi", { telefone: "18999990003" })).toBe("loja");
    expect(m.enviados).toHaveLength(0);
    expect(await chega(m, "sim", { telefone: "18999990001" })).toBe("mesas"); // nome, cidade e segmento já conhecidos
  });

  it("segue a ordem até marcar, identifica-se como assistente uma vez e não mistura dois clientes", async () => {
    const m = montarFunil([cartao(1, "contatado", "18999990001", { nome: "Ana" }), cartao(2, "contatado", "18999990002")]);
    const a = { telefone: "18999990001" }; const b = { telefone: "18999990002" };
    await chega(m, "sim, quero ver", a); await chega(m, "oi", b);
    await chega(m, "10 mesas", a); await chega(m, "pode", b);
    await chega(m, "os dois", a); await chega(m, "só delivery", b);
    await chega(m, "papel", a);
    expect(await chega(m, "1", a)).toBe("agendado");
    const [l1, l2] = m.db.tabelas.tab_agente_lead;
    expect(l1).toMatchObject({ estado: "agendado", mesas: 10, canais: "externo e interno", sistema_atual: "papel" });
    expect(l2).toMatchObject({ estado: "canais", mesas: 0 });
    expect(m.enviados.filter((e) => e.texto.includes("assistente virtual do Marco Antônio"))).toHaveLength(2);
    expect(m.db.tabelas.tab_agente_agendamento).toEqual([expect.objectContaining({ loja_id: VENDAS, lead_id: 1, duracao_min: 50 })]);
  });

  it("a mensagem do Marco marca o contato, mesmo quando o WhatsApp esconde o telefone", async () => {
    const m = montarFunil([cartao(1, "para_contatar", "18999990001", { mensagem_inicial: MSG }), cartao(2, "para_contatar", "18999990002", { mensagem_inicial: "outra" })]);
    expect(await m.agente.aoIniciar({ lojaId: LOJA, telefone: null, jid: "777@lid", texto: "oi mãe", agora: AGORA })).toBe(false);
    expect(await m.agente.aoIniciar({ lojaId: LOJA, telefone: null, jid: "555@lid", texto: `${MSG} `, agora: AGORA })).toBe(true);
    expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "contatado", perfil: { jid: "555@lid" } });
    expect(await chega(m, "sim", { jid: "555@lid" })).toBe("mesas");
    expect(await chega(m, "sim", { jid: "777@lid" })).toBe("loja");
    // Depois disso, se o Marco escrever, é ele assumindo a conversa.
    expect(await m.agente.aoIniciar({ lojaId: LOJA, telefone: null, jid: "555@lid", texto: "deixa comigo", agora: AGORA })).toBe(false);
  });

  it("chama o Marco e se cala; PARAR encerra e devolve a pessoa à loja", async () => {
    const m = montarFunil([cartao(1, "contatado", "18999990001"), cartao(2, "contatado", "18999990002"), cartao(3, "proposta", "18999990003")]);
    await chega(m, "quanto custa?", { telefone: "18999990001" });
    expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "humano" });
    expect(m.enviados.at(-1).texto).toContain("Já avisei o Marco Antônio");
    const n = m.enviados.length;
    await chega(m, "e aí?", { telefone: "18999990001" }); await chega(m, "recebi", { telefone: "18999990003" });
    expect(m.enviados).toHaveLength(n);
    await chega(m, "parar", { telefone: "18999990002" });
    expect(m.db.tabelas.tab_agente_lead[1]).toMatchObject({ estado: "encerrado" });
    expect(await chega(m, "oi", { telefone: "18999990002" })).toBe("loja");
  });

  it("venda fechada: o robô não responde, e PARAR bloqueia sem desfazer a venda", async () => {
    const m = montarFunil([cartao(1, "convertido", "18999990001")]);
    await chega(m, "quero remarcar", { telefone: "18999990001" });
    expect(m.enviados).toHaveLength(0);
    await chega(m, "parar", { telefone: "18999990001" });
    expect(m.db.tabelas.tab_agente_lead[0].estado).toBe("convertido");
    expect(m.db.tabelas.tab_whatsapp_crm_contato).toEqual([expect.objectContaining({ telefone: "18999990001", nao_contatar: true })]);
  });

  describe("mesma pessoa, dois assuntos", () => {
    const TEL = { telefone: "18999990001" };
    const comHora = (inicio, extra = {}) => {
      const m = montarFunil([cartao(1, "agendado", "18999990001", { nome: "Ana", ...extra })]);
      m.db.tabelas.tab_agente_agendamento = [{ id: 500, loja_id: VENDAS, lead_id: 1, status: "marcado", inicio, criado_em: "2026-12-10T08:00:00-03:00" }];
      m.db.tabelas.tab_lojas = [{ id: LOJA, nome: "Loja Exemplo" }];
      return m;
    };
    it("oi antes da apresentação: lembra o horário uma vez e mostra como pedir na loja", async () => {
      const m = comHora("2026-12-15T10:00:00-03:00");
      await chega(m, "Oi, tudo bem?", TEL);
      expect(m.enviados).toHaveLength(1);
      expect(m.enviados[0].texto).toMatch(/Oi, Ana! Sua apresentação.*continua marcada[\s\S]*Loja Exemplo, escreva \*cardápio\*/);
      expect(m.db.tabelas.tab_agente_lead[0].estado).toBe("agendado");
      await chega(m, "oi", TEL);
      expect(m.enviados).toHaveLength(1);
    });
    it("oi depois do horário: responde e avisa no cartão", async () => {
      const m = comHora("2026-12-10T10:00:00-03:00");
      await chega(m, "Oi", TEL);
      expect(m.enviados[0].texto).toContain("Já avisei o Marco Antônio");
      expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "agendado", motivo_equipe: "Escreveu depois do horário marcado: informe o resultado" });
    });
    it("recado antes da apresentação é avisado; agradecimento não gera resposta", async () => {
      const m = comHora("2026-12-15T10:00:00-03:00");
      await chega(m, "obrigado", TEL);
      expect(m.enviados).toHaveLength(0);
      await chega(m, "vou atrasar dez minutos", TEL);
      expect(m.enviados[0].texto).toContain("Recebi, Ana!");
      expect(m.db.tabelas.tab_agente_lead[0].motivo_equipe).toContain("veja a conversa");
    });
    it("remarcar: o horário só muda quando a pessoa escolhe outro; manter e cancelar também valem", async () => {
      const m = comHora("2026-12-15T10:00:00-03:00");
      const ags = () => m.db.tabelas.tab_agente_agendamento.map((a) => a.status);
      await chega(m, "remarcar", TEL);
      expect(ags()).toEqual(["marcado"]);
      expect(m.db.tabelas.tab_agente_lead[0].estado).toBe("agendado");
      expect(m.enviados.at(-1).texto).toMatch(/continua marcada: \*terça, 15\/12 às 10:00\* até você escolher outro/);
      await chega(m, "manter", TEL);
      expect(ags()).toEqual(["marcado"]);
      expect(m.enviados.at(-1).texto).toContain("Combinado");
      await chega(m, "2", TEL); // a oferta já foi encerrada
      expect(ags()).toEqual(["marcado"]);
      await chega(m, "quero mudar o horário", TEL);
      await chega(m, "não posso terça", TEL); // não é escolha
      expect(ags()).toEqual(["marcado"]);
      await chega(m, "1", TEL);
      expect(ags()).toEqual(["cancelado", "marcado"]);
      await chega(m, "remarcar", TEL);
      await chega(m, "cancelar", TEL);
      expect(ags()).toEqual(["cancelado", "cancelado"]);
    });
    it("remarcar e nenhum horário servir: vai para o Marco com o horário antigo de pé", async () => {
      const m = comHora("2026-12-15T10:00:00-03:00");
      for (const t of ["remarcar", "outro", "outro", "nenhum"]) await chega(m, t, TEL);
      expect(m.db.tabelas.tab_agente_agendamento.map((a) => a.status)).toEqual(["marcado"]);
      expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "agendado", motivo_equipe: expect.stringMatching(/remarcar/) });
    });
    it("lembrete que falha tenta 3 vezes e depois avisa no cartão, sem travar o dos outros", async () => {
      const m = comHora("2026-12-14T11:40:00-03:00");
      m.db.tabelas.tab_agente_lead.push({ ...m.db.tabelas.tab_agente_lead[0], id: 2, telefone: "18999990002", perfil: {} });
      m.db.tabelas.tab_agente_agendamento.push({ ...m.db.tabelas.tab_agente_agendamento[0], id: 99, lead_id: 2, inicio: "2026-12-14T14:50:00.000Z" });
      let tentou = 0; const ok = [];
      const agente = criarAgente({ db: m.db, enviar: async (_c, conv, t) => { if (conv.jid.includes("18999990001")) { tentou += 1; throw new Error("sem WhatsApp"); } ok.push(t); },
        conversaDe: async (_l, jid) => ({ id: 9, jid }), registrarMensagem: async () => ({ id: 1 }), pausaAte: () => "", roboPausado: () => false });
      for (let i = 0; i < 6; i++) await agente.rotina(new Date(AGORA.getTime() + i * 5 * 60_000));
      expect(tentou).toBe(3);
      expect(ok).toHaveLength(1);
      expect(m.db.tabelas.tab_agente_lead[0].motivo_equipe).toContain("lembrete");
    });
    it("falou de pedido vai para a loja e volta ao funil quando fala do sistema", async () => {
      const m = comHora("2026-12-15T10:00:00-03:00", { perfil: { cargo: "dona" } });
      const vai = (texto) => m.agente.escreveuParaLoja({ lead: m.db.tabelas.tab_agente_lead[0], texto, agora: AGORA });
      expect(await vai("oi")).toBe(false);
      expect(await vai("quero fazer um pedido")).toBe(true);
      expect(m.db.tabelas.tab_agente_lead[0].perfil).toMatchObject({ cargo: "dona", loja_ate: expect.any(String) });
      expect(await vai("com bacon")).toBe(true);
      expect(await vai("e a apresentação?")).toBe(false);
      expect(m.db.tabelas.tab_agente_lead[0].perfil).toEqual({ cargo: "dona" });
    });
    it("cliente da loja que pergunta do sistema entra no funil; quem quer lanche, não", async () => {
      const m = montarFunil([]);
      const entra = (texto) => m.agente.entradaPeloLink({ lojaId: LOJA, telefone: "18999990009", jid: "z@s.whatsapp.net", nome: "Bia", texto, agora: AGORA });
      expect(await entra("quero um lanche")).toBeNull();
      expect((await entra("quanto custa o Pedido Prime?")).lead).toMatchObject({ estado: "contatado", consentimento_como: "Perguntou do Pedido Prime no WhatsApp da loja" });
    });
  });

  it("resposta automática do estabelecimento não gera conversa entre robôs", async () => {
    const m = montarFunil([cartao(1, "contatado", "18999990001")]);
    expect(await chega(m, "Olá! A Pizzaria agradece seu contato. Faça seu pedido pelo link.", { telefone: "18999990001" })).toBe("resposta_automatica");
    expect(m.enviados).toHaveLength(0);
    expect(m.db.tabelas.tab_agente_lead[0].estado).toBe("contatado");
  });

  it("a rotina lembra pelo número da loja, mas nunca faz o 1º contato", async () => {
    const m = montarFunil([
      cartao(1, "agendado", "18999990001"), cartao(2, "a_contatar", "18999990002", { origem: "site", consentimento_em: "2026-12-14T08:00:00Z", proxima_acao_em: "2026-12-14T09:00:00-03:00" }),
    ]);
    m.db.tabelas.tab_agente_agendamento = [{ id: 1, loja_id: VENDAS, lead_id: 1, status: "marcado", inicio: "2026-12-14T11:40:00-03:00", criado_em: "2026-12-14T08:00:00-03:00", lembrete_hora_em: null, lembrete_vespera_em: null }];
    expect(await m.agente.rotina(AGORA)).toEqual({ enviados: 1 });
    expect(m.enviados[0].texto).toContain("daqui a pouco");
  });

  it("funil desligado ou sem ligação com a loja não muda nada no atendimento", async () => {
    const m = montar({ tab_agente_config: [{ loja_id: 12, ativo: true, config: {} }], tab_agente_lead: [{ ...cartao(1, "contatado", "18999990001"), loja_id: 12 }] });
    expect(await chega(m, "sim", { telefone: "18999990001" })).toBe("loja");
    expect(await m.agente.configDe(12)).not.toBeNull(); // número só de vendas (modo antigo)
    expect(await montarFunil([]).agente.configDe(VENDAS)).toBeNull(); // dividindo o número, o agente nunca toma os pedidos
  });

  it("demonstração liberada: a loja atende até a hora e depois o funil retoma de onde parou", async () => {
    const ate = (min) => ({ demo_ate: new Date(AGORA.getTime() + min * 60_000).toISOString() });
    const m = montarFunil([cartao(1, "agendado", "18999990001", { perfil: ate(60) }), cartao(2, "horario", "18999990002", { perfil: ate(-1) })]);
    const dono = (telefone) => m.agente.donoDaConversa({ lojaId: LOJA, telefone, jid: "x", agora: AGORA });
    expect((await dono("18999990001")).demo).toBe(true);
    expect((await dono("18999990002")).demo).toBe(false);
  });

  it("com o atendimento da loja desligado, a rotina do funil continua", async () => {
    const m = montarFunil([cartao(1, "agendado", "18999990001")]);
    m.db.tabelas.tab_whatsapp_config[0].robo_ativo = false;
    m.db.tabelas.tab_agente_agendamento = [{ id: 1, loja_id: VENDAS, lead_id: 1, status: "marcado", inicio: "2026-12-14T11:40:00-03:00", criado_em: "2026-12-14T08:00:00-03:00", lembrete_hora_em: null, lembrete_vespera_em: null }];
    expect(await m.agente.rotina(AGORA)).toEqual({ enviados: 1 });
  });

  it("contato antigo da lista de CNPJ só entra na conversa depois que o Marco escreve", async () => {
    const m = montarFunil([cartao(1, "a_contatar", "18999990001", { origem: "captacao", proxima_acao_em: "2026-12-14T09:00:00-03:00", liberado_em: "2026-12-14T08:00:00Z" })], { frio_ativo: true });
    expect(await m.agente.rotina(AGORA)).toEqual({ enviados: 0 });
    expect(await chega(m, "quero uma pizza", { telefone: "18999990001" })).toBe("loja");
    expect(await m.agente.aoIniciar({ lojaId: LOJA, telefone: "18999990001", jid: "a@s.whatsapp.net", texto: "Olá!", agora: AGORA })).toBe(true);
    expect(await chega(m, "sim", { telefone: "18999990001" })).toBe("mesas");
  });

  it("1ª mensagem pela tela: envia uma vez, o robô continua e quem recusou não recebe", async () => {
    const m = montarFunil([cartao(1, "para_contatar", "18999990001"), cartao(2, "para_contatar", "18999990002")], {});
    const cfgLoja = { loja_id: LOJA, status: "conectado" };
    const enviar = (leadId) => m.agente.iniciar({ cfg: cfgLoja, lojaId: LOJA, leadId, texto: ` ${MSG} `, agora: AGORA });
    const [a, b] = await Promise.all([enviar(1), enviar(1)]);
    expect([a, b].filter((r) => r.conversa_id)).toHaveLength(1);
    expect(m.enviados).toEqual([expect.objectContaining({ texto: MSG })]);
    expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "contatado", mensagem_inicial: MSG });
    // O WhatsApp devolve o eco com o telefone escondido: continua sendo o mesmo cliente.
    expect(await m.agente.aoIniciar({ lojaId: LOJA, telefone: null, jid: "555@lid", texto: MSG, agora: AGORA })).toBe(true);
    expect(await chega(m, "sim", { jid: "555@lid" })).toBe("mesas");
    m.db.tabelas.tab_captacao_bloqueio = [{ telefone: "18999990002" }];
    expect((await enviar(2)).erro).toContain("não receber contato");
    expect((await enviar(99)).erro).toContain("não encontrado");
  });

  it("1ª mensagem que falha volta o cartão para Para contatar", async () => {
    const db = bancoFalso({ tab_agente_lead: [{ id: 1, loja_id: 1, telefone: "18999990001", estado: "para_contatar" }] });
    const agente = criarAgente({ db, enviar: async () => { throw new Error("fora"); }, conversaDe: async (_l, jid) => ({ id: 9, jid }), registrarMensagem: async () => ({ id: 1 }), pausaAte: () => "", roboPausado: () => false });
    expect((await agente.iniciar({ cfg, lojaId: 1, leadId: 1, texto: "Olá", agora: AGORA })).erro).toContain("Não foi possível enviar");
    expect(db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "para_contatar", contatado_em: null });
  });

  it("a IA conduz com o histórico da conversa; se ela cair, seguem as perguntas fixas", async () => {
    const db = bancoFalso({ tab_whatsapp_mensagem: [{ conversa_id: 7, direcao: "entrada", origem: "cliente", texto: "é no caderno", criado_em: "2026-12-14T10:59:00-03:00" }],
      tab_agente_lead: [{ id: 1, loja_id: 1, telefone: "18999990001", estado: "contatado", origem: "pesquisa", estabelecimento: "Bar X", contatado_em: "2026-12-14T10:00:00-03:00", perfil: {} }] });
    const ditos = []; const pedidos = []; let cai = false;
    const agente = criarAgente({ db, enviar: async (_c, _v, t) => { ditos.push(t); }, conversaDe: async () => conversa, registrarMensagem: async () => ({ id: 1 }), pausaAte: () => "", roboPausado: () => false,
      conversar: async (p) => { pedidos.push(p); if (cai) throw new Error("fora"); return { resposta: "Caderno dá trabalho! Quem cuida disso aí?", acao: "continuar", campos: { sistema_atual: "caderno" }, perfil: {} }; } });
    const config = { loja_id: 1, numero_loja_id: 1, sobre_produto: "PDV", ativo: true };
    const falarCom = (texto) => agente.aoReceber({ cfg, config, conversa, telefone: "18999990001", texto, agora: AGORA });
    await falarCom("é no caderno");
    expect(pedidos[0].historico).toBe("Cliente: é no caderno");
    expect(ditos.slice(0, 2).join(" ")).toMatch(/assistente virtual[\s\S]*Quem cuida disso aí\?/);
    expect(db.tabelas.tab_agente_lead[0]).toMatchObject({ sistema_atual: "caderno", perfil: { trocas: 1 } });
    cai = true;
    await falarCom("Guararapes");
    expect(ditos.at(-1)).toContain("segmento");
  });

  describe("envio automático a quem autorizou", () => {
    const naFila = (id, extra = {}) => cartao(id, "para_contatar", `1899999000${id}`, { mensagem_inicial: `Texto ${id}`, consentimento_em: "2026-12-14T09:00:00-03:00", consentimento_como: "Ligação", proxima_acao_em: "2026-12-14T09:00:00-03:00", ...extra });
    const min = (n) => new Date(AGORA.getTime() + n * 60_000);
    it("só sai ligado, um por vez, no intervalo e até o limite do dia", async () => {
      const desligado = montarFunil([naFila(1)]);
      expect(await desligado.agente.rotina(AGORA)).toEqual({ enviados: 0 });
      expect(desligado.db.tabelas.tab_agente_lead[0].proxima_acao_em).not.toBeNull(); // continua na fila
      const m = montarFunil([naFila(1), naFila(2), naFila(3)], { auto_ativo: true, auto_limite_dia: 2 });
      expect(await m.agente.rotina(AGORA)).toEqual({ enviados: 1 });
      expect(await m.agente.rotina(min(5))).toEqual({ enviados: 0 });
      expect(await m.agente.rotina(min(11))).toEqual({ enviados: 1 });
      expect(await m.agente.rotina(min(30))).toEqual({ enviados: 0 });
      expect(m.enviados.map((e) => e.texto)).toEqual(["Texto 1", "Texto 2"]);
      expect(m.db.tabelas.tab_agente_lead.map((l) => l.estado)).toEqual(["contatado", "contatado", "para_contatar"]);
    });
    it("quem pediu contato no site entra na fila com um texto próprio", async () => {
      const m = montarFunil([naFila(1, { origem: "site", mensagem_inicial: null, nome: "Ana Paula", estabelecimento: "PIZZARIA EXEMPLO LTDA", consentimento_como: "Marcou o aceite no formulário do site" })], { auto_ativo: true });
      expect(await m.agente.rotina(AGORA)).toEqual({ enviados: 1 });
      expect(m.enviados[0].texto).toMatch(/^Oi, Ana! Sou o assistente virtual do Marco Antônio[\s\S]*pediu nosso contato pelo site[\s\S]*Pizzaria Exemplo/);
      expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "contatado", mensagem_inicial: m.enviados[0].texto });
    });
    it("link digitado no formulário do site não vai para a mensagem", async () => {
      const m = montarFunil([naFila(1, { origem: "site", mensagem_inicial: null, nome: "https://golpe.exemplo/x", estabelecimento: "Acesse golpe.exemplo", consentimento_como: "Marcou o aceite no formulário do site" })], { auto_ativo: true });
      await m.agente.rotina(AGORA);
      expect(m.enviados[0].texto).toMatch(/^Oi! Sou o assistente/);
      expect(m.enviados[0].texto).not.toMatch(/golpe|http/);
    });
    it("nunca envia sem autorização, fora do horário, em feriado ou a quem recusou", async () => {
      const m = montarFunil([naFila(1, { consentimento_em: null }), naFila(2, { proxima_acao_em: null }), naFila(3, { estado: "a_contatar", origem: "captacao" })], { auto_ativo: true });
      expect(await m.agente.rotina(AGORA)).toEqual({ enviados: 0 });
      const f = montarFunil([naFila(1)], { auto_ativo: true });
      for (const q of ["2026-12-14T08:30:00-03:00", "2026-12-14T17:05:00-03:00", "2026-12-19T10:00:00-03:00", "2026-12-25T10:00:00-03:00"]) expect(await f.agente.rotina(new Date(q))).toEqual({ enviados: 0 });
      f.db.tabelas.tab_captacao_bloqueio = [{ telefone: "18999990001" }];
      expect(await f.agente.rotina(AGORA)).toEqual({ enviados: 0 });
      expect(f.enviados).toHaveLength(0);
      expect(f.db.tabelas.tab_agente_lead[0]).toMatchObject({ proxima_acao_em: null, motivo_equipe: expect.stringContaining("falhou") });
    });
    it("três falhas no dia pausam o envio", async () => {
      const m = montarFunil([naFila(1), naFila(2), naFila(3), naFila(4)], { auto_ativo: true });
      m.db.tabelas.tab_captacao_bloqueio = [1, 2, 3].map((n) => ({ telefone: `1899999000${n}` }));
      for (const n of [0, 1, 2, 3]) await m.agente.rotina(min(n));
      expect(m.enviados).toHaveLength(0);
      expect(m.db.tabelas.tab_agente_config[0].config).toMatchObject({ auto_ativo: false, auto_pausa_motivo: expect.stringContaining("3 envios") });
    });
  });

  describe("reunião no Google Meet", () => {
    const INICIO = "2026-12-15T12:00:00.000Z";
    const LINK = "https://meet.google.com/abc-defg-hij";
    const comReuniao = (criar) => {
      const db = bancoFalso({ tab_agente_lead: [cartao(1, "horario", "18999990001", { nome: "Ana", opcoes: [INICIO], perfil: { cargo: "dona" } })] });
      const ditos = []; const cancelados = [];
      const agente = criarAgente({ db, enviar: async (_c, _v, t) => { ditos.push(t); }, conversaDe: async () => conversa, registrarMensagem: async () => ({ id: 1 }), pausaAte: () => "", roboPausado: () => false,
        reunioes: { ligado: true, criar, cancelar: async (e) => { cancelados.push(e); } } });
      const config = { loja_id: VENDAS, numero_loja_id: LOJA, ativo: true, duracao_min: 50, dias: [1, 2, 3, 4, 5], horarios: ["09:00", "10:00"], antecedencia_h: 3 };
      const falarCom = (texto) => agente.aoReceber({ cfg: cfgLoja, config, conversa, telefone: "18999990001", texto, agora: AGORA });
      return { db, agente, ditos, cancelados, falarCom, lead: () => db.tabelas.tab_agente_lead[0] };
    };
    it("marca, manda o link com o horário e apaga da agenda se o cliente cancelar", async () => {
      const criar = vi.fn(async ({ inicio }) => ({ link: LINK, evento: "ev1", inicio }));
      const m = comReuniao(criar);
      await m.falarCom("9h");
      expect(criar).toHaveBeenCalledWith(expect.objectContaining({ inicio: INICIO, minutos: 50 }));
      expect(m.ditos).toHaveLength(1);
      expect(m.ditos[0]).toContain(LINK); expect(m.ditos[0]).toContain("às 9h");
      expect(m.lead().perfil).toMatchObject({ cargo: "dona", reuniao: { evento: "ev1" } });
      await m.falarCom("cancelar");
      expect(m.cancelados).toEqual(["ev1"]);
      expect(m.lead().perfil).toEqual({ cargo: "dona" });
    });
    it("Google fora do ar: a apresentação fica marcada e o Marco é avisado; pela tela dá para mandar depois", async () => {
      let fora = true;
      const m = comReuniao(async ({ inicio }) => { if (fora) throw new Error("fora"); return { link: LINK, evento: "ev2", inicio }; });
      m.db.tabelas.tab_whatsapp_conversa = [{ id: conversa.id }];
      await m.falarCom("9h");
      expect(m.lead().estado).toBe("agendado");
      expect(m.ditos[0]).toContain("Marcado"); expect(m.ditos[0]).not.toContain("meet.google");
      expect(m.db.tabelas.tab_whatsapp_conversa[0].precisa_equipe_motivo).toContain("Falta enviar o link");
      expect((await m.agente.enviarLink({ cfg: cfgLoja, lojaId: VENDAS, leadId: 1, agora: AGORA })).erro).toContain("não criou");
      fora = false;
      expect(await m.agente.enviarLink({ cfg: cfgLoja, lojaId: VENDAS, leadId: 1, agora: AGORA })).toEqual({ link: LINK });
      expect(m.ditos.at(-1)).toContain(LINK);
    });
    it("só chama o Google com endereço e chave certos, e recusa link estranho", async () => {
      const { criarReunioes } = await import("../../supabase/functions/whatsapp-evolution/reuniao.js");
      const buscar = vi.fn(async () => ({ json: async () => ({ ok: true, link: "https://golpe.example/x", evento: "e" }) }));
      expect(await criarReunioes({ url: "", chave: "x", buscar }).criar({})).toBeNull();
      expect(await criarReunioes({ url: "https://outro.site/exec", chave: "x", buscar }).criar({})).toBeNull();
      expect(buscar).not.toHaveBeenCalled();
      await expect(criarReunioes({ url: "https://script.google.com/macros/s/A/exec", chave: "x", buscar }).criar({ inicio: INICIO })).rejects.toThrow("link inválido");
    });
  });

  describe("link e QR Code de vendas", () => {
    const LINK = textoDoLink("Instagram");
    const entra = async (m, texto, telefone, extra = {}) => {
      const p = { lojaId: LOJA, telefone, jid: `${telefone}@s.whatsapp.net`, agora: AGORA };
      const dono = await m.agente.donoDaConversa(p) || await m.agente.entradaPeloLink({ ...p, nome: "Ana Paula", texto, ...extra });
      if (!dono) return "loja";
      if (dono.semTelefone) return "sem telefone";
      return (await m.agente.aoReceber({ cfg: cfgLoja, config: dono.config, lead: dono.lead, conversa, nome: "Ana Paula", texto, agora: AGORA })).acao;
    };
    it("reconhece a frase com o canal e não confunde com pedido", () => {
      expect(linkDeVendas("5518999990000", "Panfleto")).toContain("wa.me/5518999990000?text=Oi%21%20Quero");
      expect(linkDeVendas("", "Panfleto")).toBe("");
      expect(lerPedidoDoLink(LINK)).toEqual({ canal: "Instagram", so: true });
      expect(lerPedidoDoLink("oi, queria conhecer o pedido prime")).toEqual({ canal: null, so: true });
      expect(lerPedidoDoLink(`${LINK}\nquanto custa?`).so).toBe(false);
      for (const t of ["quero um x-burger", "quero fazer um pedido", "meu pedido prime chegou frio", "quero o combo prime"]) expect(lerPedidoDoLink(t)).toBeNull();
    });
    it("cria o cartão autorizado e responde uma mensagem curta e direta", async () => {
      const m = montarFunil([]);
      expect(await entra(m, LINK, "18977776666")).toBe("nome");
      expect(m.enviados.map((e) => e.texto)).toEqual(["Oi, Ana! Sou o assistente virtual do Marco Antônio. 😊 Qual é o nome do seu estabelecimento?"]);
      expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ loja_id: VENDAS, origem: "whatsapp", consentimento_como: "Escreveu pelo link de vendas (Instagram)", perfil: { canal: "Instagram" } });
      expect(await entra(m, "Cantina da Ana", "18977776666")).toBe("cidade");
      expect(m.enviados).toHaveLength(2);
      expect(m.enviados[1].texto).not.toContain("assistente virtual"); // não se apresenta de novo
    });
    it("quem estava na lista fria e usou o link passa a ser autorizado, sem duplicar o cartão", async () => {
      const m = montarFunil([cartao(1, "para_contatar", "18999990001", { origem: "captacao" }), cartao(2, "encerrado", "18999990002")]);
      expect(await entra(m, LINK, "18999990001")).toBe("apresentado");
      expect(m.enviados[0].texto).toContain("equipe de Pizzaria 1! Quer ver o sistema funcionando");
      expect(await entra(m, LINK, "18999990002")).toBe("apresentado");
      expect(m.db.tabelas.tab_agente_lead).toHaveLength(2);
      expect(m.db.tabelas.tab_agente_lead[0].consentimento_em).toBeTruthy();
    });
    it("pergunta junto com a frase não recebe a resposta pronta; pedido de comida segue na loja", async () => {
      const m = montarFunil([]);
      expect(await entra(m, "quero uma pizza", "18977775555")).toBe("loja");
      expect(await entra(m, `${LINK} quanto custa?`, "18977776666")).toBe("humano");
      expect(m.enviados.at(-1).texto).toContain("Já avisei o Marco Antônio");
    });
    it("quem já tem horário marcado e volta pelo link recebe o lembrete, mesmo tocando duas vezes", async () => {
      const m = montarFunil([cartao(1, "agendado", "18999990001", { nome: "Ana Paula", perfil: { reuniao: { link: "https://meet.google.com/abc-defg-hij" } } })]);
      m.db.tabelas.tab_agente_agendamento = [{ id: 1, loja_id: VENDAS, lead_id: 1, status: "marcado", inicio: "2026-12-15T12:00:00.000Z" }];
      expect(await entra(m, `${LINK}\n${textoDoLink("Site")}`, "18999990001")).toBe("lembrete_link");
      expect(m.enviados.map((e) => e.texto)).toEqual(["Oi, Ana! Sua apresentação do Pedido Prime continua marcada: *terça, 15/12 às 09:00*.\n📍 https://meet.google.com/abc-defg-hij\n\nSe precisar mudar, escreva *remarcar* ou *cancelar*."]);
      expect(m.db.tabelas.tab_agente_lead[0].estado).toBe("agendado");
    });
    it("se o horário marcado já passou, avisa a equipe em vez de ficar em silêncio", async () => {
      const m = montarFunil([cartao(1, "agendado", "18999990001")]);
      m.db.tabelas.tab_agente_agendamento = [{ id: 1, loja_id: VENDAS, lead_id: 1, status: "marcado", inicio: "2026-12-10T12:00:00.000Z" }];
      m.db.tabelas.tab_whatsapp_conversa = [{ id: conversa.id }];
      expect(await entra(m, LINK, "18999990001")).toBe("equipe");
      expect(m.enviados[0].texto).toContain("Já avisei o Marco Antônio");
      expect(m.db.tabelas.tab_whatsapp_conversa[0].precisa_equipe).toBe(true);
    });
    it("robô desligado, recusa anterior e telefone oculto não criam cartão", async () => {
      const m = montarFunil([]);
      m.db.tabelas.tab_whatsapp_crm_contato = [{ loja_id: VENDAS, telefone: "18977776666", nao_contatar: true }];
      expect(await entra(m, LINK, "18977776666")).toBe("loja");
      expect(await m.agente.entradaPeloLink({ lojaId: LOJA, telefone: null, jid: "1@lid", texto: LINK, agora: AGORA })).toEqual({ semTelefone: true });
      m.db.tabelas.tab_agente_config[0].ativo = false;
      expect(await entra(m, LINK, "18977771111")).toBe("loja");
      expect(m.db.tabelas.tab_agente_lead).toHaveLength(0);
    });
  });

  describe("retorno a quem parou de responder", () => {
    const ini = "2026-12-14T10:00:00-03:00"; // segunda
    const dia = (n, h = 10) => new Date(new Date(ini).getTime() + n * 86400_000 + (h - 10) * 3600_000 + 60_000);
    const ON = { retorno_ativo: true };
    const autorizado = (id, extra = {}) => cartao(id, "contatado", `1899999000${id}`, { contatado_em: ini, consentimento_em: ini, atualizado_em: ini, ...extra });
    const correr = async (m, ate) => { const dias = []; for (let d = 0; d <= ate; d += 1) if ((await m.agente.rotina(dia(d))).enviados) dias.push(d); return dias; };

    it("quem autorizou recebe no máximo 8 mensagens diferentes em 3 meses e vai para Sem interesse", async () => {
      const m = montarFunil([autorizado(1)], ON);
      const dias = await correr(m, 95);
      expect(dias).toHaveLength(8);
      expect(dias[0]).toBe(2);
      expect(dias.at(-1)).toBeLessThan(90);
      expect(new Set(m.enviados.map((e) => e.texto)).size).toBe(8);
      expect(m.enviados.at(-1).texto).toContain("última mensagem");
      expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "encerrado", motivo_equipe: "Sem retorno em 3 meses" });
      expect(m.db.tabelas.tab_whatsapp_crm_contato[0].nao_contatar).toBeUndefined();
      // Escreveu depois de encerrado: volta para o funil, não para a loja.
      expect(await chega(m, "sim, quero ver", { telefone: "18999990001" })).toBe("mesas");
    });
    it("quem não autorizou nem respondeu nunca recebe sozinho: um lembrete e, no fim, Sem interesse", async () => {
      const m = montarFunil([autorizado(1, { consentimento_em: null })], ON);
      expect(await correr(m, 10)).toEqual([]);
      expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ estado: "contatado", motivo_equipe: "Hora do retorno: o texto está pronto", followups: 1 });
      expect(await correr(m, 95)).toEqual([]);
      expect(m.enviados).toHaveLength(0);
      expect(m.db.tabelas.tab_agente_lead[0].estado).toBe("encerrado");
    });
    it("desligado, fora do horário, com o robô desligado ou com quem recusou, nada sai", async () => {
      expect(await correr(montarFunil([autorizado(1)]), 20)).toEqual([]);
      const m = montarFunil([autorizado(1)], ON);
      expect(await m.agente.rotina(dia(2, 8))).toEqual({ enviados: 0 });
      expect(await m.agente.rotina(dia(2, 18))).toEqual({ enviados: 0 });
      expect(await m.agente.rotina(dia(5))).toEqual({ enviados: 0 }); // sábado
      m.db.tabelas.tab_captacao_bloqueio = [{ telefone: "18999990001" }];
      expect(await correr(m, 20)).toEqual([]);
      expect(m.enviados).toHaveLength(0);
    });
    it("um por vez, com intervalo e até 20 por dia", async () => {
      const m = montarFunil(Array.from({ length: 25 }, (_, i) => autorizado(i + 1, { telefone: `189999900${10 + i}`, contatado_em: "2026-12-14T08:00:00-03:00" })), ON);
      const as = (min) => new Date(dia(2, 9).getTime() + min * 60_000);
      await m.agente.rotina(as(0)); await m.agente.rotina(as(5));
      expect(m.enviados).toHaveLength(1);
      for (let t = 10; t < 470; t += 10) await m.agente.rotina(as(t));
      expect(m.enviados).toHaveLength(20);
      expect(new Set(m.enviados.map((e) => e.para)).size).toBe(20);
    });
    it("resposta recomeça a contagem; mensagem do cliente sem resposta ou conversa recente seguram o envio", async () => {
      const m = montarFunil([autorizado(1, { estado: "mesas", consentimento_em: null, ultima_resposta_em: dia(7).toISOString(), followups: 2, perfil: { retorno_em: dia(6).toISOString() } })], ON);
      expect(await m.agente.rotina(dia(8))).toEqual({ enviados: 0 });
      m.db.tabelas.tab_whatsapp_mensagem = [{ conversa_id: 9, direcao: "saida", origem: "atendente", texto: "oi", criado_em: dia(8).toISOString() }];
      expect(await m.agente.rotina(dia(9))).toEqual({ enviados: 0 }); // o Marco falou ontem
      m.db.tabelas.tab_whatsapp_mensagem = [{ conversa_id: 9, direcao: "entrada", origem: "cliente", texto: "e o caixa, como fica?", criado_em: dia(7).toISOString() }];
      expect(await m.agente.rotina(dia(10))).toEqual({ enviados: 0 });
      expect(m.db.tabelas.tab_agente_lead[0].motivo_equipe).toContain("sem resposta");
      m.db.tabelas.tab_whatsapp_mensagem = [{ conversa_id: 9, direcao: "saida", origem: "robo", texto: "São quantas mesas?", criado_em: dia(7).toISOString() }];
      expect(await m.agente.rotina(dia(10))).toEqual({ enviados: 1 });
      expect(m.db.tabelas.tab_agente_lead[0]).toMatchObject({ followups: 1, estado: "mesas", motivo_equipe: null });
    });
    it("não mexe com quem marcou, está com o Marco, em proposta ou desmarcou", async () => {
      const m = montarFunil(["agendado", "humano", "proposta", "realizado", "encerrado", "parado", "para_contatar"].map((e, i) => autorizado(i + 1, { estado: e })), ON);
      expect(await correr(m, 95)).toEqual([]);
      expect(m.db.tabelas.tab_agente_lead.map((l) => l.estado)).toEqual(["agendado", "humano", "proposta", "realizado", "encerrado", "parado", "para_contatar"]);
    });
    it("robô parado por semanas não despeja as mensagens atrasadas", async () => {
      const m = montarFunil([autorizado(1)], ON);
      const dias = [];
      for (let d = 60; d < 80; d += 1) if ((await m.agente.rotina(dia(d))).enviados) dias.push(d);
      expect(dias.length).toBeLessThanOrEqual(4);
      expect(dias.every((d, i) => !i || d - dias[i - 1] >= 3)).toBe(true);
    });
    it("três falhas no dia pausam; o texto da IA com preço é trocado pelo fixo", async () => {
      const db = bancoFalso({ tab_agente_config: [{ loja_id: 9, ativo: true, config: { numero_loja_id: 9, ...ON } }], tab_whatsapp_config: [cfgLoja], tab_agente_lead: [1, 2, 3, 4].map((i) => autorizado(i)) });
      const agente = criarAgente({ db, enviar: async () => { throw new Error("fora"); }, conversaDe: async (_l, jid) => ({ id: 9, jid }), registrarMensagem: async () => ({ id: 1 }), pausaAte: () => "", roboPausado: () => false });
      for (const n of [0, 11, 22, 33]) await agente.rotina(new Date(dia(2).getTime() + n * 60_000));
      expect(db.tabelas.tab_agente_config[0].config).toMatchObject({ retorno_ativo: false, retorno_pausa_motivo: expect.stringContaining("3 envios") });
      expect(db.tabelas.tab_agente_lead.filter((l) => l.motivo_equipe)).toHaveLength(3);
      expect(lerRetornoIA("Oi! Sai por R$ 99 por mês, quer?")).toBeNull();
      expect(lerRetornoIA("Oi, aqui é o Marco, tudo bem?")).toBeNull();
      expect(lerRetornoIA('"Oi, Ana! O caderno ainda dá trabalho no almoço?"')).toBe("Oi, Ana! O caderno ainda dá trabalho no almoço?");
    });
  });
});
