import { Menu as IconeMenu, X as IconeFechar } from "lucide-react";
import { useState, useEffect } from "react";
import { Botao, Wordmark } from "../ui.jsx";
import { goTo as rolarParaSecao } from "../utils.js";
import { NAV, NOME_SISTEMA } from "../content.js";
import { linkWhatsappConsultor } from "../../config/contato.js";

const TEXTO_PARA_O_ESPECIALISTA = `Olá! Gostaria de falar com um especialista sobre o ${NOME_SISTEMA}.`;
const ROTULO_DE_ENTRADA = "Entrar";
const ROTULO_DO_ESPECIALISTA = "Fale com especialista";
const CLASSES_DA_LISTA_LARGA = "hidden items-center gap-1 xl:flex";
const CLASSES_DAS_ACOES_MEDIAS = "hidden items-center gap-2 md:flex";
const CLASSES_DO_RODAPE_DO_MENU = "mt-3 grid gap-2";
const CLASSES_DA_BARRA = "mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-3.5 lg:px-8";
const ESTILO_DO_CABECALHO = { paddingTop: "env(safe-area-inset-top)" };

// A rolagem acontece no #root (contêiner da SPA) ou na própria janela.
function posicaoDaRolagem() {
  const areaRolavel = document.getElementById("root");
  const rolaNoContainer = areaRolavel && areaRolavel.scrollHeight > areaRolavel.clientHeight + 1;
  return rolaNoContainer ? areaRolavel.scrollTop : window.scrollY || document.documentElement.scrollTop || 0;
}

// Devolve a última seção do menu cujo início já ultrapassou a linha logo abaixo do cabeçalho.
function secaoNaTela(ids) {
  const areaRolavel = document.getElementById("root");
  const linhaDeLeitura = posicaoDaRolagem() + 120;
  const deslocamento = () => (areaRolavel ? areaRolavel.scrollTop : window.scrollY);
  return ids.reduce((vencedora, id) => {
    const elemento = document.getElementById(id);
    if (!elemento) return vencedora;
    const topoDaSecao = elemento.getBoundingClientRect().top + deslocamento();
    return topoDaSecao <= linhaDeLeitura ? id : vencedora;
  }, ids[0]);
}

