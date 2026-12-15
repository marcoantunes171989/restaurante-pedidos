// @vitest-environment jsdom
// QZ Tray é o único jeito real de uma página web mandar imprimir numa impressora específica
// SEM o diálogo do sistema aparecer — por isso todo o fluxo aqui precisa falhar "limpo" (nunca
// travar a venda) quando o QZ Tray não está instalado/aberto na máquina.
import { describe, it, expect, vi, beforeEach } from "vitest";

const estado = {
  ativo: false,
  connectMock: vi.fn(),
  printMock: vi.fn(),
  findMock: vi.fn(),
  setCertificatePromiseMock: vi.fn(),
  setSignaturePromiseMock: vi.fn(),
  setSignatureAlgorithmMock: vi.fn(),
};
vi.mock("qz-tray", () => ({
  default: {
    websocket: {
      isActive: () => estado.ativo,
      connect: (...a) => estado.connectMock(...a),
    },
    configs: { create: (printer, options) => ({ printer, options }) },
    print: (...a) => estado.printMock(...a),
    printers: { find: (...a) => estado.findMock(...a) },
    security: {
      setCertificatePromise: (...a) => estado.setCertificatePromiseMock(...a),
      setSignaturePromise: (...a) => estado.setSignaturePromiseMock(...a),
      setSignatureAlgorithm: (...a) => estado.setSignatureAlgorithmMock(...a),
    },
  },
}));

const sessao = vi.hoisted(() => ({ token: null }));
vi.mock("../supabase.js", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: sessao.token ? { access_token: sessao.token } : null } }) } },
}));

beforeEach(() => {
  estado.ativo = false;
  estado.connectMock.mockReset();
  estado.printMock.mockReset();
  estado.findMock.mockReset();
  estado.setCertificatePromiseMock.mockReset();
  estado.setSignaturePromiseMock.mockReset();
  estado.setSignatureAlgorithmMock.mockReset();
});

describe("QZ Tray: indisponível (não instalado/aberto nesta máquina)", () => {
  it("qzDisponivel() devolve false sem travar nem lançar erro", async () => {
    estado.connectMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const { qzDisponivel } = await import("./qzTray.js");
    expect(await qzDisponivel()).toBe(false);
    // Assina o site (certificado + assinatura por request) ANTES de conectar —
    // sem isso o QZ Tray trataria o site como anônimo e pediria "Allow" manual
    // em toda impressão, mesmo com o QZ Tray instalado e aberto.
    expect(estado.setCertificatePromiseMock).toHaveBeenCalledTimes(1);
    expect(estado.setSignaturePromiseMock).toHaveBeenCalledTimes(1);
    expect(estado.setSignatureAlgorithmMock).toHaveBeenCalledWith("SHA512");
  });
  it("imprimirViaQz: falha limpa com motivo QZ_INDISPONIVEL, nunca lança exceção", async () => {
    estado.connectMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const { imprimirViaQz } = await import("./qzTray.js");
    const r = await imprimirViaQz("Caixa 01", "<p>cupom</p>");
    expect(r).toEqual({ ok: false, erro: "QZ_INDISPONIVEL" });
    expect(estado.printMock).not.toHaveBeenCalled();
  });
  it("listarImpressorasDoSistema: devolve lista vazia, não null nem erro", async () => {
    estado.connectMock.mockRejectedValue(new Error("x"));
    const { listarImpressorasDoSistema } = await import("./qzTray.js");
    expect(await listarImpressorasDoSistema()).toEqual([]);
  });
  it("sem nome de impressora: nem tenta conectar", async () => {
    const { imprimirViaQz } = await import("./qzTray.js");
    const r = await imprimirViaQz("", "<p>x</p>");
    expect(r).toEqual({ ok: false, erro: "QZ_SEM_IMPRESSORA" });
    expect(estado.connectMock).not.toHaveBeenCalled();
  });
  it("abrirGavetaViaQz: falha limpa com motivo QZ_INDISPONIVEL, nunca lança exceção", async () => {
    estado.connectMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const { abrirGavetaViaQz } = await import("./qzTray.js");
    const r = await abrirGavetaViaQz("Caixa 01");
    expect(r).toEqual({ ok: false, erro: "QZ_INDISPONIVEL" });
    expect(estado.printMock).not.toHaveBeenCalled();
  });
});

