import { Smartphone } from "lucide-react";
import { entrarTelaCheia, sairTelaCheia } from "./telaCheia";
import { acessosOperacionais } from "../lib/appSessaoLogin";
import { OPCAO_CATEGORIA_MARCADA, CARTAO_ABA_BASE, CARTAO_ABA_INATIVO, CARTAO_ABA_MOBILE_INATIVO } from "../lib/estilosAdmin.js";

const ABAS_COM_TELA_CHEIA = ["panel", "tablet"];
const ACESSOS_DA_OPERACAO_MOBILE = ["pedidos", "cozinha", "bar", "caixa", "entregas"];
const ESTILO_SAIR = { background: "#FFFFFF", borderColor: "#FCA5A5", color: "#B91C1C" };

const classeDoCartao = (selecionado, inativo) =>
  `${CARTAO_ABA_BASE} ${selecionado ? OPCAO_CATEGORIA_MARCADA : inativo}`;

// Linha de cartões do topo: uma aba por acesso do usuário, a Operação Mobile
// (quando há algum acesso operacional) e o botão de sair.
export function CartoesDeAbas({ abas, abaAtiva, aoAbrirAba, usuario, aoAbrirOperacaoMobile, aoSair }) {
  function abrir(aba) {
    // A tela cheia vem ANTES de qualquer setState: precisa ser gesto direto
    if (ABAS_COM_TELA_CHEIA.includes(aba.id)) entrarTelaCheia();
    else if (document.fullscreenElement) sairTelaCheia();
    aoAbrirAba(aba.id);
  }
  const permissoes = acessosOperacionais(usuario);
  const mostrarOperacaoMobile = ACESSOS_DA_OPERACAO_MOBILE.some((chave) => permissoes[chave]);

  const grade = (
    <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {abas.map((aba) => (
        <button key={aba.id} onClick={() => abrir(aba)} className={classeDoCartao(abaAtiva === aba.id, CARTAO_ABA_INATIVO)}>
          <p className="text-sm font-semibold">{aba.label}</p>
          <p className="mt-1 text-xs opacity-75">{aba.desc}</p>
        </button>
      ))}
      {mostrarOperacaoMobile && (
        <button onClick={aoAbrirOperacaoMobile} className={classeDoCartao(abaAtiva === "opmobile", CARTAO_ABA_MOBILE_INATIVO)}>
          <p className="text-sm font-semibold"><Smartphone className="mr-1 inline h-4 w-4 align-[-2px]" aria-hidden="true" />Operação Mobile</p>
          <p className="mt-1 text-xs opacity-75">Central de pedidos, cozinha, bar e caixa no celular</p>
        </button>
      )}
      <button onClick={aoSair} className="rounded-xl border p-4 text-left transition" style={ESTILO_SAIR}>
        <p className="text-sm font-semibold">Sair</p>
        <p className="mt-1 text-xs opacity-75">Encerrar sessão</p>
      </button>
    </section>
  );
  return grade;
}
