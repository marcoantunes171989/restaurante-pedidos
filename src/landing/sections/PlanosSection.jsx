import { Check } from "lucide-react";
import { useState } from "react";
import { planosPedidoPrime } from "../../config/pricing.js";
import { linkWhatsappConsultor } from "../../config/contato.js";
import { IcoPhone, IcoBars, IcoHandshake } from "../../components/upgrade/UpgradeModais.jsx";
import { Botao, Reveal, SectionHeading } from "../ui";

const ICONES = { phone: IcoPhone, bars: IcoBars, handshake: IcoHandshake };
const MAXIMO_DE_RECURSOS = 5;
const CHAMADA_DO_CARTAO = "Solução personalizada para sua operação";
const ROTULO_DO_BOTAO = "Agendar apresentação";
const BOTAO_DO_CARTAO = "mt-6 w-full !whitespace-normal !px-3 text-center !text-xs !leading-tight sm:!text-sm";
const CABECALHO_DA_SECAO = {
  badge: "Soluções",
  titulo: "Uma solução para cada",
  tituloAccent: "tipo de operação.",
  desc: "Cada restaurante tem uma rotina, estrutura e necessidade diferente. Conheça a plataforma em uma apresentação personalizada e descubra a configuração mais adequada para o seu negócio.",
};

// Começa na solução marcada como destaque; sem nenhuma, na primeira.
function idInicial(planos) {
  const destaque = planos.find((plano) => plano.destaque);
  return destaque?.id || planos[0]?.id;
}

function Marca() {
  const traco = { fill: "none", stroke: "#012E46", strokeWidth: "2.6", strokeLinecap: "round", strokeLinejoin: "round" };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 h-4 w-4 shrink-0" {...traco}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function BotaoDeEscolha({ nome, selecionado, onSelecionar }) {
  const cores = selecionado
    ? "border-[#012E46] bg-[#012E46] text-white"
    : "border-[#012E46]/20 bg-white text-[#012E46] hover:border-[#F38525] hover:text-[#F38525]";
  const rotulo = selecionado ? "Solução selecionada" : "Selecionar solução";
  return (
    <button
      type="button"
      aria-pressed={selecionado}
      aria-label={`${rotulo} ${nome}`}
      onClick={onSelecionar}
      className={`absolute -right-1 -top-1 flex h-11 w-11 items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38525] focus-visible:ring-offset-2 ${cores}`}
    >
      {selecionado
        ? <Check className="h-4 w-4" aria-hidden="true" />
        : <span className="h-2.5 w-2.5 rounded-full border border-current" aria-hidden="true" />}
    </button>
  );
}

function ListaDeRecursos({ recursos }) {
  const restantes = recursos.length - MAXIMO_DE_RECURSOS;
  return (
    <ul className="mt-5 flex-1 space-y-2">
      {recursos.slice(0, MAXIMO_DE_RECURSOS).map((recurso) => (
        <li key={recurso} className="flex items-start gap-2 text-sm text-[#012E46]/85">
          <Marca /> {recurso}
        </li>
      ))}
      {restantes > 0 && <li className="pl-6 text-xs font-semibold text-[#012E46]/65">+ {restantes} recurso(s)</li>}
    </ul>
  );
}

function CartaoDaSolucao({ plano, selecionado, onSelecionar }) {
  const Icone = ICONES[plano.ico] || ICONES.phone;
  const corDoIcone = selecionado ? "border-[#012E46]/30 text-[#012E46]" : "border-[#F38525]/30 text-[#F38525]";
  const apresentacao = linkWhatsappConsultor(`Olá! Gostaria de agendar uma apresentação da solução ${plano.nome} do Pedido Prime.`);
  return (
    <article
      data-selected={selecionado}
      className="pp-plan-card relative flex w-[85%] shrink-0 snap-center flex-col rounded-2xl border-2 p-5 transition sm:w-auto sm:p-6"
    >
      {/* O cartão inteiro seleciona; o botão redondo faz o mesmo pelo teclado. */}
      <div className="relative flex flex-1 cursor-pointer flex-col" onClick={onSelecionar}>
        {selecionado && (
          <span className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#012E46] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
            Selecionado
          </span>
        )}
        <BotaoDeEscolha nome={plano.nome} selecionado={selecionado} onSelecionar={onSelecionar} />
        <span className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${corDoIcone}`}>
          <Icone className="h-5 w-5" />
        </span>
        <h3 className="mt-4 pr-12 text-xl font-bold text-[#012E46]">{plano.nome}</h3>
        <p className="mt-1 min-h-[3.25rem] text-sm leading-6 text-[#012E46]/70">{plano.desc}</p>
        <p className="mt-4 min-h-[3.5rem] text-base font-bold leading-6 text-[#012E46]">{CHAMADA_DO_CARTAO}</p>
        <ListaDeRecursos recursos={plano.recursos} />
        <Botao variant={selecionado ? "primary" : "outlineDark"} href={apresentacao} onClick={onSelecionar} className={BOTAO_DO_CARTAO}>
          {ROTULO_DO_BOTAO}
        </Botao>
      </div>
    </article>
  );
}

const TRILHA_DE_CARTOES =
  "-mx-5 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-3 pt-6 [scrollbar-width:none] sm:mx-0 sm:mt-12 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 sm:pt-0 xl:grid-cols-4 [&::-webkit-scrollbar]:hidden";

// Celular: trilha deslizante; a partir de sm: grade.
function TrilhaDeSolucoes({ escolhido, onEscolher }) {
  return (
    <div className={TRILHA_DE_CARTOES}>
      {planosPedidoPrime.map((plano) => (
        <CartaoDaSolucao
          key={plano.id}
          plano={plano}
          selecionado={escolhido === plano.id}
          onSelecionar={() => onEscolher(plano.id)}
        />
      ))}
    </div>
  );
}

export default function PlanosSection() {
  const [escolhido, setEscolhido] = useState(() => idInicial(planosPedidoPrime));

  return (
    <section id="planos" className="section scroll-mt-24 bg-[#EEEEEE]">
      <div className="mx-auto max-w-7xl px-5 lg:px-8">
        <SectionHeading {...CABECALHO_DA_SECAO} />

        <TrilhaDeSolucoes escolhido={escolhido} onEscolher={setEscolhido} />
        <p aria-hidden="true" className="mt-2 text-center text-xs font-semibold text-[#F38525] sm:hidden">Deslize para ver as soluções →</p>
        <Reveal className="mt-8 text-center text-sm text-[#012E46]/65">
          Fale com um consultor para entender a configuração mais adequada para o seu negócio.
        </Reveal>
      </div>
    </section>
  );
}
