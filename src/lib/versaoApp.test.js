// @vitest-environment jsdom
import { describe as grupo, it as caso, expect as esperar, vi, afterEach as depoisDeCada } from "vitest";
import { versaoPublicada as lerPublicada, versaoDesatualizada as desatualizada, versaoRodando as lerRodando, forcarAtualizacaoApp as forcarAtualizacao } from "./versaoApp.js";

const URL_DO_CAIXA = "https://homologacao.pedidoprime.com.br/app/caixa";

grupo("versão do sistema: aba antiga contra versão publicada", () => {
  caso("lê o APP_VERSION do sw.js sem usar cache", async () => {
    const buscaSimulada = vi.fn(async () => ({ text: async () => 'const BUILD_TIME = "1"; const APP_VERSION   = "0e20b7a";' }));
    esperar(await lerPublicada(buscaSimulada)).toBe("0e20b7a");
    esperar(buscaSimulada).toHaveBeenCalledWith("/sw.js", { cache: "no-store" });
  });
  caso("sw.js com placeholder, vazio ou com erro de rede: não afirma versão alguma", async () => {
    esperar(await lerPublicada(async () => ({ text: async () => 'const APP_VERSION = "__APP_VERSION__";' }))).toBeNull();
    esperar(await lerPublicada(async () => ({ text: async () => "" }))).toBeNull();
    esperar(await lerPublicada(async () => { throw new Error("offline"); })).toBeNull();
  });
  caso("só acusa quando as duas versões existem e diferem; 'local' nunca incomoda", () => {
    esperar(desatualizada("ab5e177", "0e20b7a")).toBe(true);
    esperar(desatualizada("0e20b7a", "0e20b7a")).toBe(false);
    esperar(desatualizada("local", "0e20b7a")).toBe(false);
    esperar(desatualizada("ab5e177", null)).toBe(false);
  });
  caso("a versão em execução é um texto (commit no build, 'local' fora dele)", () => {
    esperar(typeof lerRodando()).toBe("string");
    esperar(lerRodando().length).toBeGreaterThan(0);
  });
});

grupo("forçar atualização: o SW em espera assume, os caches somem e a aba recarrega", () => {
  depoisDeCada(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  caso("manda SKIP_WAITING ao SW em espera, apaga os caches e recarrega a URL atual", async () => {
    const postarMensagem = vi.fn();
    const obterRegistro = vi.fn(async () => ({ waiting: { postMessage: postarMensagem } }));
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: obterRegistro } });
    const nomesDosCaches = ["pedido-prime-1"];
    const apagarCache = vi.fn(async () => true);
    const cachesSimulado = { keys: vi.fn(async () => nomesDosCaches), delete: apagarCache };
    vi.stubGlobal("caches", cachesSimulado);
    const substituir = vi.fn();
    vi.stubGlobal("window", { caches: cachesSimulado, location: { href: URL_DO_CAIXA, replace: substituir } });

    await forcarAtualizacao();

    esperar(postarMensagem).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    esperar(apagarCache).toHaveBeenCalledWith("pedido-prime-1");
    esperar(substituir).toHaveBeenCalledTimes(1);
    const urlFinal = substituir.mock.calls[0][0];
    esperar(urlFinal).toContain(URL_DO_CAIXA);
    esperar(urlFinal).toContain("atualizar=");
  });

  caso("sem Service Worker nem Cache API, recarrega do mesmo jeito (o operador nunca fica travado)", async () => {
    vi.stubGlobal("navigator", {});
    const substituir = vi.fn();
    vi.stubGlobal("window", { location: { href: URL_DO_CAIXA, replace: substituir } });

    await forcarAtualizacao();

    esperar(substituir).toHaveBeenCalledTimes(1);
  });
});