describe("QZ Tray: disponível (instalado e aberto)", () => {
  it("imprime direto na impressora pelo nome, em HTML puro (flavor plain, não busca URL)", async () => {
    estado.connectMock.mockImplementation(async () => { estado.ativo = true; });
    estado.printMock.mockResolvedValue(undefined);
    const { imprimirViaQz } = await import("./qzTray.js");
    const r = await imprimirViaQz("Caixa 01", "<p>cupom</p>");
    expect(r).toEqual({ ok: true });
    expect(estado.printMock).toHaveBeenCalledTimes(1);
    const [config, dados] = estado.printMock.mock.calls[0];
    expect(config.printer).toBe("Caixa 01");
    expect(dados).toEqual([{ type: "pixel", format: "html", flavor: "plain", data: "<p>cupom</p>" }]);
  });
  it("largura em mm vira o tamanho de página da config (térmica 80mm)", async () => {
    estado.connectMock.mockImplementation(async () => { estado.ativo = true; });
    estado.printMock.mockResolvedValue(undefined);
    const { imprimirViaQz } = await import("./qzTray.js");
    await imprimirViaQz("Caixa 01", "<p>x</p>", { larguraMm: 80 });
    expect(estado.printMock.mock.calls[0][0].options).toEqual({ units: "mm", size: { width: 80 } });
  });
  it("já conectado: não chama connect de novo", async () => {
    estado.ativo = true;
    estado.printMock.mockResolvedValue(undefined);
    const { imprimirViaQz } = await import("./qzTray.js");
    await imprimirViaQz("Caixa 01", "<p>x</p>");
    expect(estado.connectMock).not.toHaveBeenCalled();
  });
  it("qz.print rejeita (ex.: impressora não existe mais no Windows): erro amigável, não trava", async () => {
    estado.ativo = true;
    estado.printMock.mockRejectedValue(new Error("Printer 'Caixa 01' not found"));
    const { imprimirViaQz } = await import("./qzTray.js");
    const r = await imprimirViaQz("Caixa 01", "<p>x</p>");
    expect(r.ok).toBe(false);
    expect(r.erro).toMatch(/not found/);
  });
  it("nome cadastrado não bate 100% com o do Windows: busca pelo trecho e imprime no nome real", async () => {
    estado.ativo = true;
    estado.findMock.mockResolvedValue("Bematech MP-4200 TH (Cópia 1)");
    estado.printMock.mockResolvedValue(undefined);
    const { imprimirViaQz } = await import("./qzTray.js");
    const r = await imprimirViaQz("MP-4200 TH", "<p>x</p>");
    expect(r).toEqual({ ok: true });
    expect(estado.findMock).toHaveBeenCalledWith("MP-4200 TH");
    expect(estado.printMock.mock.calls[0][0].printer).toBe("Bematech MP-4200 TH (Cópia 1)");
  });
  it("nenhuma impressora do sistema contém o nome cadastrado: erro claro, nunca trava", async () => {
    estado.ativo = true;
    // Nome diferente dos outros testes deste arquivo: o nome real resolvido fica em cache (só
    // nesta aba, para não repetir o pedido "acessar impressoras conectadas" a cada impressão — ver
    // qzTray.js), então reusar "MP-4200 TH" aqui pegaria o cache do teste anterior em vez de
    // chamar o find() de novo.
    estado.findMock.mockRejectedValue(new Error("Cannot find printer with name \"Impressora Fantasma\""));
    const { imprimirViaQz } = await import("./qzTray.js");
    const r = await imprimirViaQz("Impressora Fantasma", "<p>x</p>");
    expect(r.ok).toBe(false);
    expect(r.erro).toMatch(/Impressora Fantasma/);
    expect(estado.printMock).not.toHaveBeenCalled();
  });
  it("find() devolve lista vazia (sem erro): falha com o mesmo motivo claro, SEM cachear o nome não confirmado", async () => {
    estado.ativo = true;
    estado.findMock.mockResolvedValue([]);
    const { imprimirViaQz } = await import("./qzTray.js");
    const r1 = await imprimirViaQz("Impressora Inexistente", "<p>x</p>");
    expect(r1.ok).toBe(false);
    expect(r1.erro).toMatch(/Impressora Inexistente/);
    expect(estado.printMock).not.toHaveBeenCalled();
    // Corrigindo o cadastro (nome real passa a existir) e tentando de novo na mesma aba: tem que
    // chamar find() outra vez, nunca usar um nome não confirmado que ficou cacheado da falha acima.
    estado.findMock.mockResolvedValue(["Impressora Real 01"]);
    estado.printMock.mockResolvedValue(undefined);
    const r2 = await imprimirViaQz("Impressora Inexistente", "<p>x</p>");
    expect(r2).toEqual({ ok: true });
    expect(estado.findMock).toHaveBeenCalledTimes(2);
    expect(estado.printMock.mock.calls[0][0].printer).toBe("Impressora Real 01");
  });
  it("nome ja resolvido antes (cache desta aba): nao chama find() de novo na proxima impressao", async () => {
    estado.ativo = true;
    estado.findMock.mockResolvedValue("Bematech MP-4200 TH (Cópia 1)");
    estado.printMock.mockResolvedValue(undefined);
    const { imprimirViaQz } = await import("./qzTray.js");
    await imprimirViaQz("MP-4200 TH 2", "<p>primeira</p>");
    expect(estado.findMock).toHaveBeenCalledTimes(1);
    estado.findMock.mockClear();
    const r = await imprimirViaQz("MP-4200 TH 2", "<p>segunda</p>");
    expect(r).toEqual({ ok: true });
    expect(estado.findMock).not.toHaveBeenCalled();
    expect(estado.printMock.mock.calls[1][0].printer).toBe("Bematech MP-4200 TH (Cópia 1)");
  });
  it("lista as impressoras reais do sistema (pelo nome exato do Windows/CUPS)", async () => {
    estado.connectMock.mockImplementation(async () => { estado.ativo = true; });
    estado.findMock.mockResolvedValue(["EPSON TM-T20", "EPSON L3250 Series"]);
    const { listarImpressorasDoSistema } = await import("./qzTray.js");
    expect(await listarImpressorasDoSistema()).toEqual(["EPSON TM-T20", "EPSON L3250 Series"]);
  });
});

