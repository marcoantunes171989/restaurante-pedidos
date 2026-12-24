// Agente de vendas: a conversa do 1º contato até a apresentação marcada, retomadas e lembretes.
import { describe, expect, it } from "vitest";
import {
  decidir, proximaAcao, lembreteDevido, horariosLivres, sugerirHorarios, escolherHorario, sanearConfig,
  horarioDeEnvio, ehFeriadoNacional, variantesTelefone, rotuloHorario, limparDuvida, NAO_SEI,
  detectarMesas, detectarCanais, textoPrimeiroContatoFrio,
} from "../../supabase/functions/whatsapp-evolution/agenteVendas.js";

// segunda-feira, 14/12/2026, 11h de Brasília
const AGORA = new Date("2026-12-14T11:00:00-03:00");
const config = { ativo: true };
const novo = () => ({ estado: "a_contatar", nome: "Ana", opcoes: [], followups: 0 });

function conversar(falas, extra = {}) {
  let lead = novo();
  const passos = [];
  for (const texto of falas) {
    const r = decidir({ lead, texto, config, agora: AGORA, ...extra });
    lead = { ...lead, ...r.campos };
    passos.push(r);
  }
  return { lead, passos, ultimo: passos.at(-1) };
}
const ATE_HORARIO = ["oi", "sim", "Cantina da Nona", "Prudente", "lanchonete", "15 mesas", "os dois", "no papel"];

describe("texto de apresentação próprio", () => {
  it("ganha o aviso de como parar, sem repetir quando já tem", () => {
    const um = (apresentacao) => decidir({ lead: { estado: "a_contatar" }, texto: "oi", config: { apresentacao } }).respostas[0];
    expect(um("Olá{nome}! Conheça o sistema.")).toContain("responda PARAR");
    expect(um("Olá! Para sair, escreva parar.").match(/parar/gi)).toHaveLength(1);
  });
});

describe("caminho completo até marcar", () => {
  it("apresenta, pergunta o perfil, oferece horários e marca o escolhido", () => {
    const { lead, passos, ultimo } = conversar([...ATE_HORARIO, "o segundo"]);
    expect(passos[0].respostas[0]).toContain("Pedido Prime");
    expect(lead).toMatchObject({ estado: "agendado", estabelecimento: "Cantina da Nona", cidade: "Prudente", sistema_atual: "no papel", segmento: "lanchonete", mesas: 15, canais: "externo e interno" });
    expect(passos[7].campos.opcoes).toHaveLength(3);
    expect(ultimo.agendar).toBe(passos[7].campos.opcoes[1]);
    expect(ultimo.respostas[0]).toContain("segunda, 14/12, às 16h");
    expect(ultimo.campos.proxima_acao_em).toBeNull();
  });
  it("saudação junto da resposta não vira o nome do restaurante", () => {
    expect(conversar(["oi", "sim", "boa tarde\nPizzaria Bella"]).lead.estabelecimento).toBe("Pizzaria Bella");
    expect(conversar(["oi", "sim", "oi"]).lead.estado).toBe("nome");
  });
  it("nome e cidade juntos (duas linhas ou vírgula) pulam a pergunta da cidade", () => {
    for (const junto of ["Catarina Teste \nMirandópolis", "Catarina Teste, Mirandópolis"]) {
      expect(conversar(["oi", "sim", junto]).lead).toMatchObject({ estado: "segmento", estabelecimento: "Catarina Teste", cidade: "Mirandópolis" });
    }
  });
  it("vírgula que faz parte do nome ou de endereço não vira cidade", () => {
    for (const nome of ["Pizza, Burger e Cia", "Cantina Bella, 123", "Bella, ok"]) {
      expect(conversar(["oi", "sim", nome]).lead).toMatchObject({ estado: "cidade", estabelecimento: nome });
    }
  });
  it("'já tenho sistema' é resposta válida quando a pergunta é como controla hoje", () => {
    expect(conversar(["oi", "sim", "Bella", "Prudente", "pizzaria", "10", "os dois", "já tenho sistema, mas é ruim"]).lead.estado).toBe("horario");
  });
  it("horário que alguém pegou no meio do caminho gera novas opções, sem marcar", () => {
    const { lead } = conversar(ATE_HORARIO);
    const r = decidir({ lead, texto: "1", config, agora: AGORA, ocupados: [lead.opcoes[0]] });
    expect(r.agendar).toBeNull();
    expect(r.campos.opcoes).not.toContain(lead.opcoes[0]);
  });
  it("pedir outro horário avança; na terceira vez chama a equipe", () => {
    let { lead } = conversar(ATE_HORARIO);
    const primeiras = lead.opcoes;
    let r;
    for (let i = 0; i < 3; i += 1) { r = decidir({ lead, texto: "outro", config, agora: AGORA }); lead = { ...lead, ...r.campos }; }
    expect(lead.estado).toBe("humano");
    expect(r.equipe).toMatch(/Nenhum horário/);
    expect(lead.opcoes[0] > primeiras.at(-1)).toBe(true);
  });
});

