import { describe, expect, it, vi } from "vitest";
import {
  juntarPreferencia, juntarTermo, textoMemoriaCliente, textoVocabulario, textoSugestoes,
  diferencaItens, mudancaFeitaPeloWhatsapp, textoPedidoAlterado, MAX_PREFERENCIAS,
} from "../../supabase/functions/whatsapp-evolution/memoria.js";
import { MARCA_INCLUIDO } from "../../supabase/functions/whatsapp-evolution/juntar.js";
import { enderecoDoNominatim, enderecoDaLocalizacao, enderecoEmLinha } from "../../supabase/functions/whatsapp-evolution/localizacao.js";
import { detectarIntencao, ehMenuRobo, categoriaMidia } from "../../supabase/functions/whatsapp-evolution/robo.js";
import { avaliarEntrega } from "../../supabase/functions/whatsapp-evolution/entrega.js";
import { FERRAMENTAS_IA, montarContextoTurno } from "../../supabase/functions/whatsapp-evolution/ia.js";
import { boasVindasRobo } from "../../supabase/functions/whatsapp-evolution/humano.js";

describe("IA aprende com o cliente", () => {
  it("preferências: sem repetir, com limite e sem dado sensível", () => {
    let l = juntarPreferencia([], "X-Bacon sem cebola").lista;
    l = juntarPreferencia(l, "x-bacon SEM cebola").lista;
    expect(l).toEqual(["x-bacon SEM cebola"]);
    expect(juntarPreferencia(l, "tem alergia a camarão").aceita).toBe(false);
    expect(juntarPreferencia(l, "é diabético").aceita).toBe(false);
    expect(juntarPreferencia(l, "ok").aceita).toBe(false);
    let grande = [];
    for (let i = 0; i < 30; i += 1) grande = juntarPreferencia(grande, `preferência ${i}`).lista;
    expect(grande).toHaveLength(MAX_PREFERENCIAS);
    expect(grande.at(-1)).toBe("preferência 29");
  });

  it("vocabulário da loja: o termo mais novo vale", () => {
    let v = juntarTermo([], "xis tudo", "X-Tudo").vocab;
    v = juntarTermo(v, "Xis Tudo", "X-Tudo (lanche)").vocab;
    expect(v).toEqual([{ termo: "Xis Tudo", significado: "X-Tudo (lanche)" }]);
    expect(juntarTermo(v, "x", "y").aceito).toBe(false);
    expect(textoVocabulario(v)).toContain('"Xis Tudo" = X-Tudo (lanche)');
    expect(textoMemoriaCliente(["sem cebola", "Coca zero"])).toContain("sem cebola; Coca zero");
    expect(textoMemoriaCliente([])).toBe("");
  });

  it("sugestões do 1º contato usam os mais pedidos e o último pedido", () => {
    const t = textoSugestoes({ maisPedidos: ["X-Tudo", "Smash"], ultimoPedido: ["1x Marmitex P"] });
    expect(t).toContain("X-Tudo, Smash");
    expect(t).toContain("1x Marmitex P");
    expect(textoSugestoes({})).toBe("");
  });

  it("contexto do 1º contato pede saudação + sugestões + link, com memória e localização", () => {
    const ctx = montarContextoTurno({ primeiraConversa: true, memoria: "O que já sabemos: sem cebola.", sugestoes: "Mais pedidos: X-Tudo.", localizacao: "O cliente mandou a LOCALIZAÇÃO." });
    expect(ctx).toContain("sugira 2 ou 3 produtos");
    expect(ctx).toContain("link do cardápio");
    expect(ctx).toContain("sem cebola");
    expect(ctx).toContain("LOCALIZAÇÃO");
  });

  it("ferramentas de aprendizado existem", () => {
    const nomes = FERRAMENTAS_IA.map((f) => f.name);
    expect(nomes).toEqual(expect.arrayContaining(["anotar_preferencia_cliente", "aprender_termo"]));
  });

  it("robô sem IA: boas-vindas com os queridinhos da casa", () => {
    const t = boasVindasRobo({ loja: { nome: "Burger" }, link: "https://x/c/A/b", mostrarLink: true, agora: new Date("2026-12-01T15:00:00Z"), sugestoes: ["X-Tudo", "Smash", "Coca"] });
    expect(t).toContain("• X-Tudo");
    expect(t).toContain("https://x/c/A/b");
  });
});

