// @vitest-environment jsdom
import { readFileSync as lerArquivo } from "node:fs";
import { describe as grupo, it as caso, expect as esperar, vi } from "vitest";
import { rotaOperacaoMobile as rotaOperacao, abrirOperacaoMobile as abrirOperacao } from "./operacaoMobileNav";

const ORIGEM_DO_APP = "https://app.pedidoprime.com";

grupo("Operação Mobile: navegação", () => {
  caso("a rota é sempre /operacional (e nunca /app/tablet)", () => {
    esperar(rotaOperacao(ORIGEM_DO_APP)).toBe(
      "https://app.pedidoprime.com/operacional",
    );
  });

  caso("abre na MESMA aba (location.assign) para manter o sessionStorage/JWT da aba", () => {
    const atribuir = vi.fn();
    const localizacao = { origin: ORIGEM_DO_APP, assign: atribuir };
    abrirOperacao(localizacao);
    esperar(atribuir).toHaveBeenCalledTimes(1);
    esperar(atribuir).toHaveBeenCalledWith("https://app.pedidoprime.com/operacional");
  });

  caso("não abre outra aba (window.open com noopener perderia a herança do sessionStorage)", () => {
    const espiaoAbrir = vi.spyOn(window, "open");
    abrirOperacao({ origin: ORIGEM_DO_APP, assign: vi.fn() });
    esperar(espiaoAbrir).not.toHaveBeenCalled();
    espiaoAbrir.mockRestore();
  });
});

grupo("proteção contra regressão: item 'Operação Mobile' do menu Admin (src/App.jsx)", () => {
  // O clique dos itens do menu lateral mora em src/app/MenuLateralAdmin.jsx (saiu do App).
  const textoDoApp = lerArquivo("src/app/MenuLateralAdmin.jsx", "utf8");
  const posicaoDoItem = textoDoApp.indexOf("function aoClicar(it)");
  const trechoDoItem = textoDoApp.slice(posicaoDoItem, posicaoDoItem + 400);

  caso("o handler não usa window.open (causa raiz do bug: aba nova sem sessionStorage)", () => {
    esperar(posicaoDoItem).toBeGreaterThan(-1);
    esperar(trechoDoItem).not.toContain("window.open");
    esperar(trechoDoItem).toContain("abrirOperacaoMobile");
  });

  caso("não restaura rota protegida depois do login por credenciais", () => {
    // aplicarLogin: depois das credenciais sempre cai na home do perfil, nunca
    // na URL anterior; um redirect genérico não pode voltar a existir aqui.
    // (a regra mora em lib/appLogin.js, extraída do App)
    esperar(lerArquivo("src/lib/appLogin.js", "utf8")).toContain("Credenciais / pós-reload de login: SEMPRE home do perfil.");
  });

  caso("mantém o guard de acesso operacional na rota /operacional (aplicarRota)", () => {
    // Quem não tem acessosOperacionais continua indo para o fallback seguro.
    // A decisão de rota mora em lib/appRota.js (extraída do App).
    const textoDaRota = lerArquivo("src/lib/appRota.js", "utf8");
    const posicaoFuncao = textoDaRota.indexOf("function rotaOperacional(");
    const trechoFuncao = textoDaRota.slice(posicaoFuncao, posicaoFuncao + 600);
    esperar(posicaoFuncao).toBeGreaterThan(-1);
    esperar(textoDaRota).toContain("classificarPathname");
    esperar(textoDaRota).toContain('case "operacional":');
    esperar(trechoFuncao).toContain("if (!ctx.temAcessoOperacional(user)) return negada(user, ctx);");
    esperar(textoDaRota).toContain("irParaFallbackSeguroDoApp(user, ctx)");
  });

  caso("logoutSupabaseAuth continua protegendo contra JWT órfão sem marcador de sessão", () => {
    esperar(lerArquivo("src/lib/appLogin.js", "utf8")).toContain("await s.logoutSupabaseAuth();");
  });
});
