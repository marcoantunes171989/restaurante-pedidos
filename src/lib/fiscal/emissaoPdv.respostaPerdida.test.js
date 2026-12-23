// A resposta do envio demora ou se perde, mas a nota já saiu: o caixa confere a mesma nota.
import { describe, it, expect, vi, afterEach } from "vitest";
import { emitirReservada, LIMITE_RESPOSTA_ENVIO_MS } from "./emissaoPdv.js";

const AUTORIZADA = { ok: true, modelo: 65, danfe: { numero: 89, protocolo: { nProt: "123" } } };
const nunca = () => new Promise(() => {});
const servidor = ({ emitir = nunca, danfe = () => ({ ok: false, code: "SEM_XML" }) } = {}) =>
  vi.fn((corpo) => (corpo.acao === "emitir" ? emitir() : corpo.acao === "danfe" ? danfe() : { ok: false }));
const acoes = (postar) => postar.mock.calls.map(([c]) => c.acao);
const enviar = (postar) => emitirReservada({ documentoId: "d1", numero: 89, postar });

afterEach(() => { vi.useRealTimers(); });

describe("emitirReservada: resposta perdida", () => {
  it("sem resposta, mas a nota foi autorizada: mostra autorizada na primeira conferência, sem reenviar", async () => {
    vi.useFakeTimers();
    const postar = servidor({ danfe: () => AUTORIZADA });
    const p = enviar(postar);
    await vi.advanceTimersByTimeAsync(12000);
    expect(await p).toMatchObject({ estado: "autorizada", numero: 89, documentoId: "d1" });
    expect(acoes(postar)).toEqual(["emitir", "danfe"]);
  });

  it("a conexão cai: confere na hora", async () => {
    const postar = servidor({ emitir: () => ({ ok: false, code: "REDE" }), danfe: () => AUTORIZADA });
    expect(await enviar(postar)).toMatchObject({ estado: "autorizada", numero: 89 });
  });

  it("nada confirmado: desiste no limite como pendente, sem dizer que autorizou", async () => {
    vi.useFakeTimers();
    const postar = servidor({ danfe: () => ({ ok: true, danfe: { numero: 89, protocolo: null } }) });
    const p = enviar(postar);
    await vi.advanceTimersByTimeAsync(LIMITE_RESPOSTA_ENVIO_MS);
    expect(await p).toMatchObject({ estado: "erro", titulo: "Nota fiscal pendente", documentoId: "d1" });
    expect(acoes(postar).filter((a) => a === "emitir")).toHaveLength(1);
  });

  it("resposta demorada de SEFAZ fora do ar ainda leva à contingência", async () => {
    vi.useFakeTimers();
    const postar = vi.fn((c) => {
      if (c.acao === "emitir") return new Promise((r) => setTimeout(() => r({ ok: false, situacao: "indisponivel", podeContingencia: true }), 60000));
      if (c.acao === "contingencia") return { ok: true, numero: 90, documentoId: "d2" };
      return { ok: false, code: "SEM_XML" };
    });
    const p = enviar(postar);
    await vi.advanceTimersByTimeAsync(60000);
    expect(await p).toMatchObject({ estado: "contingencia", numero: 90 });
  });

  it("resposta rápida: nenhuma chamada a mais", async () => {
    const postar = servidor({ emitir: () => ({ ok: true, situacao: "autorizada", numero: 89 }) });
    expect(await enviar(postar)).toMatchObject({ estado: "autorizada" });
    expect(acoes(postar)).toEqual(["emitir"]);
  });
});
