import { describe, it, expect, vi } from "vitest";
import {
  capitalizarNome, nomeDitoNaMensagem, nomeComoResposta, nomeDeTratamento, linkRecente, contemLinkCardapio,
  formatarWhatsapp, tempoDigitando, saudacaoDoHorario, boasVindasRobo, textoNomeRegistrado, textoNomeAlterado,
  textoAudioSemTranscricao, textoChamandoEquipe, textoNaoEntendiRobo, LINK_INTERVALO_MIN,
} from "../../supabase/functions/whatsapp-evolution/humano.js";
import { transcreverAudio, base64ParaBytes } from "../../supabase/functions/whatsapp-evolution/transcricao.js";
import { montarContextoTurno, montarSystemPrompt, FERRAMENTAS_IA, conversarComIA } from "../../supabase/functions/whatsapp-evolution/ia.js";

describe("nome do cliente", () => {
  it("capitaliza com preposições minúsculas", () => {
    expect(capitalizarNome("  ANA   maria DA silva ")).toBe("Ana Maria da Silva");
  });
  it.each([
    ["Oi, me chamo Ana Paula", "Ana Paula"],
    ["meu nome é joão", "João"],
    ["pode me chamar de Ju", "Ju"],
    ["Pode me chamar de Ju por favor", "Ju"],
    ["me chama de Marquinhos", "Marquinhos"],
    ["prefiro ser chamada de Bia", "Bia"],
    ["sou o Pedro", "Pedro"],
  ])("'%s' → %s", (msg, nome) => expect(nomeDitoNaMensagem(msg)).toBe(nome));
  it("não confunde frases comuns com nome", () => {
    expect(nomeDitoNaMensagem("quero um x-bacon")).toBeNull();
    expect(nomeDitoNaMensagem("sou eu de novo, cadê meu pedido 123")).toBeNull();
  });
  it("resposta curta depois da pergunta do nome", () => {
    expect(nomeComoResposta("Marco")).toBe("Marco");
    expect(nomeComoResposta("é o Marco!")).toBe("Marco");
    expect(nomeComoResposta("marco antunes")).toBe("Marco Antunes");
    expect(nomeComoResposta("ok")).toBeNull();
    expect(nomeComoResposta("boa noite")).toBeNull();
    expect(nomeComoResposta("cardápio")).toBeNull();
    expect(nomeComoResposta("quero 2 lanches e uma coca")).toBeNull();
  });
  it("tratamento: o que o cliente pediu vence o cadastro; cadastro usa o primeiro nome", () => {
    expect(nomeDeTratamento({ conversa: { nome_preferido: "Ju" }, cliente: { nome: "Juliana Souza" } })).toBe("Ju");
    expect(nomeDeTratamento({ conversa: {}, cliente: { nome: "JULIANA SOUZA" } })).toBe("Juliana");
    expect(nomeDeTratamento({ conversa: {}, cliente: { nome: "Cliente" } })).toBeNull();
    expect(nomeDeTratamento({})).toBeNull();
  });
});

describe("link do cardápio sem repetir", () => {
  it("considera recente dentro do intervalo", () => {
    const agora = new Date("2026-12-01T12:00:00Z");
    expect(linkRecente({ link_enviado_em: "2026-12-01T11:00:00Z" }, agora)).toBe(true);
    expect(linkRecente({ link_enviado_em: new Date(agora - (LINK_INTERVALO_MIN + 1) * 60000).toISOString() }, agora)).toBe(false);
    expect(linkRecente({}, agora)).toBe(false);
    expect(contemLinkCardapio("veja https://x.com/cardapio?e=HAM")).toBe(true);
    expect(contemLinkCardapio("sem link")).toBe(false);
  });
});

