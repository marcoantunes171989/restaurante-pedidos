import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { Botao, Wordmark } from "../ui.jsx";
import { goTo } from "../utils.js";
import { NAV, NOME_SISTEMA } from "../content.js";
import { linkWhatsappConsultor } from "../../config/contato.js";

const MENSAGEM_ESPECIALISTA = `Olá! Gostaria de falar com um especialista sobre o ${NOME_SISTEMA}.`;

// A rolagem pode ser do #root (contêiner da SPA) ou da própria janela.
function posicaoDaRolagem() {
  const raiz = document.getElementById("root");
  const rolaNaRaiz = raiz && raiz.scrollHeight > raiz.clientHeight + 1;
  return rolaNaRaiz ? raiz.scrollTop : window.scrollY || document.documentElement.scrollTop || 0;
}

// Última seção do menu cujo início já passou da linha logo abaixo do cabeçalho.
function secaoNaTela(ids) {
  const raiz = document.getElementById("root");
  const linha = posicaoDaRolagem() + 120;
  return ids.reduce((atual, id) => {
    const secao = document.getElementById(id);
    if (!secao) return atual;
    const inicio = secao.getBoundingClientRect().top + (raiz ? raiz.scrollTop : window.scrollY);
    return inicio <= linha ? id : atual;
  }, ids[0]);
}

// Chama `aoRolar` uma vez ao montar e a cada rolagem do #root ou da janela.
function useEscutaDeRolagem(aoRolar) {
  useEffect(() => {
    const alvos = [document.getElementById("root"), window].filter(Boolean);
    aoRolar();
    for (const alvo of alvos) alvo.addEventListener("scroll", aoRolar, { passive: true });
    return () => {
      for (const alvo of alvos) alvo.removeEventListener("scroll", aoRolar);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a leitura da rolagem não depende de props
  }, []);
}

const IDS_DO_MENU = NAV.map((item) => item.id);

function useRolagemDoCabecalho() {
  const [rolado, setRolado] = useState(false);
  const [ativo, setAtivo] = useState("topo");

  useEscutaDeRolagem(() => {
    setRolado(posicaoDaRolagem() > 16);
    setAtivo(secaoNaTela(IDS_DO_MENU));
  });

  return { rolado, ativo };
}

function MenuDeTelaLarga({ ativo, onIr }) {
  return (
    <div className="hidden items-center gap-1 xl:flex">
      {NAV.map(({ id, label }) => {
        const marcado = ativo === id;
        const cor = marcado ? "text-[#F38525]" : "text-white/90 hover:bg-white/10 hover:text-white";
        const traco = marcado ? "opacity-100" : "opacity-0";
        return (
          <button
            key={id}
            type="button"
            onClick={() => onIr(id)}
            className={`relative whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium uppercase tracking-[0.08em] transition 2xl:px-3 2xl:text-sm ${cor}`}
          >
            {label}
            <span aria-hidden="true" className={`absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-[#F38525] transition-opacity duration-300 ${traco}`} />
          </button>
        );
      })}
    </div>
  );
}

function BotaoEntrar({ onEntrar, className }) {
  if (!onEntrar) return null;
  return (
    <button type="button" onClick={onEntrar} className={className}>
      Entrar
    </button>
  );
}

function BotaoEspecialista({ className }) {
  return (
    <Botao variant="primary" href={linkWhatsappConsultor(MENSAGEM_ESPECIALISTA)} className={className}>
      Fale com especialista
    </Botao>
  );
}

function MenuDeCelular({ ativo, onIr, onEntrar }) {
  return (
    <div className="border-t border-white/10 bg-[#012E46] px-5 pb-5 pt-2 xl:hidden">
      <div className="grid gap-1">
        {NAV.map(({ id, label }) => {
          const cor = ativo === id ? "bg-white/10 text-[#F38525]" : "text-white hover:bg-white/10";
          return (
            <button
              key={id}
              type="button"
              onClick={() => onIr(id)}
              className={`min-h-[44px] rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${cor}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid gap-2">
        <BotaoEntrar onEntrar={onEntrar} className="min-h-[44px] w-full rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold text-white" />
        <BotaoEspecialista className="w-full !uppercase" />
      </div>
    </div>
  );
}

function MarcaDoCabecalho({ onClick }) {
  return (
    <button type="button" onClick={onClick} aria-label="Pedido Prime — voltar ao início" className="flex min-h-[44px] cursor-pointer items-center">
      <Wordmark escuro />
    </button>
  );
}

function AcoesDeTelaMedia({ onEntrar }) {
  return (
    <div className="hidden items-center gap-2 md:flex">
      <BotaoEntrar onEntrar={onEntrar} className="rounded-xl px-3.5 py-2.5 text-sm font-bold text-white/90 transition hover:bg-white/10" />
      <BotaoEspecialista className="!min-h-[44px] !whitespace-nowrap !rounded-lg !px-5 !py-2.5 !text-xs !uppercase !tracking-[0.08em]" />
    </div>
  );
}

function BotaoDoMenu({ aberto, onAlternar }) {
  const Icone = aberto ? X : Menu;
  return (
    <button
      type="button"
      onClick={onAlternar}
      aria-label={aberto ? "Fechar menu" : "Abrir menu"}
      aria-expanded={aberto}
      className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/30 text-white xl:hidden"
    >
      <Icone className="h-5 w-5" />
    </button>
  );
}

const APARENCIA_SEM_FUNDO = "border-transparent bg-transparent text-white shadow-none";
const APARENCIA_COM_FUNDO =
  "border-white/10 bg-[#012E46]/95 text-white shadow-[0_12px_40px_rgba(1,46,70,0.35)] backdrop-blur-xl";

export default function LandingHeader({ onEntrar, transparente = false }) {
  const [menuAberto, setMenuAberto] = useState(false);
  const { rolado, ativo } = useRolagemDoCabecalho();

  const irPara = (id) => {
    setMenuAberto(false);
    goTo(id);
  };

  // Só fica sem fundo enquanto está por cima da foto do topo.
  const semFundo = transparente && !rolado && !menuAberto;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 w-full border-b transition-[background-color,box-shadow,border-color,backdrop-filter] duration-500 ease-out ${semFundo ? APARENCIA_SEM_FUNDO : APARENCIA_COM_FUNDO}`}
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <nav className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-3.5 lg:px-8">
        <MarcaDoCabecalho onClick={() => irPara("topo")} />
        <MenuDeTelaLarga ativo={ativo} onIr={irPara} />
        <AcoesDeTelaMedia onEntrar={onEntrar} />
        <BotaoDoMenu aberto={menuAberto} onAlternar={() => setMenuAberto((aberto) => !aberto)} />
      </nav>

      {menuAberto && <MenuDeCelular ativo={ativo} onIr={irPara} onEntrar={onEntrar} />}
    </header>
  );
}
