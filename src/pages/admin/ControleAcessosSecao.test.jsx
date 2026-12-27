// @vitest-environment jsdom
// Compara a seção Controle de Acessos nova com o bloco antigo que ficava dentro do AdminView do App.jsx.
import { Suspense } from "react";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { limpar, montarPar, telaParaAPessoa } from "../../lib/testing/compararAntigoNovo.jsx";
import ControleAcessosSecao from "./ControleAcessosSecao.jsx";

vi.mock("./ControleAcessosAdmin", () => ({
  default: (props) => <div data-teste="controle">{JSON.stringify(props)}</div>,
}));

afterEach(limpar);

// Cópia textual (do HEAD) do bloco antigo de src/App.jsx, linhas ~9588–9607: só muda a origem das variáveis.
import { lazy } from "react";
const ControleAcessosAdminAntigo = lazy(() => import("./ControleAcessosAdmin"));
function BlocoAntigo({ isSuperAdmin, lojaInfo, lojas, lojaContexto, setLojaContexto }) {
  return (
    isSuperAdmin
      ? (
        <ControleAcessosAdminAntigo
          lojaInfo={lojaInfo}
          lojas={lojas}
          isSuperAdmin={isSuperAdmin}
          lojaContexto={lojaContexto}
          onLojaContextoChange={setLojaContexto}
        />
      )
      : (
        <main className="mx-auto max-w-lg rounded-2xl border border-[#D1D5DB] bg-white p-6 text-center">
          <h3 className="text-lg font-semibold text-[#012E46]">Acesso negado</h3>
          <p className="mt-2 text-sm text-[#6B7280]">
            O Controle de Acessos é exclusivo do administrador geral do projeto.
          </p>
        </main>
      )
  );
}
const Antigo = (p) => <Suspense fallback={null}><BlocoAntigo {...p} setLojaContexto={p.onLojaContextoChange} /></Suspense>;
const Novo = (p) => <Suspense fallback={null}><ControleAcessosSecao {...p} /></Suspense>;

describe("ControleAcessosSecao: novo × antigo", () => {
  for (const isSuperAdmin of [true, false, undefined]) {
    it(`renderiza igual (isSuperAdmin=${isSuperAdmin})`, async () => {
      const par = await montarPar(Antigo, Novo, () => ({
        props: { isSuperAdmin, lojaInfo: { id: 1 }, lojas: [{ id: 1 }, { id: 2 }], lojaContexto: 2, onLojaContextoChange: () => {} },
      }), telaParaAPessoa);
      await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
      par.iguais("depois do carregamento");
      expect(par.b.el.textContent).toContain(isSuperAdmin ? "lojaContexto" : "Acesso negado");
    });
  }
});
