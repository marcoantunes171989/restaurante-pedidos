// Vários caixas abertos (migration 394): estorno e iFood dizem de qual caixa se trata.
// O comportamento no banco é provado em supabase/tests/caixas-394-integration.sql.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { baixarPedidoDoIfood, mensagemDaBaixa } from "./ifood";
import { mensagemDeRecusaDoCaixa } from "./parametrosCaixa";
import { buscarPreviaDoEstorno, estornarVenda, mensagemDoEstorno } from "./relatorios/historicos";

const AUSENTE = { data: null, error: { code: "PGRST202", message: "Could not find the function" } };
const OK = { data: { ok: true }, error: null };
const CASOS = [
  ["app_venda_estornar", { p_venda_id: 5, p_motivo: "m" }, (s, c) => estornarVenda(s, { vendaId: 5, motivo: "m", caixaId: c })],
  ["app_venda_estorno_previa", { p_venda_id: 5 }, (s, c) => buscarPreviaDoEstorno(s, 5, c)],
  ["app_ifood_baixar", { p_ifood_pedido_id: 5 }, (s, c) => baixarPedidoDoIfood(s, 5, c)],
];

describe.each(CASOS)("%s", (funcao, args, chamar) => {
  it("manda o caixa; sem caixa, chama como antes", async () => {
    const rpc = vi.fn().mockResolvedValue(OK);
    await chamar({ rpc }, 42);
    await chamar({ rpc });
    expect(rpc.mock.calls).toEqual([[funcao, { ...args, p_caixa_id: 42 }], [funcao, args]]);
  });
  it("banco sem a 394: repete sem o caixa", async () => {
    const rpc = vi.fn().mockResolvedValueOnce(AUSENTE).mockResolvedValueOnce(OK);
    await chamar({ rpc }, 42);
    expect(rpc.mock.calls[1]).toEqual([funcao, args]);
  });
  it("recusa do banco não é repetida", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: "P0001", message: "caixa_invalido" } });
    await Promise.resolve(chamar({ rpc }, 42)).catch(() => {});
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});

it("recusas viram texto claro", () => {
  expect(mensagemDeRecusaDoCaixa({ message: "escolha_o_caixa" })).toContain("mais de um caixa aberto");
  expect(mensagemDaBaixa({ message: "escolha_o_caixa" })).toContain("mais de um caixa aberto");
  expect(mensagemDoEstorno({ message: "escolha_o_caixa_do_estorno" })).toContain("de qual sai o dinheiro");
  expect(mensagemDoEstorno({ message: "caixa_do_estorno_invalido" })).toContain("não está mais aberto");
});

it("é a única 394 e não abre nada ao visitante", () => {
  expect(readdirSync("supabase/migrations").filter((f) => f.startsWith("394_"))).toEqual(["394_varios_caixas_abertos.sql"]);
  const sql = readFileSync("supabase/migrations/394_varios_caixas_abertos.sql", "utf8").split("-- Rollback:")[0];
  expect(sql).not.toMatch(/grant [^;]*\banon\b/);
});

// Provado em supabase/tests/caixas-394-sem-ifood.sql.
it("não exige o iFood (345), que só existe em homologação", () => {
  const sql = readFileSync("supabase/migrations/394_varios_caixas_abertos.sql", "utf8").split("-- Rollback:")[0];
  expect(sql).not.toMatch(/precheck 394:[^']*345/);
  expect(sql).toContain("if to_regprocedure('public.app_ifood_baixar(bigint)') is null then return; end if;");
});