describe("formatação WhatsApp", () => {
  it("converte markdown de site para o padrão do WhatsApp", () => {
    const t = formatarWhatsapp("## Nosso cardápio\n\n**X-Bacon** custa R$ 28,90   \n- Coca\n\n\n\nVeja [aqui](https://x.com/cardapio?e=HAM)");
    expect(t).toBe("*Nosso cardápio*\n\n*X-Bacon* custa R$ 28,90\n• Coca\n\nVeja aqui: https://x.com/cardapio?e=HAM");
  });
  it("tempo de digitando cresce com o texto, com limites", () => {
    expect(tempoDigitando("oi")).toBe(1244);
    expect(tempoDigitando("x".repeat(2000))).toBe(6500);
  });
  it("saudação pelo horário de Brasília", () => {
    expect(saudacaoDoHorario(new Date("2026-12-01T12:00:00Z"))).toBe("Bom dia");
    expect(saudacaoDoHorario(new Date("2026-12-01T18:00:00Z"))).toBe("Boa tarde");
    expect(saudacaoDoHorario(new Date("2026-12-01T23:30:00Z"))).toBe("Boa noite");
  });
});

describe("textos humanizados do robô sem IA", () => {
  const loja = { nome: "Burger Station" };
  const agora = new Date("2026-12-01T23:30:00Z");
  it("primeira conversa: cumprimenta, pergunta o nome e manda o link uma vez", () => {
    const t = boasVindasRobo({ loja, nome: null, link: "L", mostrarLink: true, perguntarNome: true, agora });
    expect(t.startsWith("Boa noite! 😊")).toBe(true);
    expect(t).toContain("como você gostaria de ser chamado(a)?");
    expect(t).toContain("L");
  });
  it("cliente conhecido: chama pelo nome e não repete o link", () => {
    const t = boasVindasRobo({ loja, nome: "Marco", link: "L", mostrarLink: false, perguntarNome: false, agora });
    expect(t.startsWith("Boa noite, Marco! 😊")).toBe(true);
    expect(t).not.toContain("chamado(a)");
    expect(t).not.toContain("\nL");
  });
  it("demais textos", () => {
    expect(textoNomeRegistrado("Ju", { link: "L", mostrarLink: false })).toContain("Prazer, Ju!");
    expect(textoNomeAlterado("Ju")).toContain("vou te chamar assim");
    expect(textoAudioSemTranscricao("Ju")).toMatch(/^Ju, desculpa/);
    expect(textoChamandoEquipe(null)).toContain("Já chamei alguém da nossa equipe");
    expect(textoNaoEntendiRobo({ nome: "Ju" })).toContain("alguém da equipe verificar");
  });
});

describe("IA humanizada", () => {
  it("system prompt traz as regras de tom, honestidade, equipe e link", () => {
    const prompt = montarSystemPrompt({
      loja: { nome: "Burger", config_externo: {} }, cardapioTexto: "CARD", link: "https://x/cardapio?e=B", pedeEnderecoCompleto: false,
    });
    const REGRAS_ESPERADAS = [
      "acompanhe o tom dele",
      "nunca discuta",
      "vai verificar com a equipe",
      "Nunca afirme ser humano",
      "Nunca mande o link em toda mensagem",
      "UM asterisco",
      "[áudio]",
    ];
    for (const regra of REGRAS_ESPERADAS) expect(prompt).toContain(regra);
  });
  it("contexto do turno: nome, cliente conhecido, link e áudio", () => {
    const c = montarContextoTurno({
      agora: new Date("2026-12-01T23:30:00Z"), nomeTratamento: "Ju", origemNome: "preferido",
      cliente: { pedidos_total: 3, ultimo_pedido_itens: ["2x X-Bacon"] }, linkEnviadoRecente: true, audio: true, primeiraConversa: false,
    });
    expect(c).toContain("Chame o cliente de: Ju");
    expect(c).toContain("3 pedido(s)");
    expect(c).toContain("2x X-Bacon");
    expect(c).toContain("JÁ foi enviado");
    expect(c).toContain("áudio");
    expect(c).toContain("não cumprimente de novo");
    expect(montarContextoTurno({ perguntarNome: true })).toContain("pergunte com delicadeza como ele gostaria de ser chamado");
  });
  it("novas ferramentas: definir nome e encaminhar para a equipe", async () => {
    expect(FERRAMENTAS_IA.map((f) => f.name)).toEqual(expect.arrayContaining(["definir_nome_cliente", "encaminhar_para_equipe"]));
    const respostas = [
      { stop_reason: "tool_use", content: [{ type: "tool_use", id: "a", name: "definir_nome_cliente", input: { nome: "Ju" } }, { type: "tool_use", id: "b", name: "encaminhar_para_equipe", input: { motivo: "reembolso" } }] },
      { stop_reason: "end_turn", content: [{ type: "text", text: "Combinado, Ju! Vou verificar com a equipe." }] },
    ];
    const client = { beta: { messages: { create: vi.fn(async () => respostas.shift()) } } };
    const definirNome = vi.fn(async () => ({ ok: true }));
    const encaminharEquipe = vi.fn(async () => ({ ok: true }));
    const r = await conversarComIA({ client, system: "S", historico: [], texto: "me chama de Ju, quero reembolso", acoes: { definirNome, encaminharEquipe } });
    expect(definirNome).toHaveBeenCalledWith({ nome: "Ju" });
    expect(encaminharEquipe).toHaveBeenCalledWith({ motivo: "reembolso" });
    expect(r.resposta).toContain("Ju");
  });
});

