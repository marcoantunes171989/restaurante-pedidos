/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import {
  coletarInfoDispositivo,
  extrairMarcaModelo,
  formatarLocalizacao,
  formatarMarcaModelo,
  rotuloDispositivo,
} from "./deviceInfo.js";

/** User-agents reais usados nos cenários. */
const UA = {
  iphone17:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  iphone16:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Version/16.0 Mobile/15E148 Safari/604.1",
  galaxy:
    "Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
  pixel:
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/119.0.0.0 Mobile Safari/537.36",
  edgeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
};

describe("accessControl/deviceInfo — marca/modelo e localização", () => {
  describe("extrairMarcaModelo a partir do user-agent", () => {
    it("reconhece o iPhone como Apple", () => {
      expect(extrairMarcaModelo(UA.iphone17, "Smartphone")).toEqual({ brand: "Apple", model: "iPhone" });
    });

    it("reconhece o código SM- de um Android como Samsung", () => {
      const { brand, model } = extrairMarcaModelo(UA.galaxy, "Smartphone");
      expect(brand).toBe("Samsung");
      expect(model).toMatch(/SM-S911B/i);
    });

    it("reconhece o Pixel como Google", () => {
      expect(extrairMarcaModelo(UA.pixel, "Smartphone")).toEqual({ brand: "Google", model: "Pixel 7" });
    });
  });

  it("coletarInfoDispositivo identifica tipo, nome e navegador de um desktop Windows", () => {
    const info = coletarInfoDispositivo(UA.edgeWindows);
    expect(info.deviceType).toBe("Desktop");
    expect(info.deviceName).toMatch(/Windows/i);
    expect(info.browser).toBe("Edge");
  });

  describe("formatarMarcaModelo", () => {
    it("usa o deviceName quando ele já é específico", () => {
      const dispositivo = { deviceName: "Samsung SM-S911B", deviceType: "Smartphone" };
      expect(formatarMarcaModelo(dispositivo)).toBe("Samsung SM-S911B");
    });

    it("deduz do userAgent quando o deviceName é genérico", () => {
      const dispositivo = { deviceName: "Smartphone", deviceType: "Smartphone", userAgent: UA.iphone16 };
      expect(formatarMarcaModelo(dispositivo)).toBe("Apple iPhone");
    });
  });

  it("rotuloDispositivo traz marca/modelo, sistema e navegador", () => {
    const rotulo = rotuloDispositivo({
      deviceName: "Apple iPhone",
      deviceType: "Smartphone",
      os: "iOS",
      browser: "Safari",
    });
    for (const parte of ["Apple iPhone", "iOS", "Safari"]) expect(rotulo).toContain(parte);
  });

  describe("formatarLocalizacao", () => {
    it("junta cidade, estado e país", () => {
      expect(formatarLocalizacao({ city: "Curitiba", state: "PR", country: "Brasil" })).toBe(
        "Curitiba / PR / Brasil",
      );
    });

    it("mostra travessão quando não há dados", () => {
      expect(formatarLocalizacao({})).toBe("—");
    });
  });
});
