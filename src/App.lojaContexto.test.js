import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const app = readFileSync(new URL("./App.jsx", import.meta.url), "utf8");
// Efeitos de rota/histórico moram no hook extraído do App.
const hookRotas = readFileSync(new URL("./hooks/useRotasDoApp.js", import.meta.url), "utf8");
// Login/logout e as marcas da sessão moram nos módulos extraídos do App.
const login = readFileSync(new URL("./lib/appLogin.js", import.meta.url), "utf8");
const sessao = readFileSync(new URL("./lib/appSessaoLogin.js", import.meta.url), "utf8");

describe("empresa em foco — wiring estrutural do App (não prova isolamento runtime)", () => {
  it("App inicia lojaContexto neutro e hidrata só em aplicarLogin", () => {
    expect(app).toContain("const [lojaContexto, setLojaContexto] = useState(null)");
    expect(app).toContain("const [lojaContextoHydrated, setLojaContextoHydrated] = useState(false)");
    expect(login).toContain("hidratarLojaContextoPersistido(credOk, lojas, { lojaPrincipalId: LOJA_PRINCIPAL_SUPER_ADMIN_ID })");
    expect(app).not.toContain("useState(() => lerLojaContextoPersistido()?.lojaId ?? null)");
  });

  it("efeito de gravação só age depois da hidratação", () => {
    expect(app).toContain("persistirLojaContextoSePronto({");
    expect(app).toContain("hydrated: lojaContextoHydrated");
    expect(hookRotas).toContain("if (!currentUser || !lojaContextoHydrated || rotaInicialRef.current) return");
  });

  it("KitchenView exige contexto validado; logout limpa hidratação e storage", () => {
    expect(app).toContain("podeMontarPainelCozinha({");
    expect(app).toContain("Cozinha{lojaInfo && <span");
    expect(app).toContain("· {lojaInfo.nome}");
    expect(sessao).toContain("limparLojaContextoPersistido();");
    expect(login).toContain("setLojaContextoHydrated(false)");
    const logout = login.slice(login.indexOf("async function logout() {"));
    const idxLimpar = logout.indexOf("limparMarcadoresSessaoLocal()");
    const idxUser = logout.indexOf("setCurrentUser(null)");
    expect(idxLimpar).toBeGreaterThan(-1);
    expect(idxUser).toBeGreaterThan(idxLimpar);
  });

  it("deep-link da Cozinha usa o lojaId já hidratado, não o estado ainda nulo", () => {
    expect(login).toContain("montarContextoPlanoCozinha(credOk, { lojaContexto: lojaContextoSessao");
  });
});
