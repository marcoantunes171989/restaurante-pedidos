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
    const s = montarSystemPrompt({ loja: { nome: "Burger", config_externo: {} }, cardapioTexto: "CARD", link: "https://x/cardapio?e=B", pedeEnderecoCompleto: false });
    expect(s).toContain("acompanhe o tom dele");
    expect(s).toContain("nunca discuta");
    expect(s).toContain("vai verificar com a equipe");
    expect(s).toContain("Nunca afirme ser humano");
    expect(s).toContain("Nunca mande o link em toda mensagem");
    expect(s).toContain("UM asterisco");
    expect(s).toContain("[áudio]");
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

describe("link curto e situação do link", () => {
  it("monta o link curto da conversa e detecta no texto", async () => {
    const { linkCardapio, novoCodigoLink } = await import("../../supabase/functions/whatsapp-evolution/robo.js");
    expect(linkCardapio("https://h.pedidoprime.com.br/", "HAM", "k3x9Qa7p")).toBe("https://h.pedidoprime.com.br/c/HAM/k3x9Qa7p");
    expect(linkCardapio("https://h.pedidoprime.com.br", "HAM")).toBe("https://h.pedidoprime.com.br/cardapio?e=HAM");
    expect(novoCodigoLink()).toMatch(/^[A-Za-z0-9]{8}$/);
    expect(contemLinkCardapio("olha https://h.pedidoprime.com.br/c/HAM/k3x9Qa7p")).toBe(true);
  });
  it("situação: nunca, recente, aberto e não aberto", async () => {
    const { situacaoLink } = await import("../../supabase/functions/whatsapp-evolution/humano.js");
    const agora = new Date("2026-12-01T22:00:00Z");
    expect(situacaoLink({}, agora).situacao).toBe("nunca");
    expect(situacaoLink({ link_enviado_em: "2026-12-01T21:30:00Z" }, agora).situacao).toBe("recente");
    expect(situacaoLink({ link_enviado_em: "2026-12-01T10:00:00Z" }, agora).situacao).toBe("nao_aberto");
    expect(situacaoLink({ link_enviado_em: "2026-12-01T10:00:00Z", link_aberto_em: "2026-12-01T10:05:00Z" }, agora).situacao).toBe("aberto");
    expect(situacaoLink({ link_enviado_em: "2026-12-01T21:00:00Z", link_aberto_em: "2026-12-01T10:05:00Z" }, agora).situacao).toBe("recente");
  });
});

describe("ritmo das respostas", () => {
  it("cada ritmo muda a espera e o digitando, natural é o padrão de sempre", async () => {
    const { RITMOS, ritmoDe, tempoDigitando } = await import("../../supabase/functions/whatsapp-evolution/humano.js");
    expect(ritmoDe("x")).toBe(RITMOS.natural);
    expect(RITMOS.rapido.agruparMs).toBeLessThan(RITMOS.natural.agruparMs);
    expect(RITMOS.calmo.agruparMs).toBeGreaterThan(RITMOS.natural.agruparMs);
    const texto = "x".repeat(100);
    expect(tempoDigitando(texto)).toBe(3400); // natural: 1200 + 100*22
    expect(tempoDigitando(texto, "rapido")).toBeLessThan(tempoDigitando(texto));
    expect(tempoDigitando(texto, "calmo")).toBeGreaterThan(tempoDigitando(texto));
    expect(tempoDigitando("x".repeat(5000), "rapido")).toBe(RITMOS.rapido.digitandoMax);
  });
});

describe("várias mensagens seguidas e assunto da equipe", () => {
  it("junta numeradas quando são várias; uma só vai como está", async () => {
    const { juntarMensagensTurno } = await import("../../supabase/functions/whatsapp-evolution/humano.js");
    expect(juntarMensagensTurno(["Oi"])).toBe("Oi");
    expect(juntarMensagensTurno(["Não me responde mais?", "Meu nome é Lucas", " "])).toBe("(1) Não me responde mais?\n\n(2) Meu nome é Lucas");
  });
  it("mesmo assunto não repete o alerta; assunto novo passa (caso do cancelamento)", async () => {
    const { mesmoAssunto } = await import("../../supabase/functions/whatsapp-evolution/humano.js");
    expect(mesmoAssunto("Cliente quer saber se há oferta/promoção especial hoje", "Cliente perguntou de novo sobre oferta especial")).toBe(true);
    expect(mesmoAssunto("Cliente enviou o pedido PED-296916934 que não aparece na consulta", "Cliente quer cancelar o pedido PED-296916934")).toBe(false);
    expect(mesmoAssunto("Cliente quer saber se há oferta especial hoje", "Cliente quer cancelar o pedido")).toBe(false);
    expect(mesmoAssunto("", "qualquer")).toBe(false);
  });
});
