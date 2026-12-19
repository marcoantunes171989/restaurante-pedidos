// Exportação de XMLs fiscais: períodos, busca no banco, download em lotes, montagem do ZIP e filtro de canceladas.
import { it, describe, expect, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { intervaloDoPeriodo, atalhoDePeriodo, buscarXmls, baixarLote, montarZip, nomeDoZip, aplicarCanceladas, OPCOES_CANCELADAS } from "./xmlExportacao";

// ---------------------------------------------------------------- Constantes
const CHAVE_NFCE = "35261144422195000133650010000000011234567890";
const CHAVE_NFE = "35261144422195000133550010000000021234567891";

describe("período de exportação", () => {
  it("o dia vai de 00:00 a 24:00 de Brasília e o dia final entra inteiro (limite exclusivo)", () => {
    const SEM_LIMITES = { de: null, ate: null };
    expect(intervaloDoPeriodo("2026-11-01", "2026-11-20")).toEqual({
      de: "2026-11-01T03:00:00.000Z",
      ate: "2026-11-21T03:00:00.000Z",
    });
    expect(intervaloDoPeriodo("", "")).toEqual(SEM_LIMITES);
    expect(intervaloDoPeriodo("lixo", "")).toEqual(SEM_LIMITES);
  });

  it("atalhos de período: hoje, 7 dias, 30 dias e mês atual", () => {
    const instante = new Date("2026-11-20T15:00:00Z");
    expect(atalhoDePeriodo("hoje", instante)).toEqual({ de: "2026-11-20", ate: "2026-11-20" });
    expect(atalhoDePeriodo("7d", instante)).toEqual({ de: "2026-11-14", ate: "2026-11-20" });
    expect(atalhoDePeriodo("30d", instante)).toEqual({ de: "2026-10-22", ate: "2026-11-20" });
    expect(atalhoDePeriodo("mes", instante)).toEqual({ de: "2026-11-01", ate: "2026-11-20" });
  });
});

describe("busca", () => {
  const NOTA_DO_BANCO = {
    id: "n1", modelo: 65, serie: 1, numero: 1, ambiente: "homologacao", status: "autorizado", chave: CHAVE_NFCE, protocolo: "135",
    valor_total: 36.9, tp_emis: 1, dh_autorizacao: "2026-11-20T15:00:00Z", quando: "2026-11-20T15:00:00Z",
  };

  it("envia período, modelo e termo ao banco e normaliza o resultado", async () => {
    const rpc = vi.fn(async () => ({ data: { ok: true, notas: [NOTA_DO_BANCO], total: 1, truncado: false }, error: null }));
    const resultado = await buscarXmls({ rpc }, { lojaId: 9, de: "2026-11-01T03:00:00.000Z", ate: "2026-11-21T03:00:00.000Z", modelo: "65", termo: "  xProd=burger  " });
    expect(rpc).toHaveBeenCalledWith("app_fiscal_xml_buscar", {
      p_loja_id: 9, p_de: "2026-11-01T03:00:00.000Z", p_ate: "2026-11-21T03:00:00.000Z", p_modelo: 65, p_termo: "xProd=burger", p_limite: 200,
    });
    expect(resultado).toEqual({ notas: [expect.objectContaining({ id: "n1", valorTotal: 36.9, chave: CHAVE_NFCE })], total: 1, truncado: false });
  });

  it("termo vazio vira null; permissão negada e função ausente produzem mensagens claras", async () => {
    const bancoComListaVazia = vi.fn(async () => ({ data: { ok: true, notas: [], total: 0 }, error: null }));
    await buscarXmls({ rpc: bancoComListaVazia }, { lojaId: 9, termo: "   " });
    expect(bancoComListaVazia.mock.calls[0][1]).toMatchObject({ p_termo: null, p_modelo: null, p_de: null });
    const bancoSemPermissao = { rpc: async () => ({ data: { ok: false, code: "FORBIDDEN" }, error: null }) };
    await expect(buscarXmls(bancoSemPermissao, { lojaId: 9 })).rejects.toThrow(/permissão/);
    const bancoSemAFuncao = { rpc: async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }) };
    await expect(buscarXmls(bancoSemAFuncao, { lojaId: 9 })).rejects.toMatchObject({ code: "MIGRACAO_PENDENTE" });
  });
});