describe("pedido alterado pela loja", () => {
  const xb = { name: "X-Bacon", productId: 1, price: 28.9, quantity: 1 };
  const xt = { name: "X-Tudo", productId: 2, price: 34.9, quantity: 1 };
  it("mostra o que saiu e o que entrou", () => {
    const m = diferencaItens([xb], [xt]);
    expect(m.map((x) => `${x.tipo}:${x.qtd}:${x.nome}`)).toEqual(["entrou:1:X-Tudo", "saiu:1:X-Bacon"]);
    const txt = textoPedidoAlterado({ rotulo: "#7", nome: "Kaue", mudancas: m, total: 34.9 });
    expect(txt).toContain("Seu pedido *#7* foi atualizado");
    expect(txt).toContain("➖ 1x X-Bacon");
    expect(txt).toContain("➕ 1x X-Tudo");
    expect(txt).toContain("R$");
  });
  it("quantidade a mais conta como entrou; sem mudança não avisa", () => {
    expect(diferencaItens([xb], [{ ...xb, quantity: 3 }])).toMatchObject([{ tipo: "entrou", qtd: 2 }]);
    expect(diferencaItens([xb], [{ ...xb }])).toEqual([]);
  });
  it("inclusão feita pelo próprio WhatsApp não gera aviso repetido", () => {
    const m = diferencaItens([xb], [xb, { ...xt, observation: `${MARCA_INCLUIDO} · gelada` }]);
    expect(mudancaFeitaPeloWhatsapp(m)).toBe(true);
    expect(mudancaFeitaPeloWhatsapp(diferencaItens([xb], [xt]))).toBe(false);
  });
});

describe("localização do cliente", () => {
  const resposta = {
    address: { road: "Rua Tiradentes", house_number: "120", suburb: "Centro", city: "Araçatuba", state: "São Paulo", "ISO3166-2-lvl4": "BR-SP", postcode: "16010-000" },
  };
  it("converte o endereço do OpenStreetMap", () => {
    const e = enderecoDoNominatim(resposta);
    expect(e).toMatchObject({ rua: "Rua Tiradentes", numero: "120", bairro: "Centro", cidade: "Araçatuba", uf: "SP", cep: "16010000" });
    expect(enderecoEmLinha(e)).toBe("Rua Tiradentes, 120 — Centro, Araçatuba/SP — CEP 16010-000");
  });
  it("consulta só com as coordenadas e devolve null se o serviço falhar", async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, json: async () => resposta }));
    const e = await enderecoDaLocalizacao({ lat: -21.2, lng: -50.4 }, { fetchFn });
    expect(fetchFn.mock.calls[0][0]).toContain("lat=-21.2&lon=-50.4");
    expect(e.bairro).toBe("Centro");
    expect(await enderecoDaLocalizacao({ lat: -21.2, lng: -50.4 }, { fetchFn: async () => { throw new Error("rede"); } })).toBeNull();
    expect(await enderecoDaLocalizacao({}, { fetchFn })).toBeNull();
  });
  it("tipo da mensagem: localização nunca vira áudio; interativas são ignoradas", () => {
    expect(categoriaMidia("locationMessage")).toBe("localizacao");
    expect(categoriaMidia("audioMessage")).toBe("audio");
    expect(categoriaMidia("imageMessage")).toBe("imagem");
    expect(categoriaMidia("interactiveMessage")).toBe("ignorar");
    expect(categoriaMidia("reactionMessage")).toBe("ignorar");
  });
});

describe("caso Kaue: '3' da lista da IA não chama atendente", () => {
  it("número solto só é atalho quando o último envio foi o menu do robô", () => {
    expect(detectarIntencao("3", { menuRobo: false })).toBe("outro");
    expect(detectarIntencao("3", { menuRobo: true })).toBe("atendente");
    expect(detectarIntencao("quero falar com atendente", { menuRobo: false })).toBe("atendente");
    expect(ehMenuRobo("Se preferir, me responda com:\n*1* — Ver o cardápio\n*2* — Acompanhar meu pedido\n*3* — Falar com alguém da equipe")).toBe(true);
    expect(ehMenuRobo("1️⃣ Entrega\n2️⃣ Retirada\n3️⃣ Comer aqui na loja")).toBe(false);
  });
});

describe("entrega: endereço duvidoso vai para a equipe validar", () => {
  const cfg = { entrega: true, areasAtendimento: ["Centro"], taxaEntrega: "5,99" };
  it("CEP não localizado: segue e a equipe confere", async () => {
    const r = await avaliarEntrega({ cfg, endereco: { cep: "16999-999" }, fetchFn: async () => ({ ok: true, json: async () => ({ erro: true }) }) });
    expect(r.validar_com_equipe).toBe(true);
    expect(r.instrucao).toContain("equipe da loja confere");
  });
  it("bairro fora da lista: não recusa, a equipe confirma", async () => {
    const r = await avaliarEntrega({ cfg, endereco: { rua: "Rua A", numero: "1", bairro: "Jardim Novo", cidade: "Araçatuba" } });
    expect(r.atende).toBe(false);
    expect(r.validar_com_equipe).toBe(true);
    expect(r.instrucao).toContain("NÃO recuse");
  });
});
