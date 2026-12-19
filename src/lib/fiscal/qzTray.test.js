// @vitest-environment jsdom
// O QZ Tray é o único jeito de uma página web mandar imprimir em uma impressora específica SEM o diálogo do sistema.
// Por isso todo o fluxo precisa falhar "limpo" (nunca travar a venda) quando o QZ Tray não está instalado ou aberto.
import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------- Dublê do módulo qz-tray
const qz = {
  conectado: false,
  conectar: vi.fn(),
  imprimir: vi.fn(),
  procurarImpressora: vi.fn(),
  definirCertificado: vi.fn(),
  definirAssinatura: vi.fn(),
  definirAlgoritmoDeAssinatura: vi.fn(),
};
vi.mock("qz-tray", () => ({
  default: {
    websocket: {
      isActive: () => qz.conectado,
      connect: (...argumentos) => qz.conectar(...argumentos),
    },
    configs: { create: (printer, options) => ({ printer, options }) },
    print: (...argumentos) => qz.imprimir(...argumentos),
    printers: { find: (...argumentos) => qz.procurarImpressora(...argumentos) },
    // Credenciais do site (certificado e assinatura de cada requisição).
    security: {
      setCertificatePromise: (...argumentos) => qz.definirCertificado(...argumentos),
      setSignaturePromise: (...argumentos) => qz.definirAssinatura(...argumentos),
      setSignatureAlgorithm: (...argumentos) => qz.definirAlgoritmoDeAssinatura(...argumentos),
    },
  },
}));

// Sessão do Supabase simulada: sem token = ninguém logado.
const sessao = vi.hoisted(() => ({ token: null }));
vi.mock("../supabase.js", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: sessao.token ? { access_token: sessao.token } : null } }) } },
}));

beforeEach(() => {
  qz.conectado = false;
  qz.conectar.mockReset();
  qz.imprimir.mockReset();
  qz.procurarImpressora.mockReset();
  qz.definirCertificado.mockReset();
  qz.definirAssinatura.mockReset();
  qz.definirAlgoritmoDeAssinatura.mockReset();
});

// O módulo é importado dentro de cada teste para respeitar o cache de nomes de impressora (por aba).
const carregarQz = () => import("./qzTray.js");
// Faz o QZ "abrir" ao conectar.
const conectarComSucesso = () => qz.conectar.mockImplementation(async () => { qz.conectado = true; });
const conexaoRecusada = (mensagem = "ECONNREFUSED") => qz.conectar.mockRejectedValue(new Error(mensagem));

describe("QZ Tray indisponível (não instalado ou fechado nesta máquina)", () => {
  it("qzDisponivel() devolve false sem travar nem lançar erro", async () => {
    conexaoRecusada();
    const { qzDisponivel } = await carregarQz();
    expect(await qzDisponivel()).toBe(false);
    // O site assina (certificado + assinatura por requisição) ANTES de conectar; sem isso o QZ Tray
    // trataria o site como anônimo e pediria "Allow" manual a cada impressão, mesmo instalado e aberto.
    expect(qz.definirCertificado).toHaveBeenCalledTimes(1);
    expect(qz.definirAssinatura).toHaveBeenCalledTimes(1);
    expect(qz.definirAlgoritmoDeAssinatura).toHaveBeenCalledWith("SHA512");
  });

  it("imprimirViaQz falha de forma limpa com QZ_INDISPONIVEL e nunca lança exceção", async () => {
    conexaoRecusada();
    const { imprimirViaQz } = await carregarQz();
    const resposta = await imprimirViaQz("Caixa 01", "<p>cupom</p>");
    expect(resposta).toEqual({ ok: false, erro: "QZ_INDISPONIVEL" });
    expect(qz.imprimir).not.toHaveBeenCalled();
  });

  it("listarImpressorasDoSistema devolve lista vazia, nunca null nem erro", async () => {
    conexaoRecusada("x");
    const { listarImpressorasDoSistema } = await carregarQz();
    expect(await listarImpressorasDoSistema()).toEqual([]);
  });

  it("sem nome de impressora nem tenta conectar", async () => {
    const { imprimirViaQz } = await carregarQz();
    const resposta = await imprimirViaQz("", "<p>x</p>");
    expect(resposta).toEqual({ ok: false, erro: "QZ_SEM_IMPRESSORA" });
    expect(qz.conectar).not.toHaveBeenCalled();
  });

  it("abrirGavetaViaQz falha de forma limpa com QZ_INDISPONIVEL e nunca lança exceção", async () => {
    conexaoRecusada();
    const { abrirGavetaViaQz } = await carregarQz();
    const resposta = await abrirGavetaViaQz("Caixa 01");
    expect(resposta).toEqual({ ok: false, erro: "QZ_INDISPONIVEL" });
    expect(qz.imprimir).not.toHaveBeenCalled();
  });
});