// Ctrl+G (seção 6, achado testando em homologação: o atalho não fazia nada — não existia
// nenhum jeito de abrir a gaveta no projeto). Por decisão do usuário, implementado via o
// pulso ESC/POS padrão, mandado pra mesma impressora já cadastrada pro comprovante.
describe("QZ Tray: abrir gaveta (Ctrl+G)", () => {
  it("manda o pulso ESC/POS de abertura (raw/command) pro nome real da impressora", async () => {
    estado.connectMock.mockImplementation(async () => { estado.ativo = true; });
    estado.findMock.mockResolvedValue("Bematech MP-4200 TH");
    estado.printMock.mockResolvedValue(undefined);
    const { abrirGavetaViaQz } = await import("./qzTray.js");
    const r = await abrirGavetaViaQz("MP-4200 TH caixa");
    expect(r).toEqual({ ok: true });
    const [config, dados] = estado.printMock.mock.calls[0];
    expect(config.printer).toBe("Bematech MP-4200 TH");
    expect(dados).toEqual([{ type: "raw", format: "command", data: "\x1B\x70\x00\x19\xFA" }]);
  });
  it("sem nome de impressora: nem tenta conectar", async () => {
    const { abrirGavetaViaQz } = await import("./qzTray.js");
    const r = await abrirGavetaViaQz("");
    expect(r).toEqual({ ok: false, erro: "QZ_SEM_IMPRESSORA" });
    expect(estado.connectMock).not.toHaveBeenCalled();
  });
  it("impressora não encontrada no sistema: erro claro, nunca trava", async () => {
    estado.ativo = true;
    estado.findMock.mockRejectedValue(new Error('Cannot find printer with name "Gaveta Fantasma"'));
    const { abrirGavetaViaQz } = await import("./qzTray.js");
    const r = await abrirGavetaViaQz("Gaveta Fantasma");
    expect(r.ok).toBe(false);
    expect(r.erro).toMatch(/Gaveta Fantasma/);
    expect(estado.printMock).not.toHaveBeenCalled();
  });
  it("mesmo nome já resolvido por imprimirViaQz antes: reusa o cache, não chama find() de novo", async () => {
    estado.ativo = true;
    estado.findMock.mockResolvedValue("Bematech MP-4200 TH (compartilhada)");
    estado.printMock.mockResolvedValue(undefined);
    const { imprimirViaQz, abrirGavetaViaQz } = await import("./qzTray.js");
    await imprimirViaQz("Impressora compartilhada", "<p>cupom</p>");
    estado.findMock.mockClear();
    const r = await abrirGavetaViaQz("Impressora compartilhada");
    expect(r).toEqual({ ok: true });
    expect(estado.findMock).not.toHaveBeenCalled();
  });
});

describe("QZ Tray: assinatura só com login", () => {
  async function promessaDeAssinatura() {
    vi.resetModules();
    estado.ativo = false;
    estado.connectMock.mockImplementation(async () => { estado.ativo = true; });
    const { qzDisponivel } = await import("./qzTray.js");
    await qzDisponivel();
    const fabrica = estado.setSignaturePromiseMock.mock.calls.at(-1)[0];
    return () => new Promise(fabrica("a".repeat(64)));
  }

  it("sem login segue sem assinatura (o QZ Tray pergunta) e não chama o servidor", async () => {
    sessao.token = null;
    const fn = vi.fn();
    vi.stubGlobal("fetch", fn);
    expect(await (await promessaDeAssinatura())()).toBe("");
    expect(fn).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("logado manda o token; servidor que recusa não trava a impressão", async () => {
    sessao.token = "tk";
    const fn = vi.fn(async () => ({ status: 200, json: async () => ({ signature: "ass" }) }));
    vi.stubGlobal("fetch", fn);
    const assinar = await promessaDeAssinatura();
    expect(await assinar()).toBe("ass");
    expect(fn.mock.calls[0][1].headers.authorization).toBe("Bearer tk");
    fn.mockResolvedValue({ status: 401, json: async () => ({ error: "login_required" }) });
    expect(await assinar()).toBe("");
    vi.unstubAllGlobals();
  });
});
