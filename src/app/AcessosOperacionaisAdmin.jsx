import { ChefHat, ClipboardList, CreditCard, Lightbulb, RotateCcw, Star, Wine } from "lucide-react";
import { useState } from "react";
import { IconBusca, IconPermissoes } from "../components/PrimeIcons";
import { FilterChip, PageHeader } from "../components/Prime";
import { OP_MODULOS } from "../lib/modulosOperacionais.js";
import { acessosOperacionais } from "../lib/appSessaoLogin";
import { rotuloAcesso, textoBuscaUsuario } from "../lib/usuarioForm";
import {
  AVATAR_USUARIO,
  BOTAO_PADRAO_LEGADO,
  CAMPO_BUSCA_ARREDONDADO_XL,
  CARTAO_ADMIN,
  CARTAO_USUARIO,
  NOME_USUARIO,
  SELO_ACESSO_TOTAL,
  SELO_INATIVO,
} from "../lib/estilosAdmin.js";

// Acessos operacionais (Pedidos, Cozinha, Bar e Caixa) liberados por usuário.

const ICONE_DO_MODULO = { pedidos: ClipboardList, cozinha: ChefHat, bar: Wine, caixa: CreditCard };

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
    <div className={CARTAO_USUARIO}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className={AVATAR_USUARIO}>{(usuario.name || "?").charAt(0)}</span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className={NOME_USUARIO}>{usuario.name}</p>
              {!usuario.active && <span className={SELO_INATIVO}>Inativo</span>}
            </div>
            <p className="pp-cabe text-xs text-[var(--pp-text-muted)]">{usuario.role || "Operador"}{acesso ? ` · ${acesso}` : ""}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {ehAdmin ? (
            <span className={SELO_ACESSO_TOTAL}><Star className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Acesso total (admin)</span>
          ) : (
            <>
              <FilterChip size="sm" selected={efetivo.total} label="Acesso total" onClick={() => aoMarcarTotal(!efetivo.total)} />
              {OP_MODULOS.map((modulo) => {
                const Icone = ICONE_DO_MODULO[modulo.id] || ClipboardList;
                return <FilterChip key={modulo.id} size="sm" selected={efetivo[modulo.id]} icon={<Icone className="h-3.5 w-3.5" aria-hidden="true" />} label={modulo.label} onClick={() => aoMarcarModulo(modulo.id, !efetivo[modulo.id])} />;
              })}
              <button onClick={aoRestaurar} title="Restaurar acesso padrão (legado)" className={BOTAO_PADRAO_LEGADO}><RotateCcw className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Padrão</button>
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
    <main className="space-y-5">
      <PageHeader
        icone={<IconPermissoes />}
        titulo="Acessos Operacionais"
        descricao="Libere Pedidos, Cozinha, Bar e Caixa para cada usuário. Acesso total libera todos os módulos. Use individual para operadores de um único setor."
        indicadores={[{ valor: elegiveis.length, rotulo: elegiveis.length === 1 ? "usuário" : "usuários" }]}
      />
      <div className={CARTAO_ADMIN}>
        <div className="relative mb-4">
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--pp-text-muted)]"><IconBusca /></span>
          <input aria-label="Buscar usuário" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar usuário..." className={CAMPO_BUSCA_ARREDONDADO_XL} />
        </div>
        {visiveis.length === 0 && <p className="py-8 text-center text-sm text-[var(--pp-text-muted)]">Nenhum usuário encontrado.</p>}
        <div className="space-y-2">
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
        <p className="mt-3 text-xs text-[var(--pp-text-muted)]"><Lightbulb className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />Operadores com <b className="font-semibold text-[var(--pp-text-body)]">apenas 1 módulo</b> entram direto nele ao abrir a Operação Mobile; com mais de um, veem a <b className="font-semibold text-[var(--pp-text-body)]">Central Operacional</b>. Usuários nunca configurados aqui seguem os acessos atuais (Cozinha = quem tem "Cozinha"; Caixa = quem tem "Pagamento").</p>
      </div>
    </main>
  );
}
