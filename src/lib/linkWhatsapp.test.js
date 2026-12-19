import { describe as grupo, expect as esperar, it as caso, vi } from "vitest";
import { linkWhatsappDaUrl as lerLink, destinoDoLink as destino, abrirLinkWhatsapp as abrirLink } from "./linkWhatsapp";

const LINK_DE_TESTE = { prefixo: "HAM", codigo: "k3x9Qa7p" };
const AMBIENTE_BASE = { url: "https://x.supabase.co", chave: "anon" };
const DESTINO_CARDAPIO = "/cardapio?e=HAM";

grupo("link curto do WhatsApp", () => {
  caso("só o formato /c/<PREFIXO>/<código> é aceito", () => {
    esperar(lerLink("/c/HAM/k3x9Qa7p")).toEqual(LINK_DE_TESTE);
    esperar(lerLink("/c/HAM/k3x9Qa7p/")).toEqual(LINK_DE_TESTE);
    esperar(lerLink("/cardapio")).toBeNull();
    esperar(lerLink("/c/HAM/../x")).toBeNull();
    esperar(destino({ prefixo: "HAM" })).toBe(DESTINO_CARDAPIO);
  });
  caso("notifica a abertura e segue ao cardápio, inclusive se a notificação falhar", async () => {
    const buscaOk = vi.fn(async () => ({ ok: true }));
    const irPara = vi.fn();
    await abrirLink(LINK_DE_TESTE, { ...AMBIENTE_BASE, fetchFn: buscaOk, ir: irPara });
    esperar(buscaOk).toHaveBeenCalledWith("https://x.supabase.co/functions/v1/whatsapp-evolution", esperar.objectContaining({ method: "POST", body: JSON.stringify({ acao: "link_aberto", codigo: "k3x9Qa7p" }) }));
    esperar(irPara).toHaveBeenCalledWith(DESTINO_CARDAPIO);
    const irParaAposFalha = vi.fn();
    await abrirLink(LINK_DE_TESTE, { ...AMBIENTE_BASE, fetchFn: async () => { throw new Error("rede"); }, ir: irParaAposFalha });
    esperar(irParaAposFalha).toHaveBeenCalledWith(DESTINO_CARDAPIO);
  });
});
