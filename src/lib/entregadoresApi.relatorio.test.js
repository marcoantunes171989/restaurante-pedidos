import { describe, it, expect } from "vitest";
import { formatarMinutos } from "./entregadoresApi";

describe("formatarMinutos (relatório de entrega, migration 295)", () => {
  it("mostra minutos e horas de forma curta", () => {
    expect(formatarMinutos(42.4)).toBe("42 min");
    expect(formatarMinutos(135.2)).toBe("2h15");
    expect(formatarMinutos(60)).toBe("1h00");
  });
  it("sem dado mostra traço", () => {
    expect(formatarMinutos(null)).toBe("—");
    expect(formatarMinutos(undefined)).toBe("—");
  });
});
