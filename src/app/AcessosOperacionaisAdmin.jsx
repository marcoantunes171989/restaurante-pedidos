import { AcaoDaLinha, CampoBusca, CLASSE_LISTA, SemResultado, Situacao } from "../components/Lista.jsx";
import { useState } from "react";
import { IconPermissoes } from "../components/PrimeIcons";
import { FilterChip, PageHeader } from "../components/Prime";
import { OP_MODULOS } from "../lib/modulosOperacionais.js";
import { acessosOperacionais } from "../lib/appSessaoLogin";
import { rotuloAcesso, textoBuscaUsuario } from "../lib/usuarioForm";
import {
  AVATAR_USUARIO,
  NOME_USUARIO,
  } from "../lib/estilosAdmin.js";

// Acessos operacionais (Pedidos, Cozinha, Bar e Caixa) liberados por usuário.

const MODULOS_TOTAIS = ["pedidos", "cozinha", "bar", "caixa"];

// Ids de acesso que NÃO pertencem à configuração operacional (op_*), mantendo
// só o "op_entregas", que é gerenciado em outra tela.
function acessosForaDaOperacao(usuario) {
  return (usuario.accessIds || []).filter((id) => id !== "op_managed" && (id === "op_entregas" || !id.startsWith("op_")));
}

function LinhaUsuario({ usuario, aoMarcarTotal, aoMarcarModulo, aoRestaurar }) {
  const efetivo = acessosOperacionais(usuario);
  const ehAdmin = !!usuario.superAdmin || (usuario.accessIds || []).includes("admin");
  const acesso = rotuloAcesso(usuario);

  return (
    <div className="px-4 py-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className={AVATAR_USUARIO}>{(usuario.name || "?").charAt(0)}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className={NOME_USUARIO}>{usuario.name}</p>
              {!usuario.active && <Situacao>Inativo</Situacao>}
            </div>
            <p className="pp-cabe text-[13px] text-[var(--pp-text-muted)]">{usuario.role || "Operador"}{acesso ? ` · ${acesso}` : ""}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {ehAdmin ? (
            <Situacao tom="acao">Acesso total (administrador)</Situacao>
          ) : (
            <>
              <FilterChip size="sm" selected={efetivo.total} label="Acesso total" onClick={() => aoMarcarTotal(!efetivo.total)} />
              {OP_MODULOS.map((modulo) => (
                <FilterChip key={modulo.id} size="sm" selected={efetivo[modulo.id]} label={modulo.label} onClick={() => aoMarcarModulo(modulo.id, !efetivo[modulo.id])} />
              ))}
              <AcaoDaLinha onClick={aoRestaurar} title="Volta ao acesso definido pelo cargo e pelas telas liberadas">Voltar ao padrão</AcaoDaLinha>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function AcessosOperacionaisAdmin({ users = [], definirAcessos = async () => {} }) {
  const [busca, setBusca] = useState("");

  const elegiveis = users.filter((u) => !u.superAdmin);
  const termo = busca.trim().toLowerCase();
  const visiveis = (termo
    ? elegiveis.filter((u) => `${textoBuscaUsuario(u)} ${u.role}`.toLowerCase().includes(termo))
    : elegiveis
  ).sort((a, b) => String(a.name).localeCompare(String(b.name), "pt-BR"));

  // Grava um novo conjunto de permissões efetivas, materializando os op_*.
  function gravar(usuario, permissoes) {
    const idsDosModulos = OP_MODULOS.filter((m) => permissoes[m.id]).map((m) => m.acesso);
    definirAcessos(usuario.id, [...acessosForaDaOperacao(usuario), "op_managed", ...idsDosModulos]);
  }
  const marcarModulo = (usuario, moduloId, valor) => gravar(usuario, { ...acessosOperacionais(usuario), [moduloId]: valor });
  const marcarTotal = (usuario, valor) => gravar(usuario, Object.fromEntries(MODULOS_TOTAIS.map((id) => [id, valor])));
  // Sem a configuração operacional o usuário volta ao comportamento legado.
  const restaurar = (usuario) => definirAcessos(usuario.id, acessosForaDaOperacao(usuario));

  return (
    <main className="space-y-3">
      <PageHeader
        icone={<IconPermissoes />}
        titulo="Acessos Operacionais"
        descricao="Libere Pedidos, Cozinha, Bar e Caixa para cada usuário. Acesso total libera todos os módulos. Use individual para operadores de um único setor."
      />
      <CampoBusca rotulo="Buscar usuário" placeholder="Nome, usuário ou cargo" valor={busca} onMudar={setBusca} />
      {visiveis.length === 0
        ? <SemResultado>Nenhum usuário encontrado.</SemResultado>
        : (
        <div className={CLASSE_LISTA}>
          {visiveis.map((usuario) => (
            <LinhaUsuario
              key={usuario.id}
              usuario={usuario}
              aoMarcarTotal={(valor) => marcarTotal(usuario, valor)}
              aoMarcarModulo={(moduloId, valor) => marcarModulo(usuario, moduloId, valor)}
              aoRestaurar={() => restaurar(usuario)}
            />
          ))}
        </div>
        )}
      <details className="text-[13px] leading-5 text-[var(--pp-text-muted)]">
        <summary className="flex min-h-11 w-fit cursor-pointer items-center font-semibold text-[#012E46]">Saiba mais</summary>
        <p>Quem tem só um módulo entra direto nele ao abrir a Operação Mobile; quem tem mais de um vê a Central Operacional. Usuários nunca configurados aqui seguem os acessos atuais: Cozinha para quem tem "Cozinha" e Caixa para quem tem "Pagamento".</p>
      </details>
    </main>
  );
}
