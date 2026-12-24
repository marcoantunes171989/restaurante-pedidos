import { describe, it, expect } from "vitest";
import {
  segmentoDoLead, normalizarTelefone, cnpjValido, leadDeEstabelecimento, deduplicarLeads, sanearConfig, limiteDoDia,
  dentroDaJanela, planejarFila, criarRng, validarModelo, renderizarModelo, modeloDoLead, avaliarDisjuntor, indicadores,
  MODELO_PADRAO, MODELO_VARIACAO, CONFIG_PADRAO, ENVIO_REAL_LIBERADO,
} from "./captacaoFria";

// 11.222.333/0001-81 é um CNPJ de teste com DV válido
const CNPJ = "11222333000181";
const linha = (o = {}) => {
  const c = Array(30).fill("");
  Object.assign(c, { 0: CNPJ.slice(0, 8), 1: CNPJ.slice(8, 12), 2: CNPJ.slice(12), 3: "1", 4: "PIZZARIA DO ZE", 5: "02", 10: "20150310", 11: "5611201", 19: "SP", 20: "7107", 21: "18", 22: "996992216" });
  return Object.assign(c, o);
};

describe("segmentos", () => {
  it("usa o CNAE e refina pelo nome", () => {
    expect(segmentoDoLead("5611201", "Cantina Bella")).toBe("restaurante");
    expect(segmentoDoLead("5611201", "Pizzaria do Zé")).toBe("pizzaria");
    expect(segmentoDoLead("5611203", "Big Burger")).toBe("hamburgueria");
    expect(segmentoDoLead("4721102", "Pão Quente")).toBe("padaria");
    expect(segmentoDoLead("9999999", "x")).toBeNull();
  });
});

describe("telefone", () => {
  it("aceita celular e marca fixo", () => {
    expect(normalizarTelefone("18", "996992216")).toEqual({ telefone: "18996992216", tipo: "celular" });
    expect(normalizarTelefone("(18)", "3221-1234")).toEqual({ telefone: "1832211234", tipo: "fixo" });
  });
  it("rejeita lixo", () => {
    expect(normalizarTelefone("00", "996992216")).toBeNull();
    expect(normalizarTelefone("18", "999999999")).toBeNull();
    expect(normalizarTelefone("18", "8812345")).toBeNull(); // 7 dígitos
    expect(normalizarTelefone("", "")).toBeNull();
    expect(normalizarTelefone("18", "86992216")).toEqual({ telefone: "18986992216", tipo: "celular" }); // formato antigo da Receita: ganha o 9
    expect(normalizarTelefone("18", "11112222")).toBeNull(); // fora da faixa de celular e de fixo
  });
});

describe("cnpj", () => {
  it("valida dígitos", () => {
    expect(cnpjValido(CNPJ)).toBe(true);
    expect(cnpjValido("11222333000180")).toBe(false);
    expect(cnpjValido("12.ABC.345/01DE-35")).toBe(true); // exemplo oficial da Receita
    expect(cnpjValido("12.ABC.345/01DE-36")).toBe(false);
    expect(cnpjValido("00000000000000")).toBe(false);
  });
});

