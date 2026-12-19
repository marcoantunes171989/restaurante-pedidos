// Impressão da nota fiscal: janela aberta no clique, várias impressoras e saída direta via QZ Tray.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { abrirJanelaDeImpressao, fecharJanelaDeImpressao, fecharJanelasDeImpressao, imprimirNotaFiscal } from "./imprimirNota.js";
import { imprimirViaQz } from "./qzTray.js";

vi.mock("./qzTray.js", () => ({ imprimirViaQz: vi.fn() }));
beforeEach(() => { imprimirViaQz.mockReset(); });

// ---------------------------------------------------------------- Dublês e dados de apoio
// Janela de impressão falsa: guarda tudo que for escrito e registra o fechamento.
function criarJanelaFalsa() {
  const janela = {
    escritos: [],
    fechada: false,
    document: { write: (html) => janela.escritos.push(html), open() {}, close() {} },
    close: () => { janela.fechada = true; },
  };
  return janela;
}

const DANFE_VAZIO = {
  numero: 7, serie: 1, chave: "3".repeat(44), urlChave: "https://x", dhEmi: "2026-11-20T15:00:00Z", qrCode: "https://qr",
  emitente: { cnpj: "44422195000133", nome: "Burger", endereco: "Rua A" },
  itens: [], totais: { qtdItens: 0, vProd: 0, vNF: 0 }, pagamentos: [], troco: 0, consumidor: null,
};
const QR_FALSO = { toDataURL: async () => "data:image/png;base64,AAAA" };
const buscarNfce = async () => ({ ok: true, modelo: 65, danfe: DANFE_VAZIO });
const buscarSemXml = async () => ({ ok: false, erro: "Sem XML." });
const textoEscrito = (janela) => janela.escritos.join("");

describe("janela de impressão aberta já no clique do operador", () => {
  it("abre a janela exibindo que a nota está sendo emitida", () => {
    const janela = criarJanelaFalsa();
    const retorno = abrirJanelaDeImpressao({ abrir: () => janela });
    expect(retorno).toBe(janela);
    expect(textoEscrito(janela)).toContain("Emitindo a nota fiscal");
  });

  it("pop-up bloqueado devolve null (o operador usa o botão Imprimir no final)", () => {
    const popupBloqueado = () => null;
    const navegadorQueRecusa = () => { throw new Error("bloqueado"); };
    expect(abrirJanelaDeImpressao({ abrir: popupBloqueado })).toBeNull();
    expect(abrirJanelaDeImpressao({ abrir: navegadorQueRecusa })).toBeNull();
  });

  it("fechar não quebra com janela nula nem com janela já fechada", () => {
    const fecharSemJanela = () => fecharJanelaDeImpressao(null);
    expect(fecharSemJanela).not.toThrow();
    const janela = criarJanelaFalsa();
    fecharJanelaDeImpressao(janela);
    expect(janela.fechada).toBe(true);
  });

  it("imprimir com a janela recebida não abre outra e escreve o cupom que imprime ao carregar", async () => {
    const janela = criarJanelaFalsa();
    const abrirOutra = vi.fn();
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", janela, abrir: abrirOutra, gerarQr: QR_FALSO, buscar: buscarNfce });
    expect(resultado.ok).toBe(true);
    expect(abrirOutra).not.toHaveBeenCalled();
    expect(textoEscrito(janela)).toContain("window.print()");
  });

  it("se a nota não puder ser montada, fecha a janela recebida e devolve o erro", async () => {
    const janela = criarJanelaFalsa();
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", janela, buscar: buscarSemXml });
    expect(resultado).toEqual({ ok: false, erro: "Sem XML." });
    expect(janela.fechada).toBe(true);
  });

  it("fechar várias janelas de uma vez aceita null e undefined sem quebrar", () => {
    expect(() => fecharJanelasDeImpressao(null)).not.toThrow();
    expect(() => fecharJanelasDeImpressao(undefined)).not.toThrow();
    const primeira = criarJanelaFalsa();
    const segunda = criarJanelaFalsa();
    fecharJanelasDeImpressao([primeira, null, segunda]);
    expect(primeira.fechada).toBe(true);
    expect(segunda.fechada).toBe(true);
  });

  it("com várias impressoras marcadas a nota é buscada UMA vez e a MESMA cópia é escrita em cada janela", async () => {
    const primeira = criarJanelaFalsa();
    const segunda = criarJanelaFalsa();
    const buscar = vi.fn(buscarNfce);
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", janelas: [primeira, segunda], gerarQr: QR_FALSO, buscar });
    expect(resultado.ok).toBe(true);
    expect(buscar).toHaveBeenCalledTimes(1); // uma busca só, não uma por impressora
    expect(textoEscrito(primeira)).toContain("window.print()");
    expect(textoEscrito(segunda)).toContain("window.print()");
    expect(primeira.fechada).toBe(false);
    expect(segunda.fechada).toBe(false);
  });

  it("com uma das janelas bloqueada pelo navegador (null na lista) imprime só nas que abriram", async () => {
    const aberta = criarJanelaFalsa();
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", janelas: [aberta, null], gerarQr: QR_FALSO, buscar: buscarNfce });
    expect(resultado.ok).toBe(true);
    expect(textoEscrito(aberta)).toContain("window.print()");
  });

  it("se a nota não puder ser montada, todas as janelas recebidas são fechadas", async () => {
    const primeira = criarJanelaFalsa();
    const segunda = criarJanelaFalsa();
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", janelas: [primeira, segunda], buscar: buscarSemXml });
    expect(resultado).toEqual({ ok: false, erro: "Sem XML." });
    expect(primeira.fechada).toBe(true);
    expect(segunda.fechada).toBe(true);
  });
});

