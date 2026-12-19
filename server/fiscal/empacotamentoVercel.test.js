// @vitest-environment node
// Proteção contra a falha que derrubou a emissão no HML: arquivos lidos só em tempo de execução (schemas XSD, xmllint.wasm,
// endereços da SEFAZ, cadeia ICP) ficando fora do pacote da função na Vercel. O empacotador (nft) não enxerga caminhos
// montados dinamicamente, então eles precisam estar listados em vercel.json.
import { it, describe, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";

// ---------------------------------------------------------------- Leitura da configuração
const RAIZ_DO_PROJETO = new URL("../../", import.meta.url);
const configuracaoVercel = JSON.parse(readFileSync(new URL("vercel.json", RAIZ_DO_PROJETO), "utf8"));
const funcaoEmitir = configuracaoVercel.functions?.["api/fiscal-emitir.js"] || {};

const CAMINHOS_INCLUIDOS_OBRIGATORIOS = ["server/fiscal/schemas/**", "server/fiscal/ibpt/**", "server/fiscal/sefaz/**", "node_modules/xmllint-wasm/**"];
const ARQUIVOS_LIDOS_EM_EXECUCAO = [
  "node_modules/xmllint-wasm/xmllint.wasm",
  "server/fiscal/sefaz/enderecos.json",
  "server/fiscal/sefaz/icp/ICP-Brasilv10.crt",
  "server/fiscal/schemas/MANIFESTO.json",
];

describe("pacote da função /api/fiscal-emitir na Vercel", () => {
  it("lista explicitamente schemas XSD, ibpt, sefaz e o xmllint.wasm", () => {
    const incluidos = String(funcaoEmitir.includeFiles || "");
    for (const caminho of CAMINHOS_INCLUIDOS_OBRIGATORIOS) expect(incluidos, caminho).toContain(caminho);
  });

  it("o tempo máximo comporta a espera da SEFAZ (30 s) mais validação e gravação", () => {
    expect(funcaoEmitir.maxDuration).toBeGreaterThanOrEqual(45);
    expect(funcaoEmitir.maxDuration).toBeLessThanOrEqual(60); // teto do plano Hobby
  });

  it("todo arquivo lido em tempo de execução existe no repositório", () => {
    for (const caminhoRelativo of ARQUIVOS_LIDOS_EM_EXECUCAO) {
      expect(existsSync(new URL(caminhoRelativo, RAIZ_DO_PROJETO)), caminhoRelativo).toBe(true);
    }
  });
});