describe("leadDeEstabelecimento", () => {
  it("monta o lead de linha ativa", () => {
    const r = leadDeEstabelecimento(linha(), { ufs: ["SP"] });
    expect(r.lead).toMatchObject({ cnpj: CNPJ, nome_fantasia: "Pizzaria do Ze".replace("Ze", "Ze"), segmento: "pizzaria", uf: "SP", telefone: "18996992216", email: null });
  });
  it("descarta inativa, CNAE e UF fora, fixo, sem telefone, filial", () => {
    expect(leadDeEstabelecimento(linha({ 5: "08" })).descartado).toBe("situacao_nao_ativa");
    expect(leadDeEstabelecimento(linha({ 11: "4711301" })).descartado).toBe("cnae_fora");
    expect(leadDeEstabelecimento(linha(), { ufs: ["RJ"] }).descartado).toBe("uf_fora");
    expect(leadDeEstabelecimento(linha({ 22: "32211234" })).descartado).toBe("so_telefone_fixo");
    expect(leadDeEstabelecimento(linha({ 21: "", 22: "" })).descartado).toBe("sem_telefone");
    expect(leadDeEstabelecimento(linha({ 3: "2" }), { somenteMatriz: true }).descartado).toBe("filial");
    expect(leadDeEstabelecimento(linha({ 2: "99" })).descartado).toBe("cnpj_invalido");
  });
  it("sem nome fantasia: descarta, ou segue vazio quando o importador vai buscar a razão social", () => {
    expect(leadDeEstabelecimento(linha({ 4: "" })).descartado).toBe("sem_nome");
    expect(leadDeEstabelecimento(linha({ 4: "" }), { permitirSemNome: true }).lead.nome_fantasia).toBe("");
  });
  it("não leva o e-mail da base", () => {
    expect(leadDeEstabelecimento(linha({ 27: "dono@exemplo.com" })).lead.email).toBeNull();
  });
  it("exclui empresário individual por padrão", () => {
    expect(leadDeEstabelecimento(linha(), {}, { naturezaJuridica: "2135" }).descartado).toBe("empresario_individual");
    expect(leadDeEstabelecimento(linha(), { incluirEmpresarioIndividual: true }, { naturezaJuridica: "2135" }).lead).toBeTruthy();
  });
  it("prefere o 2º telefone se for o celular", () => {
    const r = leadDeEstabelecimento(linha({ 22: "32211234", 23: "18", 24: "991234567" }));
    expect(r.lead.telefone).toBe("18991234567");
  });
});

describe("deduplicação", () => {
  const L = (cnpj, telefone) => ({ cnpj, telefone });
  it("tira repetidos, bloqueados e já existentes", () => {
    const r = deduplicarLeads([L("1", "a"), L("2", "a"), L("1", "b"), L("3", "c"), L("4", "d")], { bloqueados: new Set(["c"]), existentes: new Set(["d"]) });
    expect(r.leads).toEqual([L("1", "a")]);
    expect(r.motivos).toMatchObject({ duplicado_telefone: 1, duplicado_cnpj: 1, bloqueado: 1, ja_existente: 1 });
  });
});

describe("configuração", () => {
  it("o padrão é desligado e em simulação", () => {
    expect(CONFIG_PADRAO.envio_ativo).toBe(false);
    expect(sanearConfig().modo).toBe("simulacao");
    expect(ENVIO_REAL_LIBERADO).toBe(false);
  });
  it("modo real é barrado pela trava de código", () => {
    const c = sanearConfig({ modo: "real", envio_ativo: true });
    expect(c.modo).toBe("simulacao");
    expect(c.envio_ativo).toBe(false);
  });
  it("teste liga o envio, mas só quando pedido", () => {
    expect(sanearConfig({ modo: "teste", envio_ativo: true }).envio_ativo).toBe(true);
    expect(sanearConfig({ modo: "teste" }).envio_ativo).toBe(false);
  });
  it("limita valores absurdos", () => {
    const c = sanearConfig({ limite_diario: 5000, intervalo_min_seg: 1, intervalo_max_seg: 2, hora_inicio: "xx", hora_fim: "08:00" });
    expect(c.limite_diario).toBe(50);
    expect(c.intervalo_min_seg).toBe(45);
    expect(c.intervalo_max_seg).toBeGreaterThanOrEqual(60);
    expect(c.hora_inicio).toBe("09:00");
    expect(c.hora_fim).toBe("17:00");
  });
});

