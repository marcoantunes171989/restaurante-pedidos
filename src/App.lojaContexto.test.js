import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Teste estrutural: confere, no texto do código-fonte, a fiação da "empresa em foco".
// Não prova isolamento em execução — só garante que as peças continuam ligadas.
const ler = (caminho) => readFileSync(new URL(caminho, import.meta.url), "utf8");

const fontes = {
  app: ler("./App.jsx"),
  rotas: ler("./hooks/useRotasDoApp.js"),
  login: ler("./lib/appLogin.js"),
  sessao: ler("./lib/appSessaoLogin.js"),
  cozinha: ler("./app/CozinhaKds.jsx"),
};

/** Exige que cada trecho apareça no arquivo indicado. */
function exigirTrechos(arquivo, trechos) {
  for (const trecho of trechos) expect(fontes[arquivo], `${arquivo}: ${trecho}`).toContain(trecho);
}

describe("empresa em foco: ligações estruturais do App", () => {
  it("começa sem empresa e só hidrata dentro de aplicarLogin", () => {
    exigirTrechos("app", [
      "const [lojaContexto, setLojaContexto] = useState(null)",
      "const [lojaContextoHydrated, setLojaContextoHydrated] = useState(false)",
    ]);
    exigirTrechos("login", [
      "hidratarLojaContextoPersistido(credOk, lojas, { lojaPrincipalId: LOJA_PRINCIPAL_SUPER_ADMIN_ID })",
    ]);
    // Leitura direta do storage na criação do estado seria vazamento entre sessões.
    expect(fontes.app).not.toContain("useState(() => lerLojaContextoPersistido()?.lojaId ?? null)");
  });

  it("a gravação no storage espera a hidratação terminar", () => {
    exigirTrechos("app", ["persistirLojaContextoSePronto({", "hydrated: lojaContextoHydrated"]);
    exigirTrechos("rotas", [
      "if (!currentUser || !lojaContextoHydrated || rotaInicialRef.current) return",
    ]);
  });

  it("cozinha exige contexto validado e o logout desfaz hidratação e storage", () => {
    exigirTrechos("app", [
      "podeMontarPainelCozinha({",
    ]);
    exigirTrechos("cozinha", ["{lojaInfo && <span", "· {lojaInfo.nome}"]);
    exigirTrechos("sessao", ["limparLojaContextoPersistido();"]);
    exigirTrechos("login", ["setLojaContextoHydrated(false)"]);

    // Ordem do logout: marcadores locais limpos antes de zerar o usuário.
    const corpoLogout = fontes.login.slice(fontes.login.indexOf("async function logout() {"));
    const posLimpeza = corpoLogout.indexOf("limparMarcadoresSessaoLocal()");
    const posUsuarioNulo = corpoLogout.indexOf("setCurrentUser(null)");
    expect(posLimpeza).toBeGreaterThan(-1);
    expect(posUsuarioNulo).toBeGreaterThan(posLimpeza);
  });

  it("deep-link da cozinha usa a empresa já hidratada, não o estado ainda nulo", () => {
    exigirTrechos("login", ["montarContextoPlanoCozinha(credOk, { lojaContexto: lojaContextoSessao"]);
  });
});
