// Funções de leitura do GPS (migrations 306, 308 e 309): campo de um "record" só pode ser lido
// depois que o select achou uma linha. Antes da correção, o link de acompanhamento falhava
// depois da entrega ("record v_pos is not assigned yet") e o trajeto de entrega sem código também.
import { describe, expect, it } from "vitest";
import { functionBodyIn, readMigration, stripComments } from "./helpers/migration-sql.js";

const CASOS = [
  ["308_entrega_trajeto_e_comprovante.sql", "app_entrega_trajeto", "v_comp"],
  ["309_entrega_link_acompanhamento_whatsapp.sql", "pub_acompanhar_por_link", "v_pos"],
];

describe("GPS: record só é lido depois do 'if found'", () => {
  it.each(CASOS)("%s → %s", (arquivo, funcao, registro) => {
    const corpo = stripComments(functionBodyIn(readMigration(arquivo), funcao)).toLowerCase();
    const leituras = [...corpo.matchAll(new RegExp(`\\b${registro}\\.[a-z_]+`, "g"))].map((m) => m.index);
    expect(leituras.length).toBeGreaterThan(0);
    const select = corpo.indexOf(`into ${registro}`);
    const found = corpo.indexOf("if found then", select);
    const fim = corpo.indexOf("end if;", found);
    expect(found).toBeGreaterThan(select);
    for (const i of leituras) expect(i > found && i < fim).toBe(true);
  });

  it("o link de acompanhamento nunca devolve o código de entrega depois da entrega", () => {
    const corpo = stripComments(functionBodyIn(readMigration("309_entrega_link_acompanhamento_whatsapp.sql"), "pub_acompanhar_por_link")).toLowerCase();
    expect(corpo).toContain("'codigoentrega', case when v_ativo then v_pedido.codigo_entrega end");
    expect(corpo).toContain("v_pedido.entregue_cliente_em is null");
  });
});
