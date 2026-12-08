import { describe, expect, it } from "vitest";
import {
  amostrarPontos, deveEnviarPonto, distanciaMetros, distanciaPercorrida, embedGoogleMaps, formatarDistancia,
  haQuantoTempo, linkRotaGoogleMaps, linkTrajetoGoogleMaps, situacaoDistancia,
} from "./geo.js";

describe("geo", () => {
  it("distância entre dois pontos (≈111 m por 0,001° de latitude)", () => {
    expect(Math.round(distanciaMetros({ lat: -23.5, lng: -46.6 }, { lat: -23.501, lng: -46.6 }))).toBe(111);
    expect(distanciaMetros(null, { lat: 0, lng: 0 })).toBe(Infinity);
  });

  it("manda o ponto no primeiro, ao andar 20 m ou a cada 15 s", () => {
    const ultimo = { lat: -23.5, lng: -46.6, em: 1000 };
    expect(deveEnviarPonto(null, ultimo)).toBe(true);
    expect(deveEnviarPonto(ultimo, { lat: -23.50005, lng: -46.6 }, { agora: 5000 })).toBe(false); // ~5 m, 4 s
    expect(deveEnviarPonto(ultimo, { lat: -23.5003, lng: -46.6 }, { agora: 5000 })).toBe(true); // ~33 m
    expect(deveEnviarPonto(ultimo, { lat: -23.5, lng: -46.6 }, { agora: 16001 })).toBe(true); // 15 s parado
  });

  it("textos e links", () => {
    const agora = Date.parse("2026-12-08T20:00:00Z");
    expect(haQuantoTempo("2026-12-08T19:59:55Z", agora)).toBe("agora");
    expect(haQuantoTempo("2026-12-08T19:59:20Z", agora)).toBe("há 40 s");
    expect(haQuantoTempo("2026-12-08T19:57:00Z", agora)).toBe("há 3 min");
    expect(embedGoogleMaps({ lat: -23.5, lng: -46.6 })).toBe("https://maps.google.com/maps?q=-23.5,-46.6&z=16&output=embed");
    expect(linkRotaGoogleMaps({ lat: 1, lng: 2 }, "Rua A, 10")).toContain("destination=Rua%20A%2C%2010");
  });
});

describe("trajeto", () => {
  it("amostra pontos mantendo o primeiro e o último", () => {
    const pts = Array.from({ length: 30 }, (_, i) => ({ lat: i, lng: i }));
    const a = amostrarPontos(pts, 10);
    expect(a).toHaveLength(10);
    expect(a[0]).toBe(pts[0]);
    expect(a.at(-1)).toBe(pts[29]);
  });

  it("link do trajeto com origem, destino e paradas", () => {
    const url = linkTrajetoGoogleMaps([{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }, { lat: 3, lng: 3 }]);
    expect(url).toContain("origin=1,1");
    expect(url).toContain("destination=3,3");
    expect(url).toContain("waypoints=2%2C2");
  });

  it("distância percorrida, texto e situação", () => {
    expect(Math.round(distanciaPercorrida([{ lat: -23.5, lng: -46.6 }, { lat: -23.501, lng: -46.6 }, { lat: -23.502, lng: -46.6 }]))).toBe(222);
    expect(formatarDistancia(15.4)).toBe("15 m");
    expect(formatarDistancia(1234)).toBe("1,2 km");
    expect(situacaoDistancia(15)).toBe("perto");
    expect(situacaoDistancia(300)).toBe("atencao");
    expect(situacaoDistancia(900)).toBe("longe");
    expect(situacaoDistancia(null)).toBeNull();
  });
});
