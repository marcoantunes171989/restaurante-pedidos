// @vitest-environment node
// Ação "xml" do serviço de emissão: consulta e download do XML de uma nota já emitida.
import { describe, it, expect, vi } from "vitest";
import { processarEmissao } from "./emissaoService.js";

// ---------------------------------------------------------------- Cena padrão
const CHAVE_DA_NOTA = "3".repeat(44);
const NOTA_AUTORIZADA = { id: "d1", loja_id: 7, modelo: 65, serie: 1, numero: 3, ambiente: "homologacao", status: "autorizado", chave: CHAVE_DA_NOTA, protocolo: "135" };
const RETORNO_COM_XML = { ok: true, fonte: "autorizada", xml: "<nfeProc/>", documento: NOTA_AUTORIZADA };

function montarDependencias({ operaCaixa = false, administra = false, retorno = RETORNO_COM_XML } = {}) {
  const podeEmitir = vi.fn(async () => operaCaixa);
  const podeConfigurar = vi.fn(async () => administra);
  const paraDanfe = vi.fn(async () => retorno);
  return { podeEmitir, podeConfigurar, paraDanfe };
}

const pedirXml = (dependencias, extras = {}) => processarEmissao({ acao: "xml", documentoId: "d1", ...extras }, dependencias);

describe("ação xml: consulta e download", () => {
  it("quem opera o caixa da loja recebe o XML junto dos dados do documento", async () => {
    const resposta = await pedirXml(montarDependencias({ operaCaixa: true }));
    expect(resposta).toMatchObject({ ok: true, xml: "<nfeProc/>", modelo: 65, serie: 1, numero: 3, chave: CHAVE_DA_NOTA, fonte: "autorizada" });
  });

  it("quem apenas administra a loja (sem caixa) também recebe", async () => {
    expect((await pedirXml(montarDependencias({ administra: true }))).ok).toBe(true);
  });

  it("sem permissão na loja a resposta é FORBIDDEN e o XML não vaza", async () => {
    const resposta = await pedirXml(montarDependencias());
    expect(resposta).toMatchObject({ ok: false, code: "FORBIDDEN" });
    expect(JSON.stringify(resposta)).not.toContain("nfeProc");
  });

  it("a permissão é checada na loja DONA da nota, ignorando a loja enviada pelo navegador", async () => {
    const dependencias = montarDependencias({ operaCaixa: true });
    await pedirXml(dependencias, { lojaId: 999 });
    expect(dependencias.podeEmitir).toHaveBeenCalledWith(7);
  });

  it("nota sem XML devolve SEM_XML e nota inexistente devolve NAO_ENCONTRADO", async () => {
    const semXml = montarDependencias({ operaCaixa: true, retorno: { ok: false, code: "SEM_XML", loja_id: 7 } });
    expect((await pedirXml(semXml)).code).toBe("SEM_XML");
    const inexistente = montarDependencias({ operaCaixa: true, retorno: null });
    expect((await processarEmissao({ acao: "xml", documentoId: "x" }, inexistente)).code).toBe("NAO_ENCONTRADO");
  });
});
