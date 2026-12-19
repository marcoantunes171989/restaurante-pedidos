/** @vitest-environment node */
import { describe as grupo, expect as esperar, it as caso } from "vitest";
import {
  coletarInfoDispositivo as coletarInfo,
  extrairMarcaModelo as extrairMarca,
  formatarLocalizacao as formatarLocal,
  formatarMarcaModelo as formatarMarca,
  rotuloDispositivo as montarRotulo,
} from "./deviceInfo.js";

/** User-agents de navegadores reais, usados como entrada dos cenários. */
const AGENTES = {
  iphoneIos17:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  iphoneIos16:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Version/16.0 Mobile/15E148 Safari/604.1",
  samsungGalaxy:
    "Mozilla/5.0 (Linux; Android 14; SM-S911B Build/UP1A) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
  googlePixel:
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/119.0.0.0 Mobile Safari/537.36",
  edgeNoWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
};

grupo("informações do dispositivo no controle de acesso", () => {
  grupo("marca e modelo extraídos do user-agent", () => {
    caso("iPhone é identificado como Apple", () => {
      esperar(extrairMarca(AGENTES.iphoneIos17, "Smartphone")).toEqual({ brand: "Apple", model: "iPhone" });
    });

    caso("código SM- em Android é identificado como Samsung", () => {
      const { brand: marca, model: modelo } = extrairMarca(AGENTES.samsungGalaxy, "Smartphone");
      esperar(marca).toBe("Samsung");
      esperar(modelo).toMatch(/SM-S911B/i);
    });

    caso("Pixel é identificado como Google", () => {
      esperar(extrairMarca(AGENTES.googlePixel, "Smartphone")).toEqual({ brand: "Google", model: "Pixel 7" });
    });
  });

  caso("um desktop Windows com Edge tem tipo, nome e navegador reconhecidos", () => {
    const info = coletarInfo(AGENTES.edgeNoWindows);
    esperar(info.deviceType).toBe("Desktop");
    esperar(info.deviceName).toMatch(/Windows/i);
    esperar(info.browser).toBe("Edge");
  });

  grupo("texto de marca e modelo", () => {
    caso("mantém o deviceName quando ele já é específico", () => {
      const aparelho = { deviceName: "Samsung SM-S911B", deviceType: "Smartphone" };
      esperar(formatarMarca(aparelho)).toBe("Samsung SM-S911B");
    });

    caso("recorre ao userAgent quando o deviceName é genérico", () => {
      const aparelho = { deviceName: "Smartphone", deviceType: "Smartphone", userAgent: AGENTES.iphoneIos16 };
      esperar(formatarMarca(aparelho)).toBe("Apple iPhone");
    });
  });

  caso("o rótulo do dispositivo inclui marca/modelo, sistema e navegador", () => {
    const rotulo = montarRotulo({
      deviceName: "Apple iPhone", deviceType: "Smartphone", os: "iOS", browser: "Safari",
    });
    for (const trecho of ["Apple iPhone", "iOS", "Safari"]) esperar(rotulo).toContain(trecho);
  });

  grupo("texto da localização", () => {
    caso("une cidade, estado e país", () => {
      esperar(formatarLocal({ city: "Curitiba", state: "PR", country: "Brasil" })).toBe(
        "Curitiba / PR / Brasil",
      );
    });

    caso("sem dados mostra um travessão", () => {
      esperar(formatarLocal({})).toBe("—");
    });
  });
});