describe("QZ Tray disponível (instalado e aberto)", () => {
  it("imprime direto na impressora pelo nome, em HTML puro (flavor plain, sem buscar URL)", async () => {
    conectarComSucesso();
    qz.imprimir.mockResolvedValue(undefined);
    const { imprimirViaQz } = await carregarQz();
    const resposta = await imprimirViaQz("Caixa 01", "<p>cupom</p>");
    expect(resposta).toEqual({ ok: true });
    expect(qz.imprimir).toHaveBeenCalledTimes(1);
    const [configuracao, dados] = qz.imprimir.mock.calls[0];
    expect(configuracao.printer).toBe("Caixa 01");
    expect(dados).toEqual([{ type: "pixel", format: "html", flavor: "plain", data: "<p>cupom</p>" }]);
  });

  it("a largura em mm vira o tamanho de página da configuração (térmica de 80 mm)", async () => {
    conectarComSucesso();
    qz.imprimir.mockResolvedValue(undefined);
    const { imprimirViaQz } = await carregarQz();
    await imprimirViaQz("Caixa 01", "<p>x</p>", { larguraMm: 80 });
    expect(qz.imprimir.mock.calls[0][0].options).toEqual({ units: "mm", size: { width: 80 } });
  });

  it("já conectado: não chama connect de novo", async () => {
    qz.conectado = true;
    qz.imprimir.mockResolvedValue(undefined);
    const { imprimirViaQz } = await carregarQz();
    await imprimirViaQz("Caixa 01", "<p>x</p>");
    expect(qz.conectar).not.toHaveBeenCalled();
  });

  it("se o qz.print rejeitar (impressora removida do Windows) devolve erro amigável sem travar", async () => {
    qz.conectado = true;
    qz.imprimir.mockRejectedValue(new Error("Printer 'Caixa 01' not found"));
    const { imprimirViaQz } = await carregarQz();
    const resposta = await imprimirViaQz("Caixa 01", "<p>x</p>");
    expect(resposta.ok).toBe(false);
    expect(resposta.erro).toMatch(/not found/);
  });

  it("nome cadastrado diferente do nome no Windows: busca pelo trecho e imprime no nome real", async () => {
    qz.conectado = true;
    qz.procurarImpressora.mockResolvedValue("Bematech MP-4200 TH (Cópia 1)");
    qz.imprimir.mockResolvedValue(undefined);
    const { imprimirViaQz } = await carregarQz();
    const resposta = await imprimirViaQz("MP-4200 TH", "<p>x</p>");
    expect(resposta).toEqual({ ok: true });
    expect(qz.procurarImpressora).toHaveBeenCalledWith("MP-4200 TH");
    expect(qz.imprimir.mock.calls[0][0].printer).toBe("Bematech MP-4200 TH (Cópia 1)");
  });

  it("nenhuma impressora do sistema contém o nome cadastrado: erro claro e sem travar", async () => {
    qz.conectado = true;
    // Nome distinto dos demais testes do arquivo: o nome real resolvido fica em cache (só nesta aba, para não
    // repetir o pedido "acessar impressoras conectadas" a cada impressão; ver qzTray.js). Reusar "MP-4200 TH"
    // aqui pegaria o cache do teste anterior em vez de chamar find() de novo.
    qz.procurarImpressora.mockRejectedValue(new Error("Cannot find printer with name \"Impressora Fantasma\""));
    const { imprimirViaQz } = await carregarQz();
    const resposta = await imprimirViaQz("Impressora Fantasma", "<p>x</p>");
    expect(resposta.ok).toBe(false);
    expect(resposta.erro).toMatch(/Impressora Fantasma/);
    expect(qz.imprimir).not.toHaveBeenCalled();
  });

  it("find() devolve lista vazia (sem erro): falha com o mesmo motivo e NÃO guarda em cache o nome não confirmado", async () => {
    qz.conectado = true;
    qz.procurarImpressora.mockResolvedValue([]);
    const { imprimirViaQz } = await carregarQz();
    const primeira = await imprimirViaQz("Impressora Inexistente", "<p>x</p>");
    expect(primeira.ok).toBe(false);
    expect(primeira.erro).toMatch(/Impressora Inexistente/);
    expect(qz.imprimir).not.toHaveBeenCalled();
    // Cadastro corrigido (o nome real passa a existir) e nova tentativa na mesma aba: find() tem que rodar outra vez,
    // sem reaproveitar um nome não confirmado que tivesse ficado em cache após a falha acima.
    qz.procurarImpressora.mockResolvedValue(["Impressora Real 01"]);
    qz.imprimir.mockResolvedValue(undefined);
    const segunda = await imprimirViaQz("Impressora Inexistente", "<p>x</p>");
    expect(segunda).toEqual({ ok: true });
    expect(qz.procurarImpressora).toHaveBeenCalledTimes(2);
    expect(qz.imprimir.mock.calls[0][0].printer).toBe("Impressora Real 01");
  });

  it("nome já resolvido antes (cache da aba): a impressão seguinte não chama find() de novo", async () => {
    qz.conectado = true;
    qz.procurarImpressora.mockResolvedValue("Bematech MP-4200 TH (Cópia 1)");
    qz.imprimir.mockResolvedValue(undefined);
    const { imprimirViaQz } = await carregarQz();
    await imprimirViaQz("MP-4200 TH 2", "<p>primeira</p>");
    expect(qz.procurarImpressora).toHaveBeenCalledTimes(1);
    qz.procurarImpressora.mockClear();
    const resposta = await imprimirViaQz("MP-4200 TH 2", "<p>segunda</p>");
    expect(resposta).toEqual({ ok: true });
    expect(qz.procurarImpressora).not.toHaveBeenCalled();
    expect(qz.imprimir.mock.calls[1][0].printer).toBe("Bematech MP-4200 TH (Cópia 1)");
  });

  it("lista as impressoras reais do sistema pelo nome exato do Windows/CUPS", async () => {
    conectarComSucesso();
    qz.procurarImpressora.mockResolvedValue(["EPSON TM-T20", "EPSON L3250 Series"]);
    const { listarImpressorasDoSistema } = await carregarQz();
    expect(await listarImpressorasDoSistema()).toEqual(["EPSON TM-T20", "EPSON L3250 Series"]);
  });
});

