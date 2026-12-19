// @vitest-environment node
// Reenvio de nota: a data-hora de emissão é renovada (a SEFAZ rejeita com 704 "emissão atrasada"),
// exceto quando a nota está "enviado" — nesse caso o conteúdo assinado precisa continuar idêntico.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

import { processarEmissao } from "./emissaoService.js";

// ---------------------------------------------------------------- Dados da nota usada nos cenários
const CERTIFICADO_BASE64 = readFileSync(new URL("./__fixtures__/certificado-teste.pfx", import.meta.url)).toString("base64");
const EMISSAO_ORIGINAL_SP = "2026-11-15T12:30:00"; // dhEmi 15:30Z visto em São Paulo
const EMISSAO_RENOVADA_SP = "2026-11-15T16:00:00"; // 19:00Z visto em São Paulo

const DADOS_DA_NOTA = {
  chave: "35261112345678000195650010000000071482135790",
  ide: {
    cUF: "35", cNF: "48213579", natOp: "Venda de mercadoria", mod: 65, serie: 1, nNF: 7,
    dhEmi: "2026-11-15T15:30:00Z", tpAmb: 2, cMunFG: "3550308",
  },
  emit: {
    CNPJ: "12345678000195", xNome: "Burger Teste Ltda", IE: "123456789012", CRT: "1",
    ender: { xLgr: "Rua das Flores", nro: "100", xBairro: "Centro", cMun: "3550308", xMun: "São Paulo", UF: "SP", CEP: "01001000" },
  },
  itens: [{
    cProd: "10", xProd: "X-Burger", NCM: "21069090", CFOP: "5102", uCom: "UN", qCom: 1, vUnCom: 30, vProd: 30,
    icms: { grupo: "ICMSSN102", orig: "0", CSOSN: "102" }, pis: { grupo: "PISNT", CST: "04" }, cofins: { grupo: "COFINSNT", CST: "04" },
  }],
  pag: {
    detPag: [{ tPag: "01", vPag: 30 }],
  },
};

const RETORNO_AUTORIZADO =
  `<retEnviNFe versao="4.00"><tpAmb>2</tpAmb><verAplic>SIM</verAplic><cStat>104</cStat><xMotivo>Lote processado</xMotivo><cUF>35</cUF>` +
  `<dhRecbto>2026-11-15T12:30:05-03:00</dhRecbto><protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>SIM</verAplic><chNFe>${DADOS_DA_NOTA.chave}</chNFe>` +
  `<dhRecbto>2026-11-15T12:30:05-03:00</dhRecbto><nProt>135260000000007</nProt><digVal>AAAA</digVal><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></retEnviNFe>`;

const documentoComStatus = (status) => ({
  id: "d1", loja_id: 7, modelo: 65, serie: 1, numero: 7, ambiente: "homologacao",
  status, chave: DADOS_DA_NOTA.chave, rascunho: { dados: DADOS_DA_NOTA },
});

// ---------------------------------------------------------------- Montagem das dependências
function montarDependencias() {
  const documentoReservado = { ...documentoComStatus("reservado"), chave: null };
  return {
    podeEmitir: vi.fn().mockResolvedValue(true),
    podeConfigurar: vi.fn().mockResolvedValue(true),
    ufDaLoja: vi.fn().mockResolvedValue("SP"),
    segredoCertificado: vi.fn().mockResolvedValue({ pfx: CERTIFICADO_BASE64, senha: "teste-pedido-prime" }),
    documento: vi.fn().mockResolvedValue(documentoReservado),
    enviar: vi.fn(async () => ({ ok: true, xml: RETORNO_AUTORIZADO })),
    registrar: vi.fn().mockResolvedValue({ ok: true }),
  };
}

// Emite uma nota que já existia com o status dado, no horário informado.
async function emitirNotaExistente(status, horaAtual) {
  const dependencias = montarDependencias();
  dependencias.agora = () => new Date(horaAtual);
  dependencias.renovarDhEmissao = vi.fn(async () => ({ ok: true }));
  dependencias.documento.mockResolvedValue(documentoComStatus(status));
  const resposta = await processarEmissao({ acao: "emitir", documentoId: "d1" }, dependencias);
  return { resposta, dependencias };
}

// Tudo que foi transmitido à SEFAZ, concatenado, para procurar a data-hora dentro do XML enviado.
const textoTransmitido = (dependencias) => dependencias.enviar.mock.calls.map((chamada) => JSON.stringify(chamada)).join("");

describe("o reenvio renova a data-hora de emissão", () => {
  it("nota com erro há horas é transmitida com a data-hora atual (16:00 em SP)", async () => {
    const { resposta, dependencias } = await emitirNotaExistente("erro", "2026-11-15T19:00:00Z");
    expect(resposta.ok).toBe(true);
    expect(textoTransmitido(dependencias)).toContain(EMISSAO_RENOVADA_SP);
    expect(textoTransmitido(dependencias)).not.toContain("2026-11-15T12:30:00");
    // O novo dhEmi é gravado ANTES de transmitir (a consulta posterior recompõe o mesmo XML).
    expect(dependencias.renovarDhEmissao).toHaveBeenCalledWith({ documentoId: "d1", dhEmi: "2026-11-15T19:00:00.000Z" });
  });

  it("se a gravação falhar (migration 192 ausente) a nota é transmitida mesmo assim e o evento registra a falha", async () => {
    const dependencias = montarDependencias();
    dependencias.agora = () => new Date("2026-11-15T19:00:00Z");
    dependencias.renovarDhEmissao = vi.fn(async () => { throw new Error("RPC não existe"); });
    dependencias.documento.mockResolvedValue(documentoComStatus("erro"));
    const resposta = await processarEmissao({ acao: "emitir", documentoId: "d1" }, dependencias);
    expect(resposta.ok).toBe(true);
    expect(textoTransmitido(dependencias)).toContain(EMISSAO_RENOVADA_SP);
    expect(dependencias.registrar.mock.calls[0][0].payload).toMatchObject({ dhEmiRenovadoSemGravar: true });
  });

  it("nota 'enviado' (a SEFAZ pode já ter recebido) mantém a data-hora original", async () => {
    const { dependencias } = await emitirNotaExistente("enviado", "2026-11-15T19:00:00Z");
    expect(textoTransmitido(dependencias)).toContain(EMISSAO_ORIGINAL_SP);
    expect(dependencias.renovarDhEmissao).not.toHaveBeenCalled();
  });

  it("nova tentativa logo em seguida (menos de 2 minutos) não altera a data-hora", async () => {
    const { dependencias } = await emitirNotaExistente("erro", "2026-11-15T15:31:00Z");
    expect(textoTransmitido(dependencias)).toContain(EMISSAO_ORIGINAL_SP);
  });

  it("quando o mês atual difere do mês da chave a data-hora fica intacta (a chave carrega AAMM)", async () => {
    const { dependencias } = await emitirNotaExistente("erro", "2026-12-02T15:00:00Z");
    expect(textoTransmitido(dependencias)).toContain(EMISSAO_ORIGINAL_SP);
  });
});
