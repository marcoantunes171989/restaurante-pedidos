/** @vitest-environment jsdom */
// Caracterização dos formatadores puros do Controle de Acessos (valores conferidos contra o código anterior).
import { describe, expect, it } from "vitest";
import { mascararIp, rotuloDispositivo, extrairMarcaModelo } from "./deviceInfo.js";
import { resolverTelaAcesso } from "./screens.js";
import { classificarPresenca, formatarDuracao, formatarTempoRelativo, duracaoSessaoMs } from "./sessionDuration.js";

describe("mascararIp", () => {
  it.each([
    [undefined, "—"], ["", "—"], ["—", "—"], ["unknown", "—"],
    ["177.23.45.67", "177.23.xxx.xxx"],
    ["2001:db8:85a3:0:0:8a2e:370:7334", "2001:db8:85a3:xxxx"],
    ["::1", "::1:xxxx"],
    ["abc", "abc"], ["1.2.3", "1.2.3"],
  ])("%s -> %s", (ip, esperado) => expect(mascararIp(ip)).toBe(esperado));
});

describe("rotuloDispositivo e marca/modelo", () => {
  it("junta marca/modelo, SO, navegador e PWA", () => {
    expect(rotuloDispositivo({ deviceName: "Apple iPhone", os: "iOS", browser: "Safari", isPwa: true })).toBe("Apple iPhone · iOS • Safari • PWA");
    expect(rotuloDispositivo({ deviceName: "Apple iPhone" })).toBe("Apple iPhone");
    expect(rotuloDispositivo({ os: "Linux" })).toBe("Linux");
    expect(rotuloDispositivo({})).toBe("—");
    expect(rotuloDispositivo({ deviceType: "Tablet" })).toBe("Tablet");
  });

  it("Windows, Xbox, Chromebook, Linux e UA opaco", () => {
    expect(extrairMarcaModelo("Mozilla/5.0 (Windows NT 10.0; Xbox)")).toEqual({ brand: "Microsoft", model: "Xbox" });
    expect(extrairMarcaModelo("Mozilla/5.0 (Windows NT 10.0; Surface)")).toEqual({ brand: "Microsoft", model: "Surface" });
    expect(extrairMarcaModelo("Mozilla/5.0 (Windows NT 10.0)")).toEqual({ brand: "PC", model: "Windows" });
    expect(extrairMarcaModelo("Mozilla/5.0 (X11; CrOS x86_64)")).toEqual({ brand: "Google", model: "Chromebook" });
    expect(extrairMarcaModelo("Mozilla/5.0 (X11; Linux x86_64)")).toEqual({ brand: "PC", model: "Linux" });
    expect(extrairMarcaModelo("curl/8", "Tablet")).toEqual({ brand: null, model: "Tablet" });
    expect(extrairMarcaModelo("curl/8", "")).toEqual({ brand: null, model: "—" });
  });
});

describe("resolverTelaAcesso — padrões", () => {
  it("padrões, rótulo desconhecido e aba desconhecida", () => {
    expect(resolverTelaAcesso()).toEqual({ screenKey: "login", screenLabel: "login", route: "/" });
    expect(resolverTelaAcesso({ activeTab: "admin" })).toEqual({ screenKey: "admin.dashboard", screenLabel: "Dashboard", route: "/admin/dashboard" });
    expect(resolverTelaAcesso({ activeTab: "admin", adminSection: "nova" })).toEqual({ screenKey: "admin.nova", screenLabel: "Admin · nova", route: "/admin/nova" });
    expect(resolverTelaAcesso({ activeTab: "opmobile" })).toEqual({ screenKey: "opmobile.central", screenLabel: "Operacional · Central", route: "/operacional" });
    expect(resolverTelaAcesso({ activeTab: "opmobile", opmobileTab: "x" })).toEqual({ screenKey: "opmobile.x", screenLabel: "Operacional · x", route: "/operacional/x" });
    expect(resolverTelaAcesso({ activeTab: "tablet" })).toEqual({ screenKey: "tablet", screenLabel: "Tablet / Mesa", route: "/app/tablet" });
  });
});

describe("sessionDuration — bordas", () => {
  const agora = Date.UTC(2026, 11, 17, 12);
  const atras = (ms) => new Date(agora - ms).toISOString();

  it("presença nos limites e com valor do banco", () => {
    expect(classificarPresenca({ lastActivityAt: atras(120_000) }, agora)).toBe("online");
    expect(classificarPresenca({ lastActivityAt: atras(120_001) }, agora)).toBe("inativo");
    expect(classificarPresenca({ lastActivityAt: atras(600_001) }, agora)).toBe("offline");
    expect(classificarPresenca({ lastActivityAt: "lixo" }, agora)).toBe("offline");
    expect(classificarPresenca({ presence: "online", status: "active" }, agora)).toBe("online");
    expect(classificarPresenca({ presence: "x", status: "closed" }, agora)).toBe("x");
    expect(classificarPresenca(null)).toBe("offline");
  });

  it.each([
    [undefined, "—"], [-1, "—"], [0, "1min"], [59_999, "1min"], [3_600_000, "1h"], [3_660_000, "1h 01min"], ["5000", "1min"],
  ])("duração %s -> %s", (v, esperado) => expect(formatarDuracao(v)).toBe(esperado));

  it("duração em segundos", () => {
    expect(formatarDuracao(119.99, { emSegundos: true })).toBe("1min");
    expect(formatarDuracao(-0.5, { emSegundos: true })).toBe("—");
  });

  it("duração da sessão aberta usa o instante atual; sem login é zero", () => {
    expect(duracaoSessaoMs({ loginAt: atras(5000) }, agora)).toBe(5000);
    expect(duracaoSessaoMs({ loginAt: atras(5000), logoutAt: atras(9000) }, agora)).toBe(0);
    expect(duracaoSessaoMs({}, agora)).toBe(0);
    expect(duracaoSessaoMs(null, agora)).toBe(0);
  });

  it.each([
    [-5000, "agora"], [9999, "agora"], [10_000, "há 10 segundos"], [60_000, "há 1 min"],
    [3_600_000, "há 1h"], [47 * 3_600_000, "há 47h"], [48 * 3_600_000, "há 2 dias"], [24 * 3_600_000 * 100, "há 100 dias"],
  ])("tempo relativo %s -> %s", (ms, esperado) => expect(formatarTempoRelativo(atras(ms), agora)).toBe(esperado));

  it("tempo relativo sem data", () => {
    expect(formatarTempoRelativo("", agora)).toBe("—");
    expect(formatarTempoRelativo("lixo", agora)).toBe("—");
  });
});
