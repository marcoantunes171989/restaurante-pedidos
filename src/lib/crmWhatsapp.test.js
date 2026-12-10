import { describe, expect, it } from "vitest";
import {
  chaveTelefone, classificarContato, classificarTodos, paraAbordar, filaAbordagem, resumoFunil, resumoCaptacao, filtrarContatos, mensagemSugerida, haQuanto,
} from "./crmWhatsapp";

const agora = new Date("2026-12-10T12:00:00Z");
const dias = (n) => new Date(agora.getTime() - n * 86400000).toISOString();
const base = (o = {}) => ({ telefone: "18999990001", pedidos_qtd: 0, pedidos_total: 0, contato_desde: dias(1), ultima_msg_em: dias(1), ...o });

describe("chaveTelefone", () => {
  it("tira o 55 e aceita 10/11 dígitos", () => {
    expect(chaveTelefone("+55 (18) 99999-0001")).toBe("18999990001");
    expect(chaveTelefone("1832221111")).toBe("1832221111");
    expect(chaveTelefone("123")).toBeNull();
  });
});

describe("classificarContato", () => {
  it("sem pedido e sem link → novo contato", () => expect(classificarContato(base(), agora).etapa).toBe("novo"));
  it("abriu o cardápio e não pediu → interessado", () => {
    expect(classificarContato(base({ link_enviado_em: dias(1), link_aberto_em: dias(0.5) }), agora).etapa).toBe("interessado");
  });
  it("recebeu o link e não abriu → novo", () => {
    expect(classificarContato(base({ link_enviado_em: dias(1) }), agora).etapa).toBe("novo");
  });
  it("lead parado há 20 dias → esfriou", () => {
    expect(classificarContato(base({ contato_desde: dias(40), ultima_msg_em: dias(20) }), agora).etapa).toBe("frio");
  });
  it("1 pedido recente → primeira compra", () => {
    expect(classificarContato(base({ pedidos_qtd: 1, pedidos_total: 40, ultimo_pedido_em: dias(2) }), agora).etapa).toBe("primeira_compra");
  });
  it("3 pedidos → recorrente; 5 pedidos ou R$ 500 → vip", () => {
    expect(classificarContato(base({ pedidos_qtd: 3, pedidos_total: 120, ultimo_pedido_em: dias(3) }), agora).etapa).toBe("recorrente");
    expect(classificarContato(base({ pedidos_qtd: 5, pedidos_total: 120, ultimo_pedido_em: dias(3) }), agora).etapa).toBe("vip");
    expect(classificarContato(base({ pedidos_qtd: 2, pedidos_total: 600, ultimo_pedido_em: dias(3) }), agora).etapa).toBe("vip");
  });
  it("cliente sem pedido há 45 dias → inativo (vence vip)", () => {
    expect(classificarContato(base({ pedidos_qtd: 8, pedidos_total: 900, ultimo_pedido_em: dias(45) }), agora).etapa).toBe("inativo");
  });
  it("etapa manual da equipe vence a automática", () => {
    const k = classificarContato(base({ etapa_manual: "perdido" }), agora);
    expect(k).toMatchObject({ etapa: "perdido", auto: false });
  });
  it("regras da loja podem mudar os limites", () => {
    expect(classificarContato(base({ pedidos_qtd: 1, ultimo_pedido_em: dias(10) }), agora, { inativoDias: 7 }).etapa).toBe("inativo");
  });
});

describe("fila de abordagem", () => {
  const todos = classificarTodos([
    base({ telefone: "1", link_enviado_em: dias(2), link_aberto_em: dias(1) }), // interessado
    base({ telefone: "2", pedidos_qtd: 2, pedidos_total: 90, ultimo_pedido_em: dias(60) }), // inativo
    base({ telefone: "3", link_enviado_em: dias(2), link_aberto_em: dias(1), nao_contatar: true }),
    base({ telefone: "4", link_enviado_em: dias(2), link_aberto_em: dias(1), ultima_direcao: "saida", ultima_msg_em: dias(1) }), // já procurado
    base({ telefone: "5", proximo_contato_em: dias(1) }), // retorno vencido
    base({ telefone: "6", pedidos_qtd: 3, pedidos_total: 90, ultimo_pedido_em: dias(2) }), // recorrente ativo
  ], agora);
  it("só entra quem faz sentido e na ordem de prioridade", () => {
    expect(filaAbordagem(todos, agora).map((c) => c.telefone)).toEqual(["5", "1", "2"]);
  });
  it("não contatar e perdido nunca entram", () => {
    expect(paraAbordar({ nao_contatar: true, etapa: "interessado" }, agora)).toBeNull();
    expect(paraAbordar({ etapa: "perdido", proximo_contato_em: dias(1) }, agora)).toBeNull();
  });
  it("retorno agendado no futuro segura a abordagem", () => {
    expect(paraAbordar({ etapa: "interessado", proximo_contato_em: new Date(agora.getTime() + 86400000).toISOString() }, agora)).toBeNull();
  });
});

