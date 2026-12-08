import { describe, expect, it } from "vitest";
import { alertaDaConfirmacao, alertasGpsParado, confirmadasHoje } from "./alertasEntrega.js";

const agora = Date.parse("2026-12-08T20:00:00Z");
const ha = (min) => new Date(agora - min * 60000).toISOString();

describe("alertas das entregas", () => {
  it("GPS parado há 3 min ou mais, só com entrega na rua", () => {
    const mapa = [
      { entregadorId: 1, nome: "Carlos", desde: ha(30), posicao: { em: ha(5) }, entregas: [{ entregueEm: null }] },
      { entregadorId: 2, nome: "Duda", desde: ha(30), posicao: { em: ha(1) }, entregas: [{ entregueEm: null }] },
      { entregadorId: 3, nome: "Lia", desde: ha(4), posicao: null, entregas: [{ entregueEm: null }] },
      { entregadorId: 4, nome: "Rui", desde: ha(1), posicao: null, entregas: [{ entregueEm: null }] },
    ];
    expect(alertasGpsParado(mapa, agora).map((a) => [a.nome, a.tipo, a.minutos])).toEqual([["Carlos", "gps_parado", 5], ["Lia", "gps_sem_sinal", 4]]);
  });

  it("confirmadas hoje, mais recentes primeiro", () => {
    const orders = [
      { id: "a", entregueClienteEmISO: "2026-12-08T10:00:00", status: "ready" },
      { id: "b", entregueClienteEmISO: "2026-12-08T12:00:00", status: "ready" },
      { id: "c", entregueClienteEmISO: "2026-12-07T23:00:00", status: "ready" },
      { id: "d", status: "ready" },
    ];
    expect(confirmadasHoje(orders, new Date("2026-12-08T15:00:00")).map((o) => o.id)).toEqual(["b", "a"]);
  });

  it("confirmação sem GPS e longe do endereço", () => {
    const p = { id: "x", numero: 9, customer: "Ana" };
    expect(alertaDaConfirmacao(p, { ok: true, entregueEm: ha(1), comprovante: null }).tipo).toBe("sem_gps");
    const t = { ok: true, entregueEm: ha(1), comprovante: { lat: -23.5, lng: -46.6 } };
    expect(alertaDaConfirmacao(p, t, null)).toBeNull(); // sem coordenadas do endereço não dá para medir
    expect(alertaDaConfirmacao(p, t, { lat: -23.5005, lng: -46.6 })).toBeNull(); // ~55 m
    expect(alertaDaConfirmacao(p, t, { lat: -23.51, lng: -46.6 }).tipo).toBe("longe"); // ~1,1 km
  });
});
