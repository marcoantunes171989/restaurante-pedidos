import { lazy } from "react";

const ControleAcessosAdmin = lazy(() => import("./ControleAcessosAdmin"));

// Seção "Controle de Acessos" do admin: só o administrador geral do projeto entra; os demais veem o aviso.
export default function ControleAcessosSecao({ isSuperAdmin, lojaInfo, lojas, lojaContexto, onLojaContextoChange }) {
  if (!isSuperAdmin) {
    return (
      <main className="mx-auto max-w-lg rounded-xl border border-[var(--pp-border)] bg-white p-6 text-center">
        <h3 className="text-lg font-semibold text-[#012E46]">Acesso negado</h3>
        <p className="mt-2 text-sm text-[var(--pp-text-muted)]">
          O Controle de Acessos é exclusivo do administrador geral do projeto.
        </p>
      </main>
    );
  }
  return (
    <ControleAcessosAdmin
      lojaInfo={lojaInfo}
      lojas={lojas}
      isSuperAdmin={isSuperAdmin}
      lojaContexto={lojaContexto}
      onLojaContextoChange={onLojaContextoChange}
    />
  );
}