// Atalho Ctrl+G (achado em homologação: o atalho não fazia nada, pois o projeto não tinha como abrir a gaveta).
// Por decisão do usuário, a abertura usa o pulso ESC/POS padrão enviado à mesma impressora do comprovante.
describe("QZ Tray: abrir a gaveta (Ctrl+G)", () => {
  it("envia o pulso ESC/POS de abertura (raw/command) ao nome real da impressora", async () => {
    conectarComSucesso();
    qz.procurarImpressora.mockResolvedValue("Bematech MP-4200 TH");
    qz.imprimir.mockResolvedValue(undefined);
    const { abrirGavetaViaQz } = await carregarQz();
    const resposta = await abrirGavetaViaQz("MP-4200 TH caixa");
    expect(resposta).toEqual({ ok: true });
    const [configuracao, dados] = qz.imprimir.mock.calls[0];
    expect(configuracao.printer).toBe("Bematech MP-4200 TH");
    expect(dados).toEqual([{ type: "raw", format: "command", data: "\x1B\x70\x00\x19\xFA" }]);
  });

  it("sem nome de impressora nem tenta conectar", async () => {
    const { abrirGavetaViaQz } = await carregarQz();
    const resposta = await abrirGavetaViaQz("");
    expect(resposta).toEqual({ ok: false, erro: "QZ_SEM_IMPRESSORA" });
    expect(qz.conectar).not.toHaveBeenCalled();
  });

  it("impressora não encontrada no sistema: erro claro e sem travar", async () => {
    qz.conectado = true;
    qz.procurarImpressora.mockRejectedValue(new Error('Cannot find printer with name "Gaveta Fantasma"'));
    const { abrirGavetaViaQz } = await carregarQz();
    const resposta = await abrirGavetaViaQz("Gaveta Fantasma");
    expect(resposta.ok).toBe(false);
    expect(resposta.erro).toMatch(/Gaveta Fantasma/);
    expect(qz.imprimir).not.toHaveBeenCalled();
  });

  it("nome já resolvido por imprimirViaQz: reaproveita o cache e não chama find() outra vez", async () => {
    qz.conectado = true;
    qz.procurarImpressora.mockResolvedValue("Bematech MP-4200 TH (compartilhada)");
    qz.imprimir.mockResolvedValue(undefined);
    const { imprimirViaQz, abrirGavetaViaQz } = await carregarQz();
    await imprimirViaQz("Impressora compartilhada", "<p>cupom</p>");
    qz.procurarImpressora.mockClear();
    const resposta = await abrirGavetaViaQz("Impressora compartilhada");
    expect(resposta).toEqual({ ok: true });
    expect(qz.procurarImpressora).not.toHaveBeenCalled();
  });
});

describe("QZ Tray: assinatura apenas com login", () => {
  // Recarrega o módulo e devolve uma função que executa a promessa de assinatura registrada no QZ.
  async function prepararAssinatura() {
    vi.resetModules();
    qz.conectado = false;
    conectarComSucesso();
    const { qzDisponivel } = await carregarQz();
    await qzDisponivel();
    const fabricaDeAssinatura = qz.definirAssinatura.mock.calls.at(-1)[0];
    return () => new Promise(fabricaDeAssinatura("a".repeat(64)));
  }

  it("sem login segue sem assinatura (o QZ Tray pergunta) e não chama o servidor", async () => {
    sessao.token = null;
    const buscaFalsa = vi.fn();
    vi.stubGlobal("fetch", buscaFalsa);
    expect(await (await prepararAssinatura())()).toBe("");
    expect(buscaFalsa).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("logado envia o token; se o servidor recusar, a impressão não trava", async () => {
    sessao.token = "tk";
    const buscaFalsa = vi.fn(async () => ({ status: 200, json: async () => ({ signature: "ass" }) }));
    vi.stubGlobal("fetch", buscaFalsa);
    const assinar = await prepararAssinatura();
    expect(await assinar()).toBe("ass");
    expect(buscaFalsa.mock.calls[0][1].headers.authorization).toBe("Bearer tk");
    buscaFalsa.mockResolvedValue({ status: 401, json: async () => ({ error: "login_required" }) });
    expect(await assinar()).toBe("");
    vi.unstubAllGlobals();
  });
});
