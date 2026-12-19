// @vitest-environment node
// Prazo legal para cancelar NFC-e (Ajuste SINIEF 19/16, cláusula 15): até 30 minutos após a autorização.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { processarEmissao } from "./emissaoService.js";

// ---------------------------------------------------------------- Constantes da cena
const CERTIFICADO_BASE64 = readFileSync(new URL("./__fixtures__/certificado-teste.pfx", import.meta.url)).toString("base64");
const CHAVE_NOTA = "35261112345678000195650010000000011234567890";
const AUTORIZACAO_PADRAO = "2026-11-20T15:00:00Z"; // 12:00 em São Paulo

// Resposta da SEFAZ para um evento de cancelamento aceito (cStat 135).
const RETORNO_EVENTO_ACEITO =
  `<retEnvEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><idLote>1</idLote><tpAmb>2</tpAmb><verAplic>SIM</verAplic><cOrgao>35</cOrgao>` +
  `<cStat>128</cStat><xMotivo>Lote de Evento Processado</xMotivo><retEvento versao="1.00"><infEvento><tpAmb>2</tpAmb><verAplic>SIM</verAplic><cOrgao>35</cOrgao>` +
  `<cStat>135</cStat><xMotivo>Evento registrado e vinculado a NF-e</xMotivo><chNFe>${CHAVE_NOTA}</chNFe><tpEvento>110111</tpEvento><nSeqEvento>1</nSeqEvento>` +
  `<dhRegEvento>2026-11-15T12:30:05-03:00</dhRegEvento><nProt>135260000000099</nProt></infEvento></retEvento></retEnvEvento>`;

// ---------------------------------------------------------------- Montagem das dependências
function montarDependencias({ autorizadaEm = AUTORIZACAO_PADRAO, horaAtual = "2026-11-20T15:20:00Z", modelo = 65, contingencia = null } = {}) {
  const documentoAutorizado = {
    id: "d1", loja_id: 7, modelo, serie: 1, numero: 1, ambiente: "homologacao", status: "autorizado",
    chave: CHAVE_NOTA, protocolo: "135260000000001", contingencia_documento_id: contingencia,
    rascunho: { dados: { emit: { CNPJ: "12345678000195" } } },
  };
  const dependencias = {
    podeConfigurar: vi.fn().mockResolvedValue(true),
    podeEmitir: vi.fn().mockResolvedValue(true),
    ufDaLoja: vi.fn().mockResolvedValue("SP"),
    segredoCertificado: vi.fn().mockResolvedValue({ pfx: CERTIFICADO_BASE64, senha: "teste-pedido-prime" }),
    documento: vi.fn().mockResolvedValue(documentoAutorizado),
    paraDanfe: vi.fn().mockResolvedValue({ ok: true, xml: "<x/>", fonte: "autorizada", documento: { dh_autorizacao: autorizadaEm, loja_id: 7 } }),
    proximaSequencia: vi.fn().mockResolvedValue(1),
    registrarEvento: vi.fn().mockResolvedValue({ ok: true }),
    enviar: vi.fn(async () => ({ ok: true, xml: RETORNO_EVENTO_ACEITO })),
    agora: () => new Date(horaAtual),
  };
  return dependencias;
}

const pedirCancelamento = (dependencias) =>
  processarEmissao({ acao: "cancelar", documentoId: "d1", xJust: "Venda desfeita pelo cliente no caixa" }, dependencias);

// ---------------------------------------------------------------- Cenários
describe("prazo de cancelamento da NFC-e (Ajuste SINIEF 19/16, cl. 15)", () => {
  it("até 30 minutos depois da autorização o cancelamento segue o fluxo normal", async () => {
    const dependencias = montarDependencias({ horaAtual: "2026-11-20T15:29:00Z" });
    expect((await pedirCancelamento(dependencias)).ok).toBe(true);
    expect(dependencias.enviar).toHaveBeenCalled();
  });

  it("passados os 30 minutos a recusa vem antes de assinar ou enviar, informando o limite e o caminho legal", async () => {
    const dependencias = montarDependencias({ horaAtual: "2026-11-20T15:31:00Z" });
    const resposta = await pedirCancelamento(dependencias);
    expect(resposta).toMatchObject({ ok: false, code: "PRAZO_EXPIRADO", prazoMin: 30 });
    expect(resposta.erro).toMatch(/30 minutos.*regularização.*SIPET/);
    expect(dependencias.enviar).not.toHaveBeenCalled();
    expect(dependencias.registrarEvento).not.toHaveBeenCalled();
  });

  it("no instante exato do limite o cancelamento já é recusado (a regra diz 'não superior a 30 minutos')", async () => {
    const resposta = await pedirCancelamento(montarDependencias({ horaAtual: "2026-11-20T15:30:00Z" }));
    expect(resposta.code).toBe("PRAZO_EXPIRADO");
  });

  it("NF-e (modelo 55) tem prazo próprio de 24 h e não é barrada pela regra dos 30 minutos", async () => {
    const dependencias = montarDependencias({ modelo: 55, horaAtual: "2026-11-20T18:00:00Z" });
    expect((await pedirCancelamento(dependencias)).code).not.toBe("PRAZO_EXPIRADO");
  });

  it("venda coberta por NFC-e de contingência segue a regra de substituição, sem os 30 minutos", async () => {
    const dependencias = montarDependencias({ horaAtual: "2026-11-21T10:00:00Z", contingencia: "c1" });
    expect((await pedirCancelamento(dependencias)).code).not.toBe("PRAZO_EXPIRADO");
  });

  it("sem data de autorização (registro antigo) nenhum bloqueio é inventado: a SEFAZ decide", async () => {
    const dependencias = montarDependencias({ autorizadaEm: null, horaAtual: "2026-11-21T10:00:00Z" });
    expect((await pedirCancelamento(dependencias)).code).not.toBe("PRAZO_EXPIRADO");
  });
});