describe("aquecimento e janela", () => {
  const cfg = { aquecimento_inicio: "2026-12-14", limite_diario: 30 };
  it("sobe por semana", () => {
    expect(limiteDoDia(cfg, "2026-12-13")).toBe(0);
    expect(limiteDoDia(cfg, "2026-12-14")).toBe(5);
    expect(limiteDoDia(cfg, "2026-12-21")).toBe(10);
    expect(limiteDoDia(cfg, "2026-12-28")).toBe(15);
    expect(limiteDoDia(cfg, "2027-01-04")).toBe(20);
    expect(limiteDoDia(cfg, "2027-02-01")).toBe(30);
  });
  it("sem data de início começa no degrau mínimo", () => {
    expect(limiteDoDia({ limite_diario: 30 }, "2026-12-14")).toBe(5);
    expect(limiteDoDia({ limite_diario: 3 }, "2026-12-14")).toBe(3);
  });
  it("sem aquecimento vale o limite", () => {
    expect(limiteDoDia({ aquecimento_ativo: false, limite_diario: 30 }, "2026-12-14")).toBe(30);
  });
  it("janela comercial em horário de Brasília", () => {
    expect(dentroDaJanela({}, new Date("2026-12-14T13:00:00Z"))).toBe(true); // seg 10:00
    expect(dentroDaJanela({}, new Date("2026-12-14T11:00:00Z"))).toBe(false); // seg 08:00
    expect(dentroDaJanela({}, new Date("2026-12-14T20:30:00Z"))).toBe(false); // seg 17:30
    expect(dentroDaJanela({}, new Date("2026-12-13T14:00:00Z"))).toBe(false); // domingo
  });
});

describe("planejarFila (simulação)", () => {
  const leads = Array.from({ length: 60 }, (_, i) => ({ id: i, telefone: `1899${String(1000000 + i)}`, cnpj: String(i) }));
  const base = { leads, config: { aquecimento_inicio: "2026-12-14", limite_diario: 20 }, agora: new Date("2026-12-14T10:00:00Z"), rng: criarRng(7) };
  it("respeita limite por dia, janela e intervalo mínimo", () => {
    const r = planejarFila({ ...base, dias: 3 });
    expect(r.porDia.map((d) => d.dia)).toEqual(["2026-12-14", "2026-12-15", "2026-12-16"]);
    expect(r.porDia.map((d) => d.planejados)).toEqual([5, 5, 5]);
    const ms = r.itens.map((i) => Date.parse(i.agendado_para));
    for (let i = 1; i < ms.length; i++) if (r.itens[i].dia === r.itens[i - 1].dia) expect(ms[i] - ms[i - 1]).toBeGreaterThanOrEqual(90_000);
    expect(r.itens.every((i) => dentroDaJanela({}, new Date(i.agendado_para)))).toBe(true);
  });
  it("pula fim de semana", () => {
    const r = planejarFila({ ...base, agora: new Date("2026-12-18T15:00:00Z"), dias: 3 }); // sexta
    expect(r.porDia.map((d) => d.dia)).toEqual(["2026-12-18", "2026-12-21", "2026-12-22"]);
  });
  it("desconta o que já saiu hoje e ignora bloqueados", () => {
    const r = planejarFila({ ...base, dias: 1, jaEnviadosHoje: 4, bloqueados: new Set([leads[0].telefone]) });
    expect(r.porDia[0].planejados).toBe(1);
    expect(r.itens[0].lead.id).toBe(1);
  });
  it("não agenda antes da data de início do aquecimento", () => {
    const r = planejarFila({ ...base, agora: new Date("2026-12-11T13:00:00Z"), dias: 1 });
    expect(r.porDia[0].dia).toBe("2026-12-11");
    expect(r.porDia[0].planejados).toBe(0);
  });
});

