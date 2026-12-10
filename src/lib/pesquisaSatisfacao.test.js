import { describe, expect, it } from "vitest";
import { resumoPesquisas, estrelas, tomMedia, previaPesquisa } from "./pesquisaSatisfacao";

const p = (o) => ({ id: Math.random(), pedido_id: "P1", status: "respondida", nota: 5, enviada_em: "2026-12-10T10:00:00Z", respondida_em: "2026-12-10T11:00:00Z", ...o });

describe("resumoPesquisas", () => {
  const linhas = [
    p({ id: 1, nota: 5, respondida_em: "2026-12-10T12:00:00Z" }), p({ id: 2, nota: 4 }), p({ id: 3, nota: 2, respondida_em: "2026-12-10T13:00:00Z", comentario: "Chegou frio" }),
    p({ id: 4, status: "enviada", nota: null, respondida_em: null }), p({ id: 5, status: "expirada", nota: null }), p({ id: 6, status: "agendada", nota: null }),
  ];
  it("média, satisfação, taxa de resposta e distribuição", () => {
    const r = resumoPesquisas(linhas);
    expect(r).toMatchObject({ enviadas: 5, respondidas: 3, aguardando: 1, insatisfeitos: 1, semResposta: 2 });
    expect(r.media).toBeCloseTo(11 / 3);
    expect(r.satisfacao).toBeCloseTo(2 / 3);
    expect(r.taxaResposta).toBeCloseTo(3 / 5);
    expect(r.distribuicao).toEqual({ 5: 1, 4: 1, 3: 0, 2: 1, 1: 0 });
  });
  it("recentes: mais nova primeiro; agendadas não contam", () => {
    expect(resumoPesquisas(linhas).recentes.map((x) => x.id)).toEqual([3, 1, 2]);
  });
  it("vazio não quebra", () => {
    expect(resumoPesquisas([])).toMatchObject({ enviadas: 0, respondidas: 0, media: null, satisfacao: null, taxaResposta: null });
    expect(resumoPesquisas(undefined).enviadas).toBe(0);
  });
  it("estrelas, tom e prévia", () => {
    expect(estrelas(4)).toBe("★★★★☆");
    expect(estrelas(0)).toBe("—");
    expect(tomMedia(4.7)).toBe("verde");
    expect(tomMedia(4.2)).toBe("alerta");
    expect(tomMedia(3.1)).toBe("critico");
    expect(tomMedia(null)).toBe("neutro");
    expect(previaPesquisa({ loja: "Burger" })).toContain("Oi, Maria!");
    expect(previaPesquisa({ modelo: "Nota {pedido}{nome}", pedido: "#7", nome: "" })).toBe("Nota #7");
  });
});
