import { useState as useEstado } from "react";
import { Check as Visto } from "lucide-react";
import { planosPedidoPrime } from "../../config/pricing.js";
import { linkWhatsappConsultor } from "../../config/contato.js";
import { IcoBars, IcoHandshake, IcoPhone } from "../../components/upgrade/UpgradeModais.jsx";
import { Botao, Reveal, SectionHeading } from "../ui";

const ICONE_POR_CHAVE = { handshake: IcoHandshake, bars: IcoBars, phone: IcoPhone };
const LIMITE_DE_RECURSOS = 5;
const TEXTO_DE_CHAMADA = "Solução personalizada para sua operação";
const TEXTO_DO_BOTAO = "Agendar apresentação";
const CLASSES_DO_BOTAO = "mt-6 w-full !whitespace-normal !px-3 text-center !text-xs !leading-tight sm:!text-sm";
const TEXTOS_DO_CABECALHO = {
  badge: "Soluções",
  titulo: "Uma solução para cada",
  tituloAccent: "tipo de operação.",
  desc: "Cada restaurante tem uma rotina, estrutura e necessidade diferente. Conheça a plataforma em uma apresentação personalizada e descubra a configuração mais adequada para o seu negócio.",
};

const ROTULO_DO_SELO = "Selecionado";
const CAMINHO_DO_CHECK = "M20 6 9 17l-5-5";
const APARENCIA_SELECIONADA = "border-[#012E46] bg-[#012E46] text-white";

// Abre na solução marcada como destaque; se não houver, na primeira da lista.
function idDaSelecaoInicial(planos) {
  const emDestaque = planos.find((plano) => plano.destaque);
  return emDestaque?.id || planos[0]?.id;
}

function Marca() {
  const atributosDoTraco = {
    fill: "none",
    stroke: "#012E46",
    strokeWidth: "2.6",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };
  const desenho = (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" {...atributosDoTraco}>
      <path d={CAMINHO_DO_CHECK} />
    </svg>
  );
  return desenho;
}

function BotaoDeEscolha({ nome, selecionado, onSelecionar }) {
  const aparencia = selecionado
    ? APARENCIA_SELECIONADA
    : "border-[#012E46]/20 bg-white text-[#012E46] hover:border-[#F38525] hover:text-[#F38525]";
  const prefixoDoRotulo = selecionado ? "Solução selecionada" : "Selecionar solução";
  const marcador = selecionado ? (
    <Visto className="h-4 w-4" aria-hidden="true" />
  ) : (
    <span className="h-2.5 w-2.5 rounded-full border border-current" aria-hidden="true" />
  );
  const botao = (
    <button type="button" aria-pressed={selecionado} aria-label={`${prefixoDoRotulo} ${nome}`} onClick={onSelecionar}
      className={`absolute -right-1 -top-1 flex h-11 w-11 items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38525] focus-visible:ring-offset-2 ${aparencia}`}
    >
      {marcador}
    </button>
  );
  return botao;
}

function ListaDeRecursos({ recursos }) {
  const alemDoLimite = recursos.length - LIMITE_DE_RECURSOS;
  const itemDoRecurso = (recurso) => (
    <li key={recurso} className="flex items-start gap-2 text-sm text-[#012E46]/85">
      <Marca /> {recurso}
    </li>
  );
  const linhas = recursos.slice(0, LIMITE_DE_RECURSOS).map(itemDoRecurso);
  return (
    <ul className="mt-5 flex-1 space-y-2">
      {linhas}
      {alemDoLimite > 0 && (
        <li className="pl-6 text-xs font-semibold text-[#012E46]/65">+ {alemDoLimite} recurso(s)</li>
      )}
    </ul>
  );
}

