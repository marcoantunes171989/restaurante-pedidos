import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CATEGORIA_TODOS, escolherCategoriaAtiva, calcularDestinoScroll } from "../lib/cardapioCategorias";
import { motionOk } from "../lib/cardapioPublicoRegras";

// Sincroniza a barra de categorias do cardápio público com a rolagem da tela
// (categoria ativa, chip centralizado e clique que rola até a seção).

// Linha de referência assumida enquanto as alturas reais ainda não foram
// medidas (cabeçalho + barra de categorias, ~130px).
const LINHA_PROVISORIA_PX = 130;
// Distância do fim da rolagem em que a última categoria já vale como ativa.
const FOLGA_FIM_DA_ROLAGEM_PX = 120;
// Espaço extra entre a barra fixa e o título da seção alvo do clique.
const RESPIRO_APOS_BARRA_PX = 8;

// Esperas (ms) dos debounces e das redes de segurança.
const ESPERA_REMEDIR_FONTES_MS = 300;
const ESPERA_ESCOLHA_OBSERVER_MS = 80;
const ESPERA_ESCOLHA_SEM_OBSERVER_MS = 60;
const ESPERA_RECRIAR_OBSERVER_MS = 120;
const LIMITE_TRAVA_COM_SCROLLEND_MS = 1500;
const LIMITE_TRAVA_SEM_SCROLLEND_MS = 700;

// Categoria ativa pela geometria: a ÚLTIMA seção cujo topo já passou da linha
// de referência é a que está fixa sob a barra agora. Seções curtas empilhadas
// no fim do cardápio não "chegaram" na linha, então a ativa é sempre a
// primeira delas, nunca necessariamente a última categoria.
function categoriaPelaGeometria(grupos, secRefs, linha, primeira) {
  let atual = primeira;
  for (const grupo of grupos) {
    const secao = secRefs.current[grupo.id];
    if (secao && secao.getBoundingClientRect().top - linha <= 0) atual = grupo.id;
  }
  return atual;
}

function chegouAoFimDaRolagem(el) {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= FOLGA_FIM_DA_ROLAGEM_PX;
}