describe("download em lotes", () => {
  it("separa em lotes de 50, reúne o resultado e informa o progresso", async () => {
    const identificadores = Array.from({ length: 120 }, (_, indice) => `id${indice}`);
    const rpc = vi.fn(async (_nome, { p_ids }) => ({ data: { ok: true, xmls: p_ids.map((id) => ({ id, xml: "<a/>" })) }, error: null }));
    const progresso = [];
    const resultado = await baixarLote({ rpc }, identificadores, { onProgresso: (feitos, total) => progresso.push([feitos, total]) });
    expect(resultado).toHaveLength(120);
    expect(rpc.mock.calls.map((chamada) => chamada[1].p_ids.length)).toEqual([50, 50, 20]);
    expect(progresso).toEqual([[50, 120], [100, 120], [120, 120]]);
  });

  it("erro devolvido pelo banco interrompe o download com mensagem", async () => {
    const bancoQueRecusa = { rpc: async () => ({ data: { ok: false, code: "FORBIDDEN" }, error: null }) };
    await expect(baixarLote(bancoQueRecusa, ["a"])).rejects.toThrow(/permissão/);
  });
});

describe("arquivo ZIP", () => {
  const NOTAS_COM_XML = [
    { id: "1", modelo: 65, serie: 1, numero: 1, chave: CHAVE_NFCE, status: "cancelado", xml: "<nfeProc>NFCE</nfeProc>", eventos: [{ tp_evento: "110111", n_seq: 1, xml: "<procEventoNFe>CANC</procEventoNFe>" }] },
    { id: "2", modelo: 55, serie: 1, numero: 2, chave: CHAVE_NFE, status: "autorizado", xml: "<nfeProc>NFE</nfeProc>", eventos: [] },
  ];

  it("um arquivo por nota (pasta por modelo, nome = chave), eventos separados e índice em CSV", () => {
    const arquivos = unzipSync(montarZip(NOTAS_COM_XML));
    expect(Object.keys(arquivos).sort()).toEqual([`NFCe/${CHAVE_NFCE}-nfce.xml`, `NFe/${CHAVE_NFE}-nfe.xml`, `eventos/${CHAVE_NFCE}-evento-110111-1.xml`, "indice.csv"].sort());
    expect(strFromU8(arquivos[`NFCe/${CHAVE_NFCE}-nfce.xml`])).toBe("<nfeProc>NFCE</nfeProc>"); // conteúdo idêntico ao guardado
    const indiceCsv = strFromU8(arquivos["indice.csv"]);
    expect(indiceCsv).toContain('"NFC-e";"1";"1";"' + CHAVE_NFCE + '";"cancelado"');
    expect(indiceCsv).toContain("evento 110111");
  });

  it("não inclui eventos quando não foram pedidos", () => {
    const nomesNoZip = Object.keys(unzipSync(montarZip(NOTAS_COM_XML, { incluirEventos: false })));
    expect(nomesNoZip.some((nome) => nome.startsWith("eventos/"))).toBe(false);
  });

  it("nome do arquivo ZIP gerado", () => {
    const periodoLongo = { de: "2026-11-01", ate: "2026-11-20", quantidade: 15 };
    const umSoDia = { de: "2026-11-20", ate: "2026-11-20", quantidade: 1 };
    expect(nomeDoZip(periodoLongo)).toBe("xml-fiscais-2026-11-01_a_2026-11-20-15notas.zip");
    expect(nomeDoZip(umSoDia)).toBe("xml-fiscais-2026-11-20-1notas.zip");
    expect(nomeDoZip({ quantidade: 3 })).toBe("xml-fiscais-todos-3notas.zip");
  });
});

describe("notas canceladas: o que entra na lista e no ZIP", () => {
  const NOTAS = [{ id: "a", status: "autorizado" }, { id: "c", status: "cancelado" }, { id: "b", status: "autorizado" }];

  it("incluir (com evento): todas as notas mais o XML do cancelamento", () => {
    expect(aplicarCanceladas(NOTAS, "com_evento")).toEqual({ notas: NOTAS, incluirEventos: true });
  });

  it("incluir só a nota: todas as notas, sem os arquivos de evento", () => {
    expect(aplicarCanceladas(NOTAS, "sem_evento")).toEqual({ notas: NOTAS, incluirEventos: false });
  });

  it("não incluir: a cancelada sai da lista (e, portanto, do ZIP)", () => {
    const resultado = aplicarCanceladas(NOTAS, "nao");
    expect(resultado.notas.map((nota) => nota.id)).toEqual(["a", "b"]);
    expect(resultado.incluirEventos).toBe(false);
  });

  it("somente canceladas: só elas, com o XML do cancelamento", () => {
    const resultado = aplicarCanceladas(NOTAS, "so");
    expect(resultado.notas.map((nota) => nota.id)).toEqual(["c"]);
    expect(resultado.incluirEventos).toBe(true);
  });

  it("opção desconhecida age como incluir; a tela oferece quatro opções", () => {
    expect(aplicarCanceladas(NOTAS, "x").notas).toHaveLength(3);
    expect(OPCOES_CANCELADAS.map((opcao) => opcao.id)).toEqual(["com_evento", "sem_evento", "nao", "so"]);
  });
});