describe("transcrição de áudio", () => {
  const audioB64 = btoa(String.fromCharCode(...new Uint8Array(500).fill(7)));
  it("sem chave não chama nada", async () => {
    const fetchFn = vi.fn();
    expect(await transcreverAudio({ base64: audioB64, mimetype: "audio/ogg", apiKey: "", fetchFn })).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("envia o arquivo em português e devolve o texto", async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, json: async () => ({ text: " quero um x-bacon " }) }));
    const t = await transcreverAudio({ base64: `data:audio/ogg;base64,${audioB64}`, mimetype: "audio/ogg; codecs=opus", apiKey: "k", fetchFn });
    expect(t).toBe("quero um x-bacon");
    const [, init] = fetchFn.mock.calls[0];
    expect(init.headers.Authorization).toBe("Bearer k");
    expect(init.body.get("language")).toBe("pt");
    expect(init.body.get("model")).toBe("whisper-1");
    expect(init.body.get("file").name).toBe("audio.ogg");
  });
  it("falha do serviço ou áudio vazio → null", async () => {
    expect(await transcreverAudio({ base64: audioB64, apiKey: "k", fetchFn: async () => ({ ok: false }) })).toBeNull();
    expect(await transcreverAudio({ base64: "AAAA", apiKey: "k", fetchFn: vi.fn() })).toBeNull();
    expect(base64ParaBytes("data:audio/ogg;base64,AQID")).toEqual(new Uint8Array([1, 2, 3]));
  });
});

// Os módulos abaixo são carregados sob demanda, como o restante da suíte da função de borda.
const MODULO_HUMANO = "../../supabase/functions/whatsapp-evolution/humano.js";
const MODULO_ROBO = "../../supabase/functions/whatsapp-evolution/robo.js";
const carregarHumano = () => import(MODULO_HUMANO);
const carregarRobo = () => import(MODULO_ROBO);