function CartaoDaSolucao({ plano, selecionado, onSelecionar }) {
  const IconeDoPlano = ICONE_POR_CHAVE[plano.ico] || ICONE_POR_CHAVE.phone;
  const corDoIcone = selecionado ? "border-[#012E46]/30 text-[#012E46]" : "border-[#F38525]/30 text-[#F38525]";
  const linkDaApresentacao = linkWhatsappConsultor(
    `Olá! Gostaria de agendar uma apresentação da solução ${plano.nome} do Pedido Prime.`,
  );
  const selo = selecionado ? (
    <span className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#012E46] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
      {ROTULO_DO_SELO}
    </span>
  ) : (
    selecionado
  );
  const cartao = (
    <article data-selected={selecionado} className={CLASSES_DO_CARTAO}>
      {/* O cartão inteiro seleciona; o botão redondo faz o mesmo pelo teclado. */}
      <div className="relative flex flex-1 cursor-pointer flex-col" onClick={onSelecionar}>
        {selo}
        <BotaoDeEscolha nome={plano.nome} selecionado={selecionado} onSelecionar={onSelecionar} />
        <span className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${corDoIcone}`}>
          <IconeDoPlano className="h-5 w-5" />
        </span>
        <h3 className="mt-4 pr-12 text-xl font-bold text-[#012E46]">{plano.nome}</h3>
        <p className="mt-1 min-h-[3.25rem] text-sm leading-6 text-[#012E46]/70">{plano.desc}</p>
        <p className="mt-4 min-h-[3.5rem] text-base font-bold leading-6 text-[#012E46]">{TEXTO_DE_CHAMADA}</p>
        <ListaDeRecursos recursos={plano.recursos} />
        <Botao
          variant={selecionado ? "primary" : "outlineDark"}
          href={linkDaApresentacao}
          onClick={onSelecionar}
          className={CLASSES_DO_BOTAO}
        >
          {TEXTO_DO_BOTAO}
        </Botao>
      </div>
    </article>
  );
  return cartao;
}

const CLASSES_DO_CARTAO =
  "pp-plan-card relative flex w-[85%] shrink-0 snap-center flex-col rounded-2xl border-2 p-5 transition sm:w-auto sm:p-6";
const CLASSES_DO_MIOLO = "mx-auto max-w-7xl px-5 lg:px-8";
const TEXTO_DO_RODAPE = "Fale com um consultor para entender a configuração mais adequada para o seu negócio.";
const CLASSES_DA_TRILHA =
  "-mx-5 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-3 pt-6 [scrollbar-width:none] sm:mx-0 sm:mt-12 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 sm:pt-0 xl:grid-cols-4 [&::-webkit-scrollbar]:hidden";

// No celular os cartões deslizam em uma trilha; de sm em diante formam uma grade.
function TrilhaDeSolucoes({ escolhido, onEscolher }) {
  const cartoes = planosPedidoPrime.map((plano) => (
    <CartaoDaSolucao
      key={plano.id}
      plano={plano}
      selecionado={escolhido === plano.id}
      onSelecionar={() => onEscolher(plano.id)}
    />
  ));
  return <div className={CLASSES_DA_TRILHA}>{cartoes}</div>;
}

const PlanosSection = () => {
  const [escolhido, setEscolhido] = useEstado(() => idDaSelecaoInicial(planosPedidoPrime));

  const secao = (
    <section id="planos" className="section scroll-mt-24 bg-[#EEEEEE]">
      <div className={CLASSES_DO_MIOLO}>
        <SectionHeading {...TEXTOS_DO_CABECALHO} />

        <TrilhaDeSolucoes escolhido={escolhido} onEscolher={setEscolhido} />
        <p aria-hidden="true" className="mt-2 text-center text-xs font-semibold text-[#F38525] sm:hidden">
          Deslize para ver as soluções →
        </p>
        <Reveal className="mt-8 text-center text-sm text-[#012E46]/65">{TEXTO_DO_RODAPE}</Reveal>
      </div>
    </section>
  );
  return secao;
};

export default PlanosSection;
