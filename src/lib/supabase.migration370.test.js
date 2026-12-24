import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/370_convenio_estorno_nota_e_data.sql", "utf8");

describe("migration 370 — convênio: estorno, nota e data", () => {
  it("recusa o estorno de título em lote ou pago e cancela o que está em aberto", () => {
    expect(sql).toMatch(/l\.status = 'pago' or l\.fechamento_convenio_id is not null/);
    expect(sql).toContain("convenio_titulo_ja_faturado");
    expect(sql).toMatch(/set status = 'cancelado'/);
    expect(sql).toMatch(/after insert on public\.tab_venda_estorno/);
  });

  it("liga a nota autorizada ao título e só reabre lote sem pagamento e sem boleto", () => {
    expect(sql).toMatch(/after insert or update of status on public\.loja_fiscal_documento/);
    expect(sql).toMatch(/f\.status = 'faturado'/);
    expect(sql).toMatch(/not in \('emitido', 'vencido', 'pago'\)/);
  });

  it("data o título no fuso de São Paulo, sem funções expostas e com rollback", () => {
    expect(sql).toContain("America/Sao_Paulo");
    expect(sql.match(/revoke all on function/g)).toHaveLength(3);
    expect(sql).toContain("-- Rollback:");
  });
});
