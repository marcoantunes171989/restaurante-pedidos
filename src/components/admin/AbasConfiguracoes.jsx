import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

/*
 * Barra de abas da Central de Configurações: aparece no topo de cada tela de parâmetro.
 *
 * Com muitas abas (o fiscal tem 9) a barra rola de lado em telas estreitas (celular/tablet). Ao centralizar
 * a aba ativa, a vizinha ficava com o rótulo cortado bem na borda ("Geral" virava só "al") e parecia quebrado.
 * Por isso a borda tem um degradê que disfarça o corte (o texto some no branco, como num carrossel) e, quando
 * há para onde rolar, uma seta para navegar. A rolagem nativa (arrastar/deslizar) continua funcionando.
 * Acima de `md` as abas quebram linha e nada disso aparece (sem rolagem, sem seta nem degradê).
 */

const FOLGA_DAS_BORDAS_PX = 4; // tolerância para considerar que a trilha chegou ao começo/fim
const PASSO_DA_SETA_PX = 160;
const ESPERA_DA_ROLAGEM_SUAVE_MS = 260;

const CLASSE_DEGRADE = "pointer-events-none absolute inset-y-0 z-10 w-8";
const CLASSE_NAVEGACAO = "mb-4 rounded-xl border border-[var(--pp-border)] bg-white p-2";
const CLASSE_SETA = "absolute top-1/2 z-20 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--pp-border)] bg-white text-[var(--pp-text)]";

/** Degradê de uma das bordas, avisando que há mais abas escondidas daquele lado. */
function DegradeDaBorda({ lado }) {
  const esquerda = lado === "esquerda";
  const posicao = esquerda ? "left-0 rounded-l-xl bg-gradient-to-r" : "right-0 rounded-r-xl bg-gradient-to-l";
  return <div className={`${CLASSE_DEGRADE} ${posicao} from-white via-white/90 to-transparent`} aria-hidden="true" />;
}

function SetaDeRolagem({ lado, onClick }) {
  const esquerda = lado === "esquerda";
  const Icone = esquerda ? ChevronLeft : ChevronRight;
  return (
    <button type="button" onClick={onClick} aria-label={esquerda ? "Ver abas anteriores" : "Ver mais abas"} data-testid={`abas-config-seta-${lado}`}
      className={`${CLASSE_SETA} ${esquerda ? "left-0.5" : "right-0.5"}`}>
      <Icone size={15} />
    </button>
  );
}

export default function AbasConfiguracoes({ abas = [], ativa, onAbrir, bloqueada = () => false }) {
  const abaAtivaRef = useRef(null);
  const trilhaDeAbasRef = useRef(null);
  const [podeRolarParaEsquerda, setPodeRolarParaEsquerda] = useState(false);
  const [podeRolarParaDireita, setPodeRolarParaDireita] = useState(false);

  const medirTrilha = useCallback(() => {
    const trilha = trilhaDeAbasRef.current;
    if (!trilha) return;
    setPodeRolarParaEsquerda(trilha.scrollLeft > FOLGA_DAS_BORDAS_PX);
    const limiteDoFim = trilha.scrollWidth - FOLGA_DAS_BORDAS_PX;
    setPodeRolarParaDireita(trilha.scrollLeft + trilha.clientWidth < limiteDoFim);
  }, []);

  // Em telas estreitas a barra rola na horizontal; a aba aberta precisa continuar à vista.
  useEffect(() => {
    abaAtivaRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
    const temporizador = setTimeout(medirTrilha, ESPERA_DA_ROLAGEM_SUAVE_MS); // espera o scrollIntoView suave terminar
    return () => clearTimeout(temporizador);
  }, [ativa, medirTrilha]);

  // As setas são medidas de novo se a trilha rolar, a janela mudar de tamanho ou a quantidade de abas variar.
  useEffect(() => {
    medirTrilha();
    const trilha = trilhaDeAbasRef.current;
    if (!trilha) return undefined;
    trilha.addEventListener("scroll", medirTrilha, { passive: true });
    window.addEventListener("resize", medirTrilha);
    return () => {
      trilha.removeEventListener("scroll", medirTrilha);
      window.removeEventListener("resize", medirTrilha);
    };
  }, [medirTrilha, abas.length]);

  const rolar = (direcao) => trilhaDeAbasRef.current?.scrollBy({ left: direcao * PASSO_DA_SETA_PX, behavior: "smooth" });

  const abaAtual = abas.find((aba) => aba.id === ativa);
  if (abas.length < 2 || !abaAtual) return null;

  return (
    <nav aria-label="Parâmetros" className={CLASSE_NAVEGACAO} data-testid="abas-configuracoes">
      <div className="relative">
        {podeRolarParaEsquerda && <DegradeDaBorda lado="esquerda" />}
        {podeRolarParaDireita && <DegradeDaBorda lado="direita" />}
        <div ref={trilhaDeAbasRef} className="scrollbar-none flex gap-1 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0">
          {abas.map((aba) => {
            const selecionada = aba.id === ativa;
            const travada = bloqueada(aba.id);
            return (
              <button key={aba.id} ref={selecionada ? abaAtivaRef : undefined} type="button" aria-current={selecionada ? "page" : undefined} onClick={() => onAbrir(aba.id)}
                title={travada ? "Disponível em outro plano" : aba.ajuda} data-testid={`aba-config-${aba.id}`}
                className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-3.5 text-[13px] font-semibold transition ${selecionada ? "bg-[#012E46] text-white" : "text-[var(--pp-text-body)] hover:bg-[var(--pp-bg)]"}`}>
                {aba.rotulo}{travada && <Lock className="ml-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        {podeRolarParaEsquerda && <SetaDeRolagem lado="esquerda" onClick={() => rolar(-1)} />}
        {podeRolarParaDireita && <SetaDeRolagem lado="direita" onClick={() => rolar(1)} />}
      </div>
      <p className="px-1.5 pt-1 text-xs text-[var(--pp-text-muted)]" data-testid="ajuda-aba-config">{abaAtual.ajuda}</p>
    </nav>
  );
}
