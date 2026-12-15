// Agente de vendas: a conversa do 1º contato até a apresentação marcada, retomadas e lembretes.
import { describe, expect, it } from "vitest";
import {
  decidir, proximaAcao, lembreteDevido, horariosLivres, sugerirHorarios, escolherHorario, sanearConfig,
  horarioDeEnvio, variantesTelefone, rotuloHorario, limparDuvida, NAO_SEI,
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
const ATE_HORARIO = ["oi", "sim", "Cantina da Nona", "Prudente", "no papel"];

describe("texto de apresentação próprio", () => {
  it("ganha o aviso de como parar, sem repetir quando já tem", () => {
    const um = (apresentacao) => decidir({ lead: { estado: "a_contatar" }, texto: "oi", config: { apresentacao } }).respostas[0];
    expect(um("Olá{nome}! Conheça o sistema.")).toContain("responda PARAR");
    expect(um("Olá! Para sair, escreva parar.").match(/parar/gi)).toHaveLength(1);
  });
});

describe("caminho completo até marcar", () => {
  it("apresenta, pergunta três coisas, oferece horários e marca o escolhido", () => {
    const { lead, passos, ultimo } = conversar([...ATE_HORARIO, "2"]);
    expect(passos[0].respostas[0]).toContain("Pedido Prime");
    expect(lead).toMatchObject({ estado: "agendado", estabelecimento: "Cantina da Nona", cidade: "Prudente", sistema_atual: "no papel" });
    expect(passos[4].campos.opcoes).toHaveLength(3);
    expect(ultimo.agendar).toBe(passos[4].campos.opcoes[1]);
    expect(ultimo.respostas[0]).toContain(rotuloHorario(ultimo.agendar));
    expect(ultimo.campos.proxima_acao_em).toBeNull();
  });
  it("saudação junto da resposta não vira o nome do restaurante", () => {
    expect(conversar(["oi", "sim", "boa tarde\nPizzaria Bella"]).lead.estabelecimento).toBe("Pizzaria Bella");
    expect(conversar(["oi", "sim", "oi"]).lead.estado).toBe("nome");
  });
  it("nome e cidade juntos (duas linhas ou vírgula) pulam a pergunta da cidade", () => {
    for (const junto of ["Catarina Teste \nMirandópolis", "Catarina Teste, Mirandópolis"]) {
      expect(conversar(["oi", "sim", junto]).lead).toMatchObject({ estado: "sistema", estabelecimento: "Catarina Teste", cidade: "Mirandópolis" });
    }
  });
  it("vírgula que faz parte do nome ou de endereço não vira cidade", () => {
    for (const nome of ["Pizza, Burger e Cia", "Cantina Bella, 123", "Bella, ok"]) {
      expect(conversar(["oi", "sim", nome]).lead).toMatchObject({ estado: "cidade", estabelecimento: nome });
    }
  });
  it("'já tenho sistema' é resposta válida quando a pergunta é como controla hoje", () => {
    expect(conversar(["oi", "sim", "Bella", "Prudente", "já tenho sistema, mas é ruim"]).lead.estado).toBe("horario");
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
    expect(ultimo.respostas).toEqual(["A partir de R$ X.", expect.stringContaining("nome do seu restaurante")]);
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
    expect(proximaAcao({ lead: vencido(), config, agora: AGORA }).texto).toContain("nome do seu restaurante");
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
