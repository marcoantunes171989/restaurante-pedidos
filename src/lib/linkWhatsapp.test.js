import { describe, expect, it, vi } from "vitest";
import { linkWhatsappDaUrl, destinoDoLink, abrirLinkWhatsapp } from "./linkWhatsapp";

describe("link curto do WhatsApp", () => {
  it("reconhece só /c/<PREFIXO>/<código>", () => {
    expect(linkWhatsappDaUrl("/c/HAM/k3x9Qa7p")).toEqual({ prefixo: "HAM", codigo: "k3x9Qa7p" });
    expect(linkWhatsappDaUrl("/c/HAM/k3x9Qa7p/")).toEqual({ prefixo: "HAM", codigo: "k3x9Qa7p" });
    expect(linkWhatsappDaUrl("/cardapio")).toBeNull();
    expect(linkWhatsappDaUrl("/c/HAM/../x")).toBeNull();
    expect(destinoDoLink({ prefixo: "HAM" })).toBe("/cardapio?e=HAM");
  });
  it("avisa a abertura e vai para o cardápio (mesmo se o aviso falhar)", async () => {
    const fetchFn = vi.fn(async () => ({ ok: true }));
    const ir = vi.fn();
    await abrirLinkWhatsapp({ prefixo: "HAM", codigo: "k3x9Qa7p" }, { url: "https://x.supabase.co", chave: "anon", fetchFn, ir });
    expect(fetchFn).toHaveBeenCalledWith("https://x.supabase.co/functions/v1/whatsapp-evolution", expect.objectContaining({ method: "POST", body: JSON.stringify({ acao: "link_aberto", codigo: "k3x9Qa7p" }) }));
    expect(ir).toHaveBeenCalledWith("/cardapio?e=HAM");
    const ir2 = vi.fn();
    await abrirLinkWhatsapp({ prefixo: "HAM", codigo: "k3x9Qa7p" }, { url: "https://x.supabase.co", chave: "anon", fetchFn: async () => { throw new Error("rede"); }, ir: ir2 });
    expect(ir2).toHaveBeenCalledWith("/cardapio?e=HAM");
  });
});