describe("modelos", () => {
  it("os modelos padrão são válidos", () => {
    expect(validarModelo(MODELO_PADRAO.texto)).toEqual({ ok: true, erros: [] });
    expect(validarModelo(MODELO_VARIACAO.texto).ok).toBe(true);
  });
  it("barra texto sem identificação, sem saída, com link ou spam", () => {
    expect(validarModelo("Oi {nome}, quer um sistema novo para o restaurante? Responda SIM e te explico tudo com calma.").erros.join()).toMatch(/Pedido Prime/);
    expect(validarModelo("Pedido Prime para {nome}: sistema completo para restaurantes. Responda SIM para saber mais sobre os planos.").erros.join()).toMatch(/PARAR/);
    expect(validarModelo(`${MODELO_PADRAO.texto} https://pedidoprime.com.br`).erros.join()).toMatch(/link/);
    expect(validarModelo(`${MODELO_PADRAO.texto} Teste grátis!!`).ok).toBe(false);
    expect(validarModelo("Pedido Prime {zzz} {nome} responda PARAR para sair da lista, obrigado pela atenção hoje.").erros.join()).toMatch(/Variável/);
  });
  it("renderiza e escolhe modelo de forma estável", () => {
    const t = renderizarModelo(MODELO_PADRAO.texto, { nome_fantasia: "Pizzaria do Zé" }, { remetente: "Ana" });
    expect(t).toContain("Pizzaria do Zé");
    expect(t).toContain("Ana");
    expect(t).not.toMatch(/{/);
    const ms = [{ id: 1, ativo: true }, { id: 2, ativo: true }, { id: 3, ativo: false }];
    const l = { cnpj: CNPJ };
    expect(modeloDoLead(ms, l)).toBe(modeloDoLead(ms, l));
    expect(modeloDoLead(ms, l).id).not.toBe(3);
    expect(modeloDoLead([], l)).toBeNull();
  });
});

describe("disjuntor", () => {
  it("pausa por falhas seguidas, opt-out alto ou denúncia", () => {
    expect(avaliarDisjuntor({ enviadas: 3, falhasSeguidas: 3 }).pausar).toBe(true);
    expect(avaliarDisjuntor({ enviadas: 20, optouts: 3 }).pausar).toBe(true);
    expect(avaliarDisjuntor({ enviadas: 100, denuncias: 3 }).pausar).toBe(true);
    expect(avaliarDisjuntor({ enviadas: 20, falhas: 4 }).pausar).toBe(true);
  });
  it("não pausa com amostra pequena ou taxas baixas", () => {
    expect(avaliarDisjuntor({ enviadas: 10, optouts: 3 }).pausar).toBe(false);
    expect(avaliarDisjuntor({ enviadas: 50, optouts: 2, falhas: 1 }).pausar).toBe(false);
  });
});

describe("indicadores", () => {
  it("calcula taxas", () => {
    const r = indicadores({ novo: 100, enviado: 10, respondeu: 4, interessado: 3, convertido: 1, sem_interesse: 1, opt_out: 1 });
    expect(r).toMatchObject({ total: 120, enviadas: 20, respostas: 10, interessados: 4, convertidos: 1, optouts: 1, taxaResposta: 50, taxaOptOut: 5, taxaConversao: 5 });
  });
  it("vazio não quebra", () => {
    expect(indicadores({}).taxaResposta).toBe(0);
  });
});

import { telefonesCompartilhados, classificarRespostaFria } from "./captacaoFria";

describe("telefone compartilhado", () => {
  it("marca número repetido em vários CNPJs (contador)", () => {
    const ls = [..."abcd"].map((c) => ({ cnpj: c, telefone: "18999990000" })).concat([{ cnpj: "z", telefone: "18999990001" }]);
    expect([...telefonesCompartilhados(ls)]).toEqual(["18999990000"]);
    expect(telefonesCompartilhados(ls, 5).size).toBe(0);
  });
});

describe("classificarRespostaFria", () => {
  it.each([
    ["PARAR", "optout"], ["sair", "optout"], ["não tenho interesse", "optout"], ["pode parar de me mandar mensagem", "optout"],
    ["isso é spam, vou denunciar", "denuncia"], ["vou bloquear esse número", "denuncia"],
    ["onde você conseguiu meu número?", "origem"], ["quem é você?", "origem"],
    ["sim", "interesse"], ["quero saber mais", "interesse"], ["quanto custa?", "interesse"],
    ["me chama depois", "depois"], ["trabalhamos com mesas e comandas há anos", "duvida"], ["", "vazio"],
  ])("%s → %s", (t, esperado) => expect(classificarRespostaFria(t)).toBe(esperado));
});