export function useCategoriaAtivaNoScroll({ gruposNav, loja, etapa, ehDesktop }) {
  // Uma ref por seção de categoria (alvo do clique e do IntersectionObserver).
  const secRefs = useRef({});
  const chipRefs = useRef({});
  // Sentinela no topo: "Todos" rola até ela.
  const topoRef = useRef(null);
  // Cabeçalho fixo: a altura REAL vira o offset "top" do carrossel.
  const headerRef = useRef(null);
  // Barra sticky de categorias (div externa), medida em altura.
  const catBarRef = useRef(null);
  // Div INTERNA que rola no eixo X (overflow-x-auto): alvo do auto-scroll do
  // chip ativo.
  const catScrollRef = useRef(null);
  // Raiz da tela. Quem rola de verdade NÃO é a window: html, body e #root têm
  // overflow-x hidden global (index.css), o que converte o eixo Y para "auto"
  // e faz de #root o contêiner de rolagem (altura travada em 100%/100dvh).
  // O pai da raiz resolve esse elemento em runtime, sem fixar o id.
  const raizRef = useRef(null); // raiz da tela, filha do contêiner que rola
  const scrollEl = () => raizRef.current?.parentElement ?? null;

  // Alturas medidas de verdade, não um px fixo: o cabeçalho varia por aparelho
  // (safe-area do notch/Dynamic Island) e por modo (a linha Garçom/Ajuda/
  // Limpeza só existe no QR de mesa). Com 64px fixos o cabeçalho real cobria o
  // carrossel em celulares com notch.
  const [headerH, setHeaderH] = useState(0);
  const [catBarH, setCatBarH] = useState(0);

  // As dependências são [loja, etapa, ehDesktop], e não []: a tela mostra
  // árvores JSX totalmente diferentes, sem headerRef/catBarRef, enquanto a loja
  // carrega (skeleton) e, no QR de mesa, na boas-vindas. Um efeito com [] roda
  // uma vez; se a primeira montagem cair numa árvore sem os refs, as duas
  // alturas ficam 0 para sempre e a barra gruda em top:0 por cima do cabeçalho
  // (invisível até rolar, depois some atrás dele). Refazer a medida quando a
  // loja resolve ou a etapa muda mede no instante em que a árvore real monta.
  useLayoutEffect(() => {
    const medir = () => {
      // No celular e no tablet o topo rola junto com a página (só a faixa de
      // categorias fica fixa); a altura do topo só entra na conta quando ele
      // está fixo (desktop).
      const topo = headerRef.current;
      const topoFixo = !!topo && getComputedStyle(topo).position === "sticky";
      setHeaderH(topoFixo ? Math.ceil(topo.getBoundingClientRect().height) : 0);
      setCatBarH(Math.ceil(catBarRef.current?.getBoundingClientRect().height || 0));
    };

    medir();
    // Reajusta depois que fontes e imagens do cabeçalho carregarem.
    const remedirDepois = setTimeout(medir, ESPERA_REMEDIR_FONTES_MS);
    const observadorTamanho = typeof ResizeObserver !== "undefined" ? new ResizeObserver(medir) : null;
    if (observadorTamanho) {
      if (headerRef.current) observadorTamanho.observe(headerRef.current);
      if (catBarRef.current) observadorTamanho.observe(catBarRef.current);
    }
    window.addEventListener("resize", medir);
    window.addEventListener("orientationchange", medir);
    return () => {
      clearTimeout(remedirDepois);
      observadorTamanho?.disconnect();
      window.removeEventListener("resize", medir);
      window.removeEventListener("orientationchange", medir);
    };
  }, [loja, etapa, ehDesktop]);

  const [catAtivaId, setCatAtivaId] = useState(CATEGORIA_TODOS); // começa em "Todos"

  // Trava ligada: um clique (categoria ou "Todos") iniciou uma rolagem suave
  // programática e a sincronização por rolagem deve ignorar as seções que
  // cruzam a linha até ela assentar. Sem a trava a categoria piscaria pelas
  // intermediárias do caminho (laço rolagem automática ⇄ clique ⇄ estado).
  // Solta sozinha após um prazo generoso; novo clique reinicia o timeout.
  const travaDeCliqueRef = useRef(false);
  const timeoutDaTravaRef = useRef(null);
  useEffect(function limparTimeoutDaTrava() {
    return () => clearTimeout(timeoutDaTravaRef.current);
  }, []);

  // Categoria ativa em função da rolagem. Um único IntersectionObserver olha
  // todas as seções contra uma FAIXA logo abaixo do cabeçalho e da barra fixos
  // (rootMargin negativo no topo reduz a área do root a essa faixa) e só
  // dispara quando uma seção entra ou sai dela, sem listener pesado de scroll.
  // A ativa é a primeira seção, na ordem do cardápio, ainda visível abaixo da
  // linha. O root é o elemento que REALMENTE rola (scrollEl); sem isso o
  // observer usaria a viewport, que aqui não é quem rola.
  useEffect(() => {
    if (!gruposNav.length) return;
    const el = scrollEl(); // contêiner que rola de verdade
    // Raiz ainda não montada: o efeito roda de novo quando gruposNav mudar.
    if (!el) return;

    const linha = headerH + catBarH || LINHA_PROVISORIA_PX;
    // Sem o chip "Todos", a 1ª categoria é a ativa no topo.
    const primeira = gruposNav[0]?.id ?? CATEGORIA_TODOS;
    const ativar = (id) => setCatAtivaId((atual) => (atual === id ? atual : id));

    // Plano B sem IntersectionObserver: geometria a cada rolagem, com throttle
    // por requestAnimationFrame e debounce curto (não troca de categoria a cada
    // pixel numa rolagem rápida entre seções curtas).
    if (typeof IntersectionObserver === "undefined") {
      let quadro = 0;
      let espera = 0;
      const calcular = () => {
        if (travaDeCliqueRef.current) return;
        if (el.scrollTop <= 0) {
          ativar(primeira);
          return;
        }
        ativar(categoriaPelaGeometria(gruposNav, secRefs, linha, primeira));
      };
      const aoRolar = () => {
        if (quadro) return;
        quadro = requestAnimationFrame(() => {
          quadro = 0;
          clearTimeout(espera);
          espera = setTimeout(calcular, ESPERA_ESCOLHA_SEM_OBSERVER_MS);
        });
      };
      calcular();
      el.addEventListener("scroll", aoRolar, { passive: true });
      return () => {
        el.removeEventListener("scroll", aoRolar);
        cancelAnimationFrame(quadro);
        clearTimeout(espera);
      };
    }

    // Ids das seções com QUALQUER parte visível abaixo da linha agora (da
    // linha até o fim do contêiner, não uma faixa fina). A ativa é a PRIMEIRA
    // delas na ordem do cardápio: as seguintes, mesmo parcialmente visíveis
    // (empilhadas por falta de espaço para rolar, como no fim de um cardápio
    // curto), ainda não chegaram à linha.
    const visiveisAbaixoDaLinha = new Set();

    // Debounce curto: evita a categoria piscar entre vizinhas durante uma
    // rolagem rápida; só assenta quando as interseções param de mudar.
    let esperaEscolha = 0;
    const escolherPorInterseccao = () => {
      if (travaDeCliqueRef.current) return;
      clearTimeout(esperaEscolha);
      esperaEscolha = setTimeout(() => {
        let alvo;
        if (el.scrollTop <= 0) alvo = primeira;
        // Fim da rolagem: a última categoria é a ativa.
        else if (gruposNav.length && chegouAoFimDaRolagem(el)) alvo = gruposNav[gruposNav.length - 1].id;
        else alvo = escolherCategoriaAtiva(gruposNav, visiveisAbaixoDaLinha);
        ativar(alvo);
      }, ESPERA_ESCOLHA_OBSERVER_MS);
    };

    // O observer é RECRIADO sempre que o contêiner de rolagem muda de tamanho,
    // não só quando gruposNav, headerH ou catBarH mudam: o rootMargin usa a
    // altura capturada na criação. Se ela mudar depois (iframe redimensionado
    // pelo host após o primeiro paint, teclado virtual, barra do navegador
    // recolhendo), o observer antigo ficaria com a faixa errada pelo resto da
    // sessão e a categoria ativa pararia de acompanhar a rolagem.
    let observadorSecoes;
    const criarObservers = () => {
      observadorSecoes?.disconnect();
      visiveisAbaixoDaLinha.clear();
      observadorSecoes = new IntersectionObserver(
        (entradas) => {
          entradas.forEach((entrada) => {
            const id = entrada.target.dataset.catId;
            if (entrada.isIntersecting) visiveisAbaixoDaLinha.add(id);
            else visiveisAbaixoDaLinha.delete(id);
          });
          escolherPorInterseccao();
        },
        { root: el, rootMargin: `-${linha}px 0px 0px 0px`, threshold: 0 },
      );
      Object.values(secRefs.current).forEach((secao) => secao && observadorSecoes.observe(secao));
      escolherPorInterseccao();
    };
    criarObservers();

    // ResizeObserver no próprio contêiner de rolagem (cabeçalho e barra já
    // têm o seu, que atualiza headerH/catBarH e recria este efeito). Debounce
    // curto: um redimensionamento real dispara várias entradas seguidas.
    let esperaRedimensionar = 0;
    const observadorContainer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            clearTimeout(esperaRedimensionar);
            esperaRedimensionar = setTimeout(criarObservers, ESPERA_RECRIAR_OBSERVER_MS);
          })
        : null;
    observadorContainer?.observe(el);

    // Rede de segurança por GEOMETRIA, sempre ligada além do observer: em
    // webviews e navegadores in-app (Safari iOS, WhatsApp, Instagram) o
    // IntersectionObserver com root e rootMargin às vezes não dispara e a
    // categoria ativa "congela". O recálculo a cada rolagem (throttle rAF) é
    // barato e determinístico, e só re-renderiza quando o valor muda.
    let quadroGeometria = 0;
    const calcularGeometria = () => {
      if (travaDeCliqueRef.current) return;
      let atual;
      if (el.scrollTop <= 0) {
        atual = primeira;
      } else if (gruposNav.length && chegouAoFimDaRolagem(el)) {
        // A última categoria é a ativa assim que seus produtos aparecem, sem
        // precisar de espaço vazio para empurrá-la até o topo.
        atual = gruposNav[gruposNav.length - 1].id;
      } else {
        atual = categoriaPelaGeometria(gruposNav, secRefs, linha, primeira);
      }
      ativar(atual);
    };
    const aoRolarGeometria = () => {
      if (quadroGeometria) return;
      quadroGeometria = requestAnimationFrame(() => {
        quadroGeometria = 0;
        calcularGeometria();
      });
    };
    el.addEventListener("scroll", aoRolarGeometria, { passive: true });
    calcularGeometria();

    return () => {
      observadorSecoes?.disconnect();
      clearTimeout(esperaEscolha);
      observadorContainer?.disconnect();
      clearTimeout(esperaRedimensionar);
      el.removeEventListener("scroll", aoRolarGeometria);
      cancelAnimationFrame(quadroGeometria);
    };
  }, [gruposNav, headerH, catBarH]);

  // Mantém o chip ativo visível e centralizado na barra horizontal, rolando
  // SÓ a barra (scrollTo no eixo X, com a conta feita à mão) em vez de
  // chip.scrollIntoView(). Teste real de navegador (Playwright) mostrou que o
  // scrollIntoView sobe por TODOS os ancestrais roláveis, inclusive #root (o
  // scroll vertical real), e mesmo com block:"nearest" podia emitir um ajuste
  // vertical que colidia com o scrollTo do clique na categoria, cancelando a
  // rolagem suave no meio (sempre por volta de 200-240px, onde a 1ª seção
  // cruza a faixa de detecção e a categoria ativa muda).
  useEffect(() => {
    // A rolagem horizontal acontece na div INTERNA (overflow-x-auto); a
    // externa (catBarRef) só mede altura, e rolá-la não fazia nada, por isso o
    // chip ativo (ex.: a última categoria) nunca aparecia na barra.
    const barra = catScrollRef.current;
    const { [catAtivaId]: chip } = chipRefs.current;
    if (!chip || !barra) return;
    const retanguloBarra = barra.getBoundingClientRect();
    const retanguloChip = chip.getBoundingClientRect();
    const deslocamento =
      retanguloChip.left + retanguloChip.width / 2 - (retanguloBarra.left + retanguloBarra.width / 2);
    const esquerda = Math.max(0, barra.scrollLeft + deslocamento);
    barra.scrollTo({ left: esquerda, behavior: motionOk() ? "smooth" : "auto" });
  }, [catAtivaId]);

  const selecionarCategoria = (idDaCategoria) => {
    const el = scrollEl(); // contêiner que rola, lido na hora do clique
    setCatAtivaId(idDaCategoria);

    // Trava a sincronização durante a rolagem programática; sem isso, o clique
    // em "Sobremesas" piscaria pelas categorias do caminho. Destrava quando a
    // rolagem ACABA (evento nativo "scrollend", quando existe). O timeout é só
    // rede de segurança para navegadores sem o evento.
    travaDeCliqueRef.current = true;
    const liberarTrava = () => {
      travaDeCliqueRef.current = false;
    };
    const temScrollend = Boolean(el) && "onscrollend" in el;
    clearTimeout(timeoutDaTravaRef.current);
    if (temScrollend) {
      el.addEventListener("scrollend", liberarTrava, { once: true });
      timeoutDaTravaRef.current = setTimeout(liberarTrava, LIMITE_TRAVA_COM_SCROLLEND_MS);
    } else {
      timeoutDaTravaRef.current = setTimeout(liberarTrava, LIMITE_TRAVA_SEM_SCROLLEND_MS);
    }

    // Destino calculado explicitamente (topo do alvo + rolagem atual - offset
    // fixo), e não por scrollIntoView(): o comportamento dele com
    // scroll-margin-top dentro de um contêiner que não é a window (#root) varia
    // entre navegadores. O scroll-margin-top segue no CSS de cada seção como
    // proteção complementar (navegação por âncora ou foco).
    const comportamento = motionOk() ? "smooth" : "auto";
    const rolarAte = (alvo, deslocamentoFixo) => {
      if (!el || !alvo) return;
      const destino = calcularDestinoScroll({
        rectTop: alvo.getBoundingClientRect().top,
        scrollAtual: el.scrollTop,
        stickyOffset: deslocamentoFixo,
      });
      el.scrollTo({ top: destino, behavior: comportamento });
    };
    if (idDaCategoria === CATEGORIA_TODOS) {
      rolarAte(topoRef.current, 0);
      return;
    }
    rolarAte(secRefs.current[idDaCategoria], headerH + catBarH + RESPIRO_APOS_BARRA_PX);
  };

  // Ref callbacks prontos: registram a seção e o chip pelo id da categoria.
  const refDaSecao = (id) => (el) => {
    secRefs.current[id] = el;
  };
  const refDoChip = (id) => (el) => {
    chipRefs.current[id] = el;
  };

  return {
    refDaSecao,
    refDoChip,
    topoRef,
    headerRef,
    catBarRef,
    catScrollRef,
    raizRef,
    scrollEl,
    headerH,
    catBarH,
    catAtivaId,
    selecionarCategoria,
  };
}