describe("QZ Tray: imprime direto na impressora pelo nome, sem passar pela janela", () => {
  it("com QZ disponível a janela aberta no clique nunca recebe o cupom: só é fechada", async () => {
    imprimirViaQz.mockResolvedValue({ ok: true });
    const janela = criarJanelaFalsa();
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", janela, impressorasQz: ["Caixa 01"], gerarQr: QR_FALSO, buscar: buscarNfce });
    expect(resultado.ok).toBe(true);
    expect(imprimirViaQz).toHaveBeenCalledTimes(1);
    expect(imprimirViaQz.mock.calls[0][0]).toBe("Caixa 01");
    expect(imprimirViaQz.mock.calls[0][2]).toEqual({ larguraMm: 80 }); // térmica, não A4
    expect(janela.escritos).toHaveLength(1); // só o "Preparando…" inicial — nunca o DANFE em si
    expect(janela.fechada).toBe(true);
  });

  it("NF-e via QZ não fixa largura (A4, tamanho padrão da impressora)", async () => {
    imprimirViaQz.mockResolvedValue({ ok: true });
    const janela = criarJanelaFalsa();
    await imprimirNotaFiscal({ documentoId: "d1", janela, impressorasQz: ["Caixa 01"], buscar: async () => ({ ok: true, modelo: 55, danfe: DANFE_VAZIO }) });
    expect(imprimirViaQz.mock.calls[0][2]).toEqual({});
  });

  it("QZ indisponível (não instalado na máquina) volta ao caminho de sempre, pela janela", async () => {
    imprimirViaQz.mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" });
    const janela = criarJanelaFalsa();
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", janela, impressorasQz: ["Caixa 01"], gerarQr: QR_FALSO, buscar: buscarNfce });
    expect(resultado.ok).toBe(true);
    expect(textoEscrito(janela)).toContain("window.print()"); // imprimiu pela janela mesmo assim
    expect(janela.fechada).toBe(false);
  });

  it("com duas impressoras, uma com nome QZ e outra só com janela, cada uma segue o seu caminho", async () => {
    imprimirViaQz.mockResolvedValue({ ok: true });
    const janelaDaImpressoraQz = criarJanelaFalsa();
    const janelaSemQz = criarJanelaFalsa();
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", janelas: [janelaDaImpressoraQz, janelaSemQz], impressorasQz: ["Caixa 01", null], gerarQr: QR_FALSO, buscar: buscarNfce });
    expect(resultado.ok).toBe(true);
    expect(imprimirViaQz).toHaveBeenCalledTimes(1);
    expect(janelaDaImpressoraQz.fechada).toBe(true); // resolvida pelo QZ, nunca escrita
    expect(textoEscrito(janelaSemQz)).toContain("window.print()"); // essa saiu pela janela
  });

  it("sem janela alguma e só com impressora QZ, nenhum pop-up é aberto", async () => {
    imprimirViaQz.mockResolvedValue({ ok: true });
    const abrir = vi.fn();
    const resultado = await imprimirNotaFiscal({ documentoId: "d1", impressorasQz: ["Caixa 01"], abrir, gerarQr: QR_FALSO, buscar: buscarNfce });
    expect(resultado.ok).toBe(true);
    expect(abrir).not.toHaveBeenCalled();
  });
});