describe("saídas do fluxo", () => {
  it("sem interesse encerra, bloqueia e não insiste", () => {
    const { lead, ultimo } = conversar(["oi", "não quero"]);
    expect(lead.estado).toBe("encerrado");
    expect(ultimo).toMatchObject({ naoContatar: true, perdido: "Sem interesse" });
    expect(lead.proxima_acao_em).toBeNull();
  });
  it("PARAR com apresentação marcada desmarca", () => {
    const { ultimo } = conversar([...ATE_HORARIO, "1", "parar"]);
    expect(ultimo).toMatchObject({ cancelar: true, naoContatar: true });
  });
  it("pergunta sem resposta vai para a equipe; com resposta, continua o fluxo", () => {
    expect(conversar(["oi", "quanto custa?"]).lead.estado).toBe("humano");
    const { lead, ultimo } = conversar(["oi", "sim", "quanto custa?"], { duvida: "A partir de R$ X." });
    expect(lead.estado).toBe("nome");
    expect(ultimo.respostas).toEqual(["A partir de R$ X.", expect.stringContaining("nome do seu estabelecimento")]);
  });
  it("com a equipe o agente fica calado", () => {
    expect(conversar(["oi", "quero falar com atendente", "alô?"]).ultimo.respostas).toEqual([]);
  });
  it("depois de marcado: confirma, remarca e cancela", () => {
    expect(conversar([...ATE_HORARIO, "1", "sim"]).ultimo.campos.confirmar).toBe(true);
    const remarca = conversar([...ATE_HORARIO, "1", "preciso remarcar"]);
    expect(remarca.ultimo.cancelar).toBe(true);
    expect(remarca.lead.estado).toBe("horario");
    const cancela = conversar([...ATE_HORARIO, "1", "não vou poder"]);
    expect(cancela.ultimo.cancelar).toBe(true);
    expect(cancela.lead.estado).toBe("parado");
  });
});