describe("link curto da conversa e situação do link", () => {
  it("gera o link curto da conversa e o reconhece dentro de um texto", async () => {
    const { linkCardapio, novoCodigoLink } = await carregarRobo();
    const BASE = "https://h.pedidoprime.com.br";
    expect(linkCardapio(`${BASE}/`, "HAM", "k3x9Qa7p")).toBe(`${BASE}/c/HAM/k3x9Qa7p`);
    expect(linkCardapio(BASE, "HAM")).toBe(`${BASE}/cardapio?e=HAM`);
    const FORMATO_DO_CODIGO = /^[A-Za-z0-9]{8}$/;
    expect(novoCodigoLink()).toMatch(FORMATO_DO_CODIGO);
    expect(contemLinkCardapio(`olha ${BASE}/c/HAM/k3x9Qa7p`)).toBe(true);
  });

  it("classifica a situação do link: nunca, recente, não aberto e aberto", async () => {
    const { situacaoLink } = await carregarHumano();
    const AGORA = new Date("2026-12-01T22:00:00Z");
    const ENVIADO_HA_30_MIN = "2026-12-01T21:30:00Z";
    const ENVIADO_HA_1_HORA = "2026-12-01T21:00:00Z";
    const ENVIADO_AS_10H = "2026-12-01T10:00:00Z";
    const ABERTO_AS_10H05 = "2026-12-01T10:05:00Z";
    const situacaoDe = (conversa) => situacaoLink(conversa, AGORA).situacao;

    expect(situacaoDe({})).toBe("nunca");
    expect(situacaoDe({ link_enviado_em: ENVIADO_HA_30_MIN })).toBe("recente");
    expect(situacaoDe({ link_enviado_em: ENVIADO_AS_10H })).toBe("nao_aberto");
    expect(situacaoDe({ link_enviado_em: ENVIADO_AS_10H, link_aberto_em: ABERTO_AS_10H05 })).toBe("aberto");
    expect(situacaoDe({ link_enviado_em: ENVIADO_HA_1_HORA, link_aberto_em: ABERTO_AS_10H05 })).toBe("recente");
  });
});

describe("ritmo de resposta do robô", () => {
  it("cada ritmo altera a espera e o tempo de digitação; o natural segue como padrão", async () => {
    const { RITMOS, ritmoDe, tempoDigitando } = await carregarHumano();
    const esperaDeAgrupamento = (ritmo) => ritmo.agruparMs;
    expect(ritmoDe("qualquer-coisa")).toBe(RITMOS.natural);
    expect(esperaDeAgrupamento(RITMOS.rapido)).toBeLessThan(esperaDeAgrupamento(RITMOS.natural));
    expect(esperaDeAgrupamento(RITMOS.calmo)).toBeGreaterThan(esperaDeAgrupamento(RITMOS.natural));

    const textoCem = "x".repeat(100);
    expect(tempoDigitando(textoCem)).toBe(3400); // natural: 1200 + 100*22
    expect(tempoDigitando(textoCem, "rapido")).toBeLessThan(tempoDigitando(textoCem));
    expect(tempoDigitando(textoCem, "calmo")).toBeGreaterThan(tempoDigitando(textoCem));
    const textoLongo = "x".repeat(5000);
    expect(tempoDigitando(textoLongo, "rapido")).toBe(RITMOS.rapido.digitandoMax);
  });
});

describe("mensagens em sequência e assunto repetido para a equipe", () => {
  it("numera as mensagens quando há mais de uma; uma sozinha segue sem alteração", async () => {
    const { juntarMensagensTurno } = await carregarHumano();
    const mensagensSeguidas = ["Não me responde mais?", "Meu nome é Lucas", " "];
    const textoNumerado = "(1) Não me responde mais?\n\n(2) Meu nome é Lucas";
    expect(juntarMensagensTurno(["Oi"])).toStrictEqual("Oi");
    expect(juntarMensagensTurno(mensagensSeguidas)).toStrictEqual(textoNumerado);
  });

  it("não repete o alerta para o mesmo assunto, mas deixa passar assunto novo (caso do cancelamento)", async () => {
    const { mesmoAssunto } = await carregarHumano();
    const repetido = (anterior, atual) => mesmoAssunto(anterior, atual);
    expect(repetido("Cliente quer saber se há oferta/promoção especial hoje", "Cliente perguntou de novo sobre oferta especial")).toBe(true);
    expect(repetido("Cliente enviou o pedido PED-296916934 que não aparece na consulta", "Cliente quer cancelar o pedido PED-296916934")).toBe(false);
    expect(repetido("Cliente quer saber se há oferta especial hoje", "Cliente quer cancelar o pedido")).toBe(false);
    expect(repetido("", "qualquer")).toBe(false);
  });
});