describe("resumo, filtros e texto", () => {
  const todos = classificarTodos([
    base({ telefone: "1" }), base({ telefone: "2", link_enviado_em: dias(2), link_aberto_em: dias(1) }),
    base({ telefone: "3", pedidos_qtd: 1, pedidos_total: 50, ultimo_pedido_em: dias(2), nome: "Ana Lima", tags: ["Empresa"] }),
    base({ telefone: "4", etapa_manual: "perdido" }),
  ], agora);
  it("conta leads, clientes e conversão", () => {
    const r = resumoFunil(todos);
    expect(r).toMatchObject({ leads: 2, clientes: 1, total: 4 });
    expect(r.conversao).toBeCloseTo(1 / 4);
    expect(r.receita.primeira_compra).toBe(50);
  });
  it("filtra por etapa, busca (nome/telefone/etiqueta) e etiqueta", () => {
    expect(filtrarContatos(todos, { etapa: "interessado" })).toHaveLength(1);
    expect(filtrarContatos(todos, { busca: "ana" })).toHaveLength(1);
    expect(filtrarContatos(todos, { busca: "empresa" })).toHaveLength(1);
    expect(filtrarContatos(todos, { tag: "empresa" })).toHaveLength(1);
  });
  it("mensagem sugerida usa o primeiro nome e o link", () => {
    const m = mensagemSugerida({ etapa: "inativo", nome: "ANA LIMA" }, { loja: "Burger", link: "https://x.com/c" });
    expect(m).toContain("Oi, Ana!");
    expect(m).toContain("Burger");
    expect(m).toContain("https://x.com/c");
  });
  it("haQuanto", () => {
    expect(haQuanto(dias(0), agora)).toBe("hoje");
    expect(haQuanto(dias(1), agora)).toBe("ontem");
    expect(haQuanto(dias(65), agora)).toBe("há 2 meses");
  });
});

describe("funil de captação", () => {
  const lead = (o) => ({ telefone: "18988880001", funil: "captacao", etapa_manual: "apresentacao", apresentado_em: dias(0.1), captado_em: dias(0.1), ultima_direcao: "saida", ultima_msg_em: dias(0.1), ...o });
  it("apresentação recente fica em Apresentação; sem resposta há 1 dia → Aguardando retorno", () => {
    expect(classificarContato(lead(), agora).etapa).toBe("apresentacao");
    expect(classificarContato(lead({ apresentado_em: dias(2) }), agora)).toMatchObject({ etapa: "aguardando_retorno", auto: true });
  });
  it("quem respondeu continua em Apresentação até o servidor mover a etapa", () => {
    expect(classificarContato(lead({ apresentado_em: dias(2), ultima_direcao: "entrada" }), agora).etapa).toBe("apresentacao");
  });
  it("etapas gravadas pelo servidor valem; não contatar → sem interesse", () => {
    expect(classificarContato(lead({ etapa_manual: "interessado" }), agora).etapa).toBe("interessado");
    expect(classificarContato(lead({ etapa_manual: "sem_interesse" }), agora).etapa).toBe("sem_interesse");
    expect(classificarContato(lead({ nao_contatar: true }), agora).etapa).toBe("sem_interesse");
  });
  it("fila: interessado primeiro, depois sem resposta; sem interesse nunca", () => {
    const todos = classificarTodos([
      lead({ telefone: "1", apresentado_em: dias(3), ultima_msg_em: dias(3) }),
      lead({ telefone: "2", etapa_manual: "interessado", ultima_direcao: "entrada", ultima_msg_em: dias(0.5) }),
      lead({ telefone: "3", etapa_manual: "sem_interesse", nao_contatar: true }),
    ], agora);
    expect(filaAbordagem(todos, agora).map((c) => c.telefone)).toEqual(["2", "1"]);
  });
  it("resumo e mensagem sugerida do funil", () => {
    const todos = classificarTodos([lead({ telefone: "1", apresentado_em: dias(3) }), lead({ telefone: "2", etapa_manual: "interessado" }), ...[base()]], agora);
    expect(resumoCaptacao(todos)).toMatchObject({ total: 2, aguardando: 1, interessado: 1 });
    expect(mensagemSugerida({ ...todos[1], nome: "BURGER TOP" })).toContain("demonstração");
    expect(filtrarContatos(todos, { funil: "captacao" })).toHaveLength(2);
  });
});