// Executa `aoRolar` ao montar e a cada rolagem do #root ou da janela.
function useEscutaDeRolagem(aoRolar) {
  useEffect(() => {
    const origens = [document.getElementById("root"), window].filter(Boolean);
    aoRolar();
    origens.forEach((origem) => origem.addEventListener("scroll", aoRolar, { passive: true }));
    return () => {
      origens.forEach((origem) => origem.removeEventListener("scroll", aoRolar));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a leitura da rolagem não depende de props
  }, []);
}

const IDS_DO_MENU = NAV.map((item) => item.id);

function useRolagemDoCabecalho() {
  const [foiRolado, setFoiRolado] = useState(false);
  const [secaoAtiva, setSecaoAtiva] = useState("topo");

  const atualizarPelaRolagem = () => {
    setFoiRolado(posicaoDaRolagem() > 16);
    setSecaoAtiva(secaoNaTela(IDS_DO_MENU));
  };
  useEscutaDeRolagem(atualizarPelaRolagem);

  return { rolado: foiRolado, ativo: secaoAtiva };
}

const BotaoDeSecaoLarga = ({ id, label, estaAtivo, onIr }) => {
  const cor = estaAtivo ? "text-[#F38525]" : "text-white/90 hover:bg-white/10 hover:text-white";
  const sublinhado = estaAtivo ? "opacity-100" : "opacity-0";
  const classes = `relative whitespace-nowrap rounded-lg px-2 py-2 text-xs font-medium uppercase tracking-[0.08em] transition 2xl:px-3 2xl:text-sm ${cor}`;
  const botao = (
    <button type="button" onClick={() => onIr(id)} className={classes}>
      {label}
      <span
        aria-hidden="true"
        className={`absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-[#F38525] transition-opacity duration-300 ${sublinhado}`}
      />
    </button>
  );
  return botao;
};

function MenuDeTelaLarga({ ativo, onIr }) {
  const botoes = NAV.map(({ id, label }) => (
    <BotaoDeSecaoLarga key={id} id={id} label={label} estaAtivo={ativo === id} onIr={onIr} />
  ));
  return <div className={CLASSES_DA_LISTA_LARGA}>{botoes}</div>;
}

function BotaoEntrar({ onEntrar, className }) {
  if (!onEntrar) return null;
  return <button type="button" onClick={onEntrar} className={className}>{ROTULO_DE_ENTRADA}</button>;
}

function BotaoEspecialista({ className }) {
  const destino = linkWhatsappConsultor(TEXTO_PARA_O_ESPECIALISTA);
  return (
    <Botao variant="primary" href={destino} className={className}>
      {ROTULO_DO_ESPECIALISTA}
    </Botao>
  );
}

const BotaoDeSecaoCelular = ({ id, label, estaAtivo, onIr }) => {
  const cor = estaAtivo ? "bg-white/10 text-[#F38525]" : "text-white hover:bg-white/10";
  const classes = `min-h-[44px] rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${cor}`;
  return (
    <button type="button" onClick={() => onIr(id)} className={classes}>
      {label}
    </button>
  );
};

function MenuDeCelular({ ativo, onIr, onEntrar }) {
  const opcoes = NAV.map(({ id, label }) => (
    <BotaoDeSecaoCelular key={id} id={id} label={label} estaAtivo={ativo === id} onIr={onIr} />
  ));
  return (
    <div className="border-t border-white/10 bg-[#012E46] px-5 pb-5 pt-2 xl:hidden">
      <div className="grid gap-1">{opcoes}</div>
      <div className={CLASSES_DO_RODAPE_DO_MENU}>
        <BotaoEntrar
          onEntrar={onEntrar}
          className="min-h-[44px] w-full rounded-xl border border-white/20 px-4 py-2.5 text-sm font-bold text-white"
        />
        <BotaoEspecialista className="w-full !uppercase" />
      </div>
    </div>
  );
}

function MarcaDoCabecalho({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Pedido Prime — voltar ao início"
      className="flex min-h-[44px] cursor-pointer items-center"
    >
      <Wordmark escuro />
    </button>
  );
}

function AcoesDeTelaMedia({ onEntrar }) {
  return (
    <div className={CLASSES_DAS_ACOES_MEDIAS}>
      <BotaoEntrar
        onEntrar={onEntrar}
        className="rounded-xl px-3.5 py-2.5 text-sm font-bold text-white/90 transition hover:bg-white/10"
      />
      <BotaoEspecialista className="!min-h-[44px] !whitespace-nowrap !rounded-lg !px-5 !py-2.5 !text-xs !uppercase !tracking-[0.08em]" />
    </div>
  );
}

function BotaoDoMenu({ aberto, onAlternar }) {
  const IconeAtual = aberto ? IconeFechar : IconeMenu;
  return (
    <button
      type="button"
      onClick={onAlternar}
      aria-label={aberto ? "Fechar menu" : "Abrir menu"}
      aria-expanded={aberto}
      className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/30 text-white xl:hidden"
    >
      <IconeAtual className="h-5 w-5" />
    </button>
  );
}

const CLASSES_SEM_FUNDO = "border-transparent bg-transparent text-white shadow-none";
const CLASSES_COM_FUNDO =
  "border-white/10 bg-[#012E46]/95 text-white shadow-[0_12px_40px_rgba(1,46,70,0.35)] backdrop-blur-xl";

const LandingHeader = ({ transparente = false, onEntrar }) => {
  const [menuAberto, setMenuAberto] = useState(false);
  const { rolado, ativo } = useRolagemDoCabecalho();

  const fecharMenu = () => setMenuAberto(false);
  const alternarMenu = () => setMenuAberto((valor) => !valor);
  const irPara = (id) => {
    fecharMenu();
    rolarParaSecao(id);
  };

  // O cabeçalho fica sem fundo só enquanto está sobre a foto do topo.
  const semFundo = transparente && !rolado && !menuAberto;
  const aparencia = semFundo ? CLASSES_SEM_FUNDO : CLASSES_COM_FUNDO;

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 w-full border-b transition-[background-color,box-shadow,border-color,backdrop-filter] duration-500 ease-out ${aparencia}`}
      style={ESTILO_DO_CABECALHO}
    >
      <nav className={CLASSES_DA_BARRA}>
        <MarcaDoCabecalho onClick={() => irPara("topo")} />
        <MenuDeTelaLarga ativo={ativo} onIr={irPara} />
        <AcoesDeTelaMedia onEntrar={onEntrar} />
        <BotaoDoMenu aberto={menuAberto} onAlternar={alternarMenu} />
      </nav>

      {menuAberto && <MenuDeCelular ativo={ativo} onIr={irPara} onEntrar={onEntrar} />}
    </header>
  );
};

export default LandingHeader;