describe("agenda", () => {
  it("respeita antecedência, dias de atendimento e ocupados", () => {
    const livres = horariosLivres({ config, agora: AGORA });
    expect(rotuloHorario(livres[0])).toBe("segunda, 14/12 às 14:00"); // 10h passou
    expect(livres.every((l) => ![0, 6].includes(new Date(l).getUTCDay()))).toBe(true);
    expect(horariosLivres({ config, agora: AGORA, ocupados: [livres[0]] })).not.toContain(livres[0]);
    expect(sugerirHorarios({ config, agora: AGORA }).map(rotuloHorario)).toEqual(
      ["segunda, 14/12 às 14:00", "segunda, 14/12 às 16:00", "terça, 15/12 às 10:00"]);
  });
  it("não oferece horário nem toma iniciativa em feriado nacional", () => {
    const c = { ...config, dias: [1, 2, 3, 4, 5], horarios: ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00"], duracao_min: 50, dias_a_frente: 14 };
    const livres = horariosLivres({ config: c, agora: new Date("2026-12-24T08:00:00-03:00") }).map(rotuloHorario);
    expect(livres.some((l) => l.includes("24/12"))).toBe(true);
    expect(livres.some((l) => l.includes("28/12"))).toBe(true);
    expect(livres.some((l) => l.includes("25/12") || l.includes("01/01"))).toBe(false);
    expect(["2026-04-03", "2027-03-26", "2028-04-14"].every(ehFeriadoNacional)).toBe(true); // Sexta-feira Santa
    expect(ehFeriadoNacional("2027-03-25")).toBe(false);
    expect(horarioDeEnvio(new Date("2026-12-25T10:00:00-03:00"))).toBe(false);
    expect(horarioDeEnvio(new Date("2026-12-26T10:00:00-03:00"))).toBe(false); // sábado
    expect(horarioDeEnvio(new Date("2026-12-28T10:00:00-03:00"))).toBe(true);
  });
  it("entende número, ordinal, dia e hora", () => {
    const o = sugerirHorarios({ config, agora: AGORA });
    expect(escolherHorario("opção 3", o)).toBe(o[2]);
    expect(escolherHorario("o primeiro", o)).toBe(o[0]);
    expect(escolherHorario("terça", o)).toBe(o[2]);
    expect(escolherHorario("pode ser às 16h", o)).toBe(o[1]);
    expect(escolherHorario("segunda", o)).toBeNull(); // duas opções na segunda
    expect(escolherHorario("9", o)).toBeNull();
  });
  it("saneia a configuração", () => {
    const c = sanearConfig({ horarios: ["25:00", "09:30", "09:30"], dias: [9], max_followups: 50 });
    expect(c.horarios).toEqual(["09:30"]);
    expect(c.dias).toEqual([1, 2, 3, 4, 5]);
    expect(c.max_followups).toBe(3);
  });
});

describe("iniciativa do agente", () => {
  const vencido = (extra) => ({ estado: "nome", nome: "Ana", followups: 0, proxima_acao_em: "2026-12-14T09:00:00-03:00", ...extra });
  it("só fala primeiro com quem autorizou", () => {
    const lead = vencido({ estado: "a_contatar" });
    expect(proximaAcao({ lead, config, agora: AGORA })).toBeNull();
    const a = proximaAcao({ lead: { ...lead, consentimento_em: "2026-12-14T08:00:00Z" }, config, agora: AGORA });
    expect(a.primeiroContato).toBe(true);
    expect(a.campos.estado).toBe("apresentado");
  });
  it("retoma no máximo duas vezes e depois se cala, sem perder o ponto da conversa", () => {
    expect(proximaAcao({ lead: vencido(), config, agora: AGORA }).texto).toContain("nome do seu estabelecimento");
    expect(proximaAcao({ lead: vencido({ followups: 2 }), config, agora: AGORA })).toEqual({ texto: null, campos: { proxima_acao_em: null } });
  });
  it("não envia à noite nem no domingo", () => {
    expect(horarioDeEnvio(new Date("2026-12-14T22:00:00-03:00"))).toBe(false);
    expect(horarioDeEnvio(new Date("2026-12-20T11:00:00-03:00"))).toBe(false);
    expect(proximaAcao({ lead: vencido(), config, agora: new Date("2026-12-14T23:00:00-03:00") })).toBeNull();
  });
  it("lembra na véspera e uma hora antes, uma vez cada", () => {
    const ag = { status: "marcado", inicio: "2026-12-15T10:00:00-03:00", criado_em: "2026-12-10T10:00:00-03:00" };
    expect(lembreteDevido(ag, AGORA)).toBe("vespera");
    expect(lembreteDevido({ ...ag, lembrete_vespera_em: "x" }, AGORA)).toBeNull();
    expect(lembreteDevido(ag, new Date("2026-12-15T09:15:00-03:00"))).toBe("hora");
    expect(lembreteDevido({ ...ag, status: "cancelado" }, AGORA)).toBeNull();
  });
});

describe("apoio", () => {
  it("acha o celular com e sem o 9 e descarta resposta que a IA não sabe", () => {
    expect(variantesTelefone("18996992216")).toEqual(["18996992216", "1896992216"]);
    expect(variantesTelefone("1896992216")).toEqual(["1896992216", "18996992216"]);
    expect(limparDuvida(NAO_SEI)).toBeNull();
  });
});

describe("continuação da mensagem do Marco", () => {
  const lead = { estado: "contatado", origem: "pesquisa", nome: "Ana", estabelecimento: "Pizzaria X", cidade: "Birigui", segmento: "Pizzaria", mesas: null, opcoes: [], perfil: {}, followups: 0 };
  it("cumprimento não vira dúvida e o robô se identifica", () => {
    for (const oi of ["oi tudo bem?", "Bom dia, tudo bom?", "Oi Marco"]) {
      const r = decidir({ lead, texto: oi, config });
      expect(r.equipe).toBeNull();
      expect(r.campos.estado).toBe("apresentado");
      expect(r.respostas[0]).toMatch(/^Oi, Ana, tudo bem\? Sou o assistente virtual do Marco Antônio/);
      expect(r.respostas[0]).toContain("Posso te mostrar");
    }
  });
  it("quem recusa não recebe apresentação do assistente e não é mais chamado", () => {
    const r = decidir({ lead, texto: "não tenho interesse", config });
    expect(r).toMatchObject({ naoContatar: true, campos: { estado: "encerrado" } });
    expect(r.respostas[0]).not.toContain("assistente");
  });
});

describe("perfil colhido na conversa", () => {
  it("pula o que o cliente já contou e anota o segmento pelo nome", () => {
    const { lead } = conversar(["oi", "sim", "Pizzaria Bella", "Prudente, temos 12 mesas e delivery"]);
    expect(lead).toMatchObject({ estado: "canais", segmento: "pizzaria", mesas: 12, perfil: { delivery: true } });
  });
  it("sem mesas: a pergunta dos links fala só de delivery", () => {
    const { lead, ultimo } = conversar(["oi", "sim", "Bella Lanches", "Prudente", "só delivery"]);
    expect(lead).toMatchObject({ estado: "canais", mesas: 0 });
    expect(ultimo.respostas[0]).not.toContain("QR Code");
    expect(conversar(["oi", "sim", "Bella Lanches", "Prudente", "só delivery", "quero"]).lead.canais).toBe("externo (delivery/retirada)");
  });
  it("entende as respostas sobre mesas e links", () => {
    expect([detectarMesas("umas quinze", true), detectarMesas("não temos mesas"), detectarMesas("abrimos às 18", false)]).toEqual([15, 0, null]);
    expect([detectarCanais("os dois"), detectarCanais("só delivery"), detectarCanais("só na mesa"), detectarCanais("ainda não")])
      .toEqual(["externo e interno", "só externo (delivery/retirada)", "só interno (mesas/QR Code)", "sem interesse por agora"]);
  });
  it("resposta que não dá para contar não trava a conversa", () => {
    const { lead } = conversar(["oi", "sim", "Bella Lanches", "Prudente", "depende do dia da feira"]);
    expect(lead).toMatchObject({ estado: "canais", perfil: { mesas_texto: "depende do dia da feira" } });
  });
});

describe("1º contato da captação (lista fria)", () => {
  const frio = (extra) => ({ estado: "a_contatar", origem: "captacao", estabelecimento: "PIZZARIA DO ZE LTDA - ME", cidade: "Presidente Prudente", segmento: "pizzaria", followups: 0, liberado_em: "2026-12-14T08:00:00Z", proxima_acao_em: "2026-12-14T09:00:00-03:00", ...extra });
  const ligado = { ativo: true, frio_ativo: true };

  it("nasce desligado e só sai em dia útil, horário comercial", () => {
    expect(sanearConfig({}).frio_ativo).toBe(false);
    expect(proximaAcao({ lead: frio(), config, agora: AGORA })).toBeNull();
    expect(proximaAcao({ lead: frio(), config: ligado, agora: new Date("2026-12-19T11:00:00-03:00") })).toBeNull(); // sábado
    expect(proximaAcao({ lead: frio({ liberado_em: null }), config: ligado, agora: AGORA })).toBeNull();
  });
  it("diz quem é, de onde veio o número e como sair, sem retomada", () => {
    const a = proximaAcao({ lead: frio(), config: ligado, agora: AGORA });
    expect(a.texto).toContain("*Pizzaria do Ze*");
    expect(a.texto).toContain("CNPJ");
    expect(a.texto).toContain("PARAR");
    expect(a.campos.proxima_acao_em).toBeNull();
    expect(textoPrimeiroContatoFrio("Bella", "Olá {estabelecimento}!")).toContain("PARAR");
    const semResposta = frio({ estado: "apresentado", proxima_acao_em: "2026-12-14T09:00:00-03:00" });
    expect(proximaAcao({ lead: semResposta, config: ligado, agora: AGORA }).texto).toBeNull();
  });
  it("quem responde que sim vai direto ao que falta: mesas, links e sistema", () => {
    let lead = frio({ estado: "apresentado" });
    const falar = (texto) => { const r = decidir({ lead, texto, config: ligado, agora: AGORA }); lead = { ...lead, ...r.campos }; return r; };
    expect(falar("Boa tarde").respostas[0]).toContain("apresentação rápida");
    expect(falar("Sim, pode mandar").respostas[0]).toContain("*mesas*");
    expect(falar("20").respostas[0]).toContain("20 mesas");
    falar("os dois");
    expect(falar("papel").respostas[0]).toContain("Consigo ");
    expect(lead).toMatchObject({ estado: "horario", mesas: 20, canais: "externo e interno" });
  });
  it("ignora resposta automática do estabelecimento", () => {
    const r = decidir({ lead: frio({ estado: "apresentado" }), texto: "Olá! A Pizzaria do Zé agradece seu contato. Faça seu pedido pelo link.", config: ligado, agora: AGORA });
    expect(r).toMatchObject({ ignorar: true, respostas: [], campos: {} });
  });
  it("explica de onde veio o número e para quando reclamam", () => {
    const lead = frio({ estado: "apresentado" });
    expect(decidir({ lead, texto: "como conseguiu meu número?", config: ligado, agora: AGORA }).respostas[0]).toContain("CNPJ");
    for (const texto of ["isso é spam", "não me mande mensagem", "para de mandar, vou denunciar"]) {
      expect(decidir({ lead, texto, config: ligado, agora: AGORA })).toMatchObject({ naoContatar: true, campos: expect.objectContaining({ estado: "encerrado" }) });
    }
  });
});

describe("conversa conduzida pela IA", async () => {
  const { lerConversaIA, iaConduz, decidir: agir, promptConversa } = await import("../../supabase/functions/whatsapp-evolution/agenteVendas.js");
  const lead = { estado: "apresentado", origem: "pesquisa", nome: "Ana", estabelecimento: "Bar X", ultima_resposta_em: "2026-12-14T10:00:00Z", perfil: { jid: "5@lid" } };
  const agora = new Date("2026-12-14T11:00:00-03:00");
  const ia = (o) => lerConversaIA(JSON.stringify({ resposta: "Entendi!", acao: "continuar", dados: {}, ...o }));
  const falar = (texto, o, extra = {}) => agir({ lead: { ...lead, ...extra }, texto, config: {}, agora, ia: ia(o) });

  it("anota o que o cliente contou sem perder o que já estava no cartão", () => {
    const r = falar("sou a dona, temos 12 mesas", { resposta: "Doze mesas dá movimento! Como vocês anotam os pedidos?", dados: { cargo: "dona", mesas: 12, delivery: true, invento: "x" } });
    expect(r.respostas).toEqual(["Doze mesas dá movimento! Como vocês anotam os pedidos?"]);
    expect(r.campos).toMatchObject({ mesas: 12, perfil: { jid: "5@lid", cargo: "dona", delivery: true, trocas: 1 } });
    expect(r.campos.perfil.invento).toBeUndefined();
  });
  it("quem oferece horário é o sistema; quem quer fechar ou pergunta preço vai para o Marco", () => {
    const h = falar("quero ver", { resposta: "Boa! Vamos marcar.", acao: "horarios", pediu_para_ver: true });
    expect(h.campos.estado).toBe("horario"); expect(h.respostas[0]).toMatch(/Consigo .* às \d+h/);
    const cedo = falar("12 mesas", { resposta: "Imagino a correria!", acao: "horarios" });
    expect(cedo.campos.opcoes).toBeUndefined(); expect(cedo.respostas[0]).toContain("Quer ver como ficaria aí?");
    const f = falar("quero contratar", { acao: "fechar" });
    expect(f).toMatchObject({ equipe: "Quer fechar negócio", campos: { estado: "humano", perfil: { quer_fechar: true } } });
    expect(falar("quanto custa", { acao: "marco" }).campos.estado).toBe("humano");
    expect(falar("ok", {}, { perfil: { trocas: 15 } }).campos.estado).toBe("horario");
  });
  it("descarta resposta com preço, que se passa pelo Marco ou fora do formato", () => {
    for (const resposta of ["Custa R$ 199", "São 150 reais por mês", "Tem 20% de desconto", "Aqui é o Marco, tudo bem?", "Não sou robô, pode confiar"]) expect(ia({ resposta })).toBeNull();
    for (const bruto of ["", "oi", "{quebrado", '{"resposta":"x","acao":"apagar"}']) expect(lerConversaIA(bruto)).toBeNull();
  });
  it("parar e recusa são do código; frase do dia a dia não é recusa", () => {
    for (const t of ["parar", "não tenho interesse", "não me mande mais mensagem", "quero falar com um atendente"]) expect(iaConduz(lead, t)).toBe(false);
    for (const t of ["não quero mais perder pedido", "sou atendente", "preciso parar de usar papel", "me tira uma dúvida", "não mandamos nota", "nosso horário de funcionamento é das 18 às 23"]) expect([t, iaConduz(lead, t)]).toEqual([t, true]);
    expect(agir({ lead, texto: "não tenho interesse", config: {}, agora, ia: ia({}) }).campos.estado).toBe("encerrado");
    expect(iaConduz({ ...lead, estado: "humano" }, "oi")).toBe(false);
  });
  it("na 1ª resposta o robô diz que é assistente", () => {
    expect(falar("no caderno", {}, { estado: "contatado" }).respostas[0]).toContain("assistente virtual do Marco Antônio");
    expect(promptConversa("PDV", lead)).toContain("Nunca diga que é o Marco");
  });
  it("um turno, uma mensagem; só se apresenta se a 1ª mensagem não avisou do assistente", () => {
    const avisou = { estado: "contatado", mensagem_inicial: "Oi! Meu assistente virtual te atende na hora." };
    const fluida = falar("Boa tarde", { resposta: "Boa tarde, Ana!\n\nVocês trabalham mais com salão ou entrega?" }, avisou);
    expect(fluida.respostas).toEqual(["Boa tarde, Ana! Vocês trabalham mais com salão ou entrega?"]);
    const semAviso = falar("Boa tarde", { resposta: "Vocês trabalham mais com salão ou entrega?" }, { estado: "contatado" });
    expect(semAviso.respostas).toEqual(["Oi, Ana, tudo bem? Sou o assistente virtual do Marco Antônio. 😊\nVocês trabalham mais com salão ou entrega?"]);
    expect(promptConversa("PDV", { ...lead, ...avisou })).toContain("Não se apresente");
    expect(promptConversa("PDV", { ...lead, estado: "contatado" }, new Date("2026-12-24T15:00:00-03:00"))).toMatch(/"Boa tarde"[\s\S]*Escreva "assistente virtual"/);
    expect(promptConversa("PDV", lead)).toContain("Se perguntarem, confirme"); // perguntou se é robô: diz a verdade
  });
  it("oferta falada: agrupa por dia e entende a resposta em palavras", async () => {
    const { textoHorarios, escolherHorario } = await import("../../supabase/functions/whatsapp-evolution/agenteVendas.js");
    const o = ["2026-12-28T09:00:00-03:00", "2026-12-28T10:00:00-03:00", "2026-12-29T09:00:00-03:00"];
    expect(textoHorarios(o, "Boa!")).toBe("Boa!\n\nConsigo segunda (28/12) às 9h ou às 10h, ou terça (29/12) às 9h. Qual fica melhor para você? Se nenhum servir, me fala que vejo outros.");
    for (const [t, i2] of [["segunda às 10", 1], ["segunda 10", 1], ["10", 1], ["10h", 1], ["terça", 2], ["pode ser na terça", 2], ["2", 1], ["28/12 às 9h", 0], ["o primeiro", 0]]) expect([t, escolherHorario(t, o)]).toEqual([t, o[i2]]);
    for (const t of ["9", "segunda", "às 9h", "pode ser"]) expect([t, escolherHorario(t, o)]).toEqual([t, null]);
    expect(escolherHorario("2", ["2026-12-28T13:00:00-03:00", "2026-12-28T15:00:00-03:00", "2026-12-29T14:00:00-03:00"])).toBe("2026-12-29T14:00:00-03:00");
  });
});
