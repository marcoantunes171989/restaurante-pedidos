// Janela de detalhes e personalização de um produto (tablet, cardápio público
// e demais telas que adicionam item ao carrinho): grupos de opções,
// adicionais, remoção de ingredientes, observação, favorito e quantidade.
import { useEffect, useRef, useState } from "react";
import { fallbackImage } from "../lib/fallbackImage.js";
import { formatCurrency } from "../lib/formatCurrency.js";
import { useScrollLock } from "../lib/scrollLock";

// ── Ícones inline (mesma convenção de components/PrimeIcons.jsx: stroke =
// currentColor, sem biblioteca externa), usados só nesta janela ──
const BASE_ICONE = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};
const IconeVoltar = () => (
  <svg {...BASE_ICONE}>
    <path d="M19 12H5" />
    <path d="m11 18-6-6 6-6" />
  </svg>
);
const IconeRelogio = (p) => (
  <svg {...BASE_ICONE} width={13} height={13} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
const IconeEstrela = (p) => (
  <svg {...BASE_ICONE} width={12} height={12} fill="currentColor" stroke="none" {...p}>
    <path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
  </svg>
);
const IconeCoracao = ({ preenchido }) => (
  <svg {...BASE_ICONE} fill={preenchido ? "currentColor" : "none"}>
    <path d="M12 20.5s-7.5-4.6-10-9.3C.4 7.8 2 4.5 5.4 4A5 5 0 0 1 12 7a5 5 0 0 1 6.6-3c3.4.5 5 3.8 3.4 7.2-2.5 4.7-10 9.3-10 9.3Z" />
  </svg>
);
const IconeCheck = (p) => (
  <svg {...BASE_ICONE} width={14} height={14} strokeWidth={3} {...p}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);
const IconeX = (p) => (
  <svg {...BASE_ICONE} width={12} height={12} strokeWidth={3} {...p}>
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);
const IconeMenos = () => (
  <svg {...BASE_ICONE} width={18} height={18} strokeWidth={2.5}>
    <path d="M5 12h14" />
  </svg>
);
const IconeMais = () => (
  <svg {...BASE_ICONE} width={18} height={18} strokeWidth={2.5}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </svg>
);
const IconeCarregando = () => (
  <svg className="animate-spin" width={18} height={18} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity=".25" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);
const IconeAlerta = () => (
  <svg {...BASE_ICONE} width={15} height={15} strokeWidth={2.4}>
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
    <path d="M10.3 3.9 2 18a1.5 1.5 0 0 0 1.3 2.3h17.4A1.5 1.5 0 0 0 22 18L13.7 3.9a1.7 1.7 0 0 0-3.4 0Z" />
  </svg>
);

const SELO_OPCIONAL = {
  tom: "bg-[var(--client-surface-secondary)] text-[var(--client-text-secondary)]",
  texto: "Opcional",
};

// Chip de seleção das seções de personalização (opções, adicionais, remoção).
// Não reaproveita o FilterChip do Prime.jsx porque lá borda e fundo dividem a
// mesma variável de cor (preenchimento sólido das telas administrativas);
// aqui o fundo é suave, a borda é cheia na cor principal (laranja oficial,
// var(--client-primary)) e o ícone é condicional.
export function ChipSelecao({ selecionado, disabled = false, onClick, texto, detalhe, icone = "check" }) {
  const aparencia = disabled
    ? "cursor-not-allowed border-[var(--client-disabled-border)] bg-[var(--client-disabled-background)] text-[var(--client-disabled-text)]"
    : selecionado
      ? "border-[var(--client-primary)] bg-white text-[var(--client-text-primary)]"
      : "border-[var(--client-border)] bg-white text-[var(--client-text-secondary)] hover:border-[var(--client-border-strong)]";
  const aparenciaBolinha = disabled
    ? "border-[var(--client-disabled-border)]"
    : selecionado
      ? "border-[var(--client-primary)] bg-[var(--client-primary-hover)] text-[var(--client-info)]"
      : "border-[var(--client-border-strong)] text-transparent group-hover:border-[var(--client-text-muted)]";
  const corDetalhe = disabled
    ? "text-[var(--client-disabled-text)]"
    : selecionado
      ? "text-[var(--client-info)]"
      : "text-[var(--client-text-muted)]";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selecionado}
      className={`group flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl border !bg-white px-2.5 py-1.5 text-left text-xs font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--client-primary)] ${aparencia}`}
    >
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${aparenciaBolinha}`}
      >
        {icone === "remover" ? <IconeX /> : <IconeCheck />}
      </span>
      <span className="min-w-0">{texto}</span>
      {detalhe != null && <span className={`shrink-0 text-[11px] font-semibold ${corDetalhe}`}>{detalhe}</span>}
    </button>
  );
}

// Título de seção com selo Obrigatório · Opcional · Concluído (sempre texto,
// nunca só cor).
function TituloDeSecao({ titulo, subtitulo, selo }) {
  return (
    <div className="mb-1.5 flex items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--client-text-primary)]">
          {titulo}
        </h3>
        {subtitulo && <p className="mt-0.5 text-[10px] text-[var(--client-text-secondary)]">{subtitulo}</p>}
      </div>
      {selo && (
        <span
          className={`inline-flex shrink-0 items-center gap-1 !bg-white px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${selo.tom}`}
        >
          {selo.icone}
          {selo.texto}
        </span>
      )}
    </div>
  );
}

const porOrdem = (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0);

function textoDoPrecoDelta(delta) {
  if (delta > 0) return `+ ${formatCurrency(delta)}`;
  return delta < 0 ? formatCurrency(delta) : "Grátis";
}

// Favorito guardado só neste aparelho, por empresa (sem tabela no banco),
// com um "pop" rápido no coração e um aviso que some em 2 segundos.
function useFavoritoLocal(produto) {
  const chave = `pedidoPrime:favoritos:${produto.lojaId || produto.empresaId || "geral"}`;
  const lerFavoritos = () => {
    try {
      return new Set(JSON.parse(localStorage.getItem(chave) || "[]"));
    } catch {
      return new Set();
    }
  };
  const [favorito, setFavorito] = useState(() => lerFavoritos().has(produto.id));
  const [pulsando, setPulsando] = useState(false);
  const [aviso, setAviso] = useState("");
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 2000);
    return () => clearTimeout(t);
  }, [aviso]);
  useEffect(() => {
    if (!pulsando) return;
    const t = setTimeout(() => setPulsando(false), 260);
    return () => clearTimeout(t);
  }, [pulsando]);

  function alternar() {
    const favoritos = lerFavoritos();
    const passaAFavorito = !favorito;
    if (passaAFavorito) favoritos.add(produto.id);
    else favoritos.delete(produto.id);
    try {
      localStorage.setItem(chave, JSON.stringify([...favoritos]));
    } catch {
      /* favorito é conveniência local: se não gravar, tudo bem */
    }
    setFavorito(passaAFavorito);
    setPulsando(true);
    setAviso(passaAFavorito ? "Produto adicionado aos favoritos" : "Produto removido dos favoritos");
  }
  return { favorito, pulsando, aviso, alternar };
}

function textoDoBotao(indisponivel, statusEnvio, podeAdicionar) {
  if (indisponivel) return "Indisponível";
  if (statusEnvio === "enviando") return "Adicionando…";
  if (statusEnvio === "sucesso") return "Adicionado!";
  if (statusEnvio === "erro") return "Tentar novamente";
  return podeAdicionar ? "Adicionar" : "Escolha as opções";
}

export function ProdutoModal({ produto, onFechar, onAdicionar, grupos = [], opcoes = [] }) {
  useScrollLock(); // trava a rolagem do fundo enquanto a janela está aberta
  const [quantidade, setQuantidade] = useState(1);
  const [selecionados, setSelecionados] = useState([...(produto.ingredients || [])]);
  const [removidos, setRemovidos] = useState([]);
  const [extras, setExtras] = useState([]); // nomes dos adicionais marcados
  const [observacao, setObservacao] = useState("");
  const [escolhas, setEscolhas] = useState({}); // { [grupoId]: [opcaoId, ...] }
  // O tablet manda disponivelHoje (efetivo, já com o dia da semana); o cardápio
  // público manda disponivel efetivo (calculado no servidor) e não tem
  // disponivelHoje — daí o fallback. Defensivo: quem chama já bloqueia a
  // abertura, mas a tela reage corretamente se isso acontecer.
  const indisponivel = (produto.disponivelHoje ?? produto.disponivel) === false;

  const { favorito, pulsando, aviso, alternar: alternarFavorito } = useFavoritoLocal(produto);

  // Imagem: esqueleto enquanto carrega e imagem padrão se falhar (mesmo padrão
  // do CardapioPublico — nunca deixa a tela sem imagem).
  const [imagemPronta, setImagemPronta] = useState(false);
  const [imagemSrc, setImagemSrc] = useState(produto.imageUrl || fallbackImage);

  // A observação cresce com o texto até um teto (160px), sem empurrar o botão
  // de ação para fora da tela.
  const observacaoRef = useRef(null);
  useEffect(() => {
    const campo = observacaoRef.current;
    if (!campo) return;
    campo.style.height = "auto";
    campo.style.height = `${Math.min(campo.scrollHeight, 160)}px`;
  }, [observacao]);

  // Adicionais cadastrados e vinculados ao produto: [{ nome, preco }]
  const adicionais = (produto.adicionais || []).filter((a) => a && a.nome);
  const totalAdicionais = adicionais
    .filter((a) => extras.includes(a.nome))
    .reduce((soma, a) => soma + (Number(a.preco) || 0), 0);

  // Grupos de opções estruturados (migration 040)
  const gruposProduto = (grupos || [])
    .filter((g) => g.produtoId === produto.id && g.ativo !== false)
    .sort(porOrdem);
  const opcoesDoGrupo = (grupoId) =>
    (opcoes || []).filter((o) => o.grupoId === grupoId && o.ativo !== false).sort(porOrdem);
  const opcaoEscolhida = (grupoId, opcaoId) => opcoesDoGrupo(grupoId).find((op) => op.id === opcaoId);

  function alternarOpcao(grupo, opcaoId) {
    setEscolhas((atual) => {
      const marcadas = atual[grupo.id] || [];
      const maximo = grupo.maxSelect ?? 1;
      let proximas;
      if (marcadas.includes(opcaoId)) proximas = marcadas.filter((x) => x !== opcaoId);
      else if (maximo <= 1) proximas = [opcaoId]; // seleção única: troca
      else if (marcadas.length >= maximo) proximas = [...marcadas.slice(1), opcaoId]; // respeita o máximo
      else proximas = [...marcadas, opcaoId];
      return { ...atual, [grupo.id]: proximas };
    });
  }

  const totalOpcoes = gruposProduto.reduce(
    (soma, g) =>
      soma +
      (escolhas[g.id] || []).reduce((acc, opcaoId) => acc + (opcaoEscolhida(g.id, opcaoId)?.precoDelta || 0), 0),
    0,
  );
  const grupoFaltando = gruposProduto.find(
    (g) => g.obrigatorio && (escolhas[g.id] || []).length < (g.minSelect || 1),
  );
  const semPersonalizacao =
    gruposProduto.length === 0 && adicionais.length === 0 && (produto.ingredients || []).length === 0;
  const podeAdicionar = !grupoFaltando && !indisponivel;

  function alternarIngrediente(ingrediente) {
    if (selecionados.includes(ingrediente)) {
      setSelecionados((s) => s.filter((x) => x !== ingrediente));
      setRemovidos((r) => [...r, ingrediente]);
    } else {
      setRemovidos((r) => r.filter((x) => x !== ingrediente));
      setSelecionados((s) => [...s, ingrediente]);
    }
  }

  function alternarExtra(nome) {
    setExtras((atuais) => (atuais.includes(nome) ? atuais.filter((x) => x !== nome) : [...atuais, nome]));
  }

  // Botão de ação: idle -> enviando -> sucesso (breve, antes de o próprio
  // onAdicionar fechar a janela) | erro (se onAdicionar lançar). A trava
  // síncrona enviandoRef impede duplo clique/toque.
  const [statusEnvio, setStatusEnvio] = useState("idle");
  const enviandoRef = useRef(false);
  const temporizadorRef = useRef(null);
  useEffect(() => () => clearTimeout(temporizadorRef.current), []);

  function confirmar() {
    if (!podeAdicionar || enviandoRef.current) return;
    enviandoRef.current = true;
    setStatusEnvio("enviando");
    // optionId/grupoId são aditivos: o cardápio público monta com eles o
    // contrato V2 do pedido (o servidor resolve nome e preço pelo id e nunca
    // confia em grupo/nome/preco, mantidos só para exibição nas telas internas).
    const selectedOptions = gruposProduto.flatMap((g) =>
      (escolhas[g.id] || []).map((opcaoId) => {
        const opcao = opcaoEscolhida(g.id, opcaoId);
        return { grupo: g.nome, nome: opcao?.nome || "", preco: opcao?.precoDelta || 0, optionId: opcaoId, grupoId: g.id };
      }),
    );
    const item = {
      ...produto,
      price: produto.price + totalAdicionais + totalOpcoes, // unitário com adicionais e opções
      quantity: quantidade,
      selectedIngredients: selecionados,
      removedIngredients: removidos,
      extraIngredients: extras,
      selectedOptions,
      extraIngredientInput: "",
      observation: observacao,
    };
    // Atraso proposital (~350ms): dá tempo de perceber o "Adicionado!" antes
    // de o fluxo existente fechar a janela.
    temporizadorRef.current = setTimeout(() => {
      try {
        onAdicionar(item);
        setStatusEnvio("sucesso");
      } catch (erro) {
        console.error("Erro ao adicionar produto ao carrinho:", erro);
        enviandoRef.current = false;
        setStatusEnvio("erro");
      }
    }, 350);
  }

  const totalDoItem = (produto.price + totalAdicionais + totalOpcoes) * quantidade;
  const corTextoTotal = statusEnvio === "erro" ? "text-white/80" : "text-white/90";
  const aoFalhaDaImagem = () => {
    if (imagemSrc !== fallbackImage) {
      setImagemSrc(fallbackImage);
      setImagemPronta(false);
    } else {
      setImagemPronta(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-stretch sm:items-center justify-center bg-[rgba(33,24,20,0.5)] backdrop-blur-sm p-0 sm:p-4"
      style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif" }}
      onClick={onFechar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pm-titulo"
        className="pp-product-modal relative flex w-full sm:w-[calc(100%-32px)] max-w-[520px] lg:max-w-[900px] flex-col lg:flex-row h-[100dvh] sm:h-auto sm:max-h-[92dvh] overflow-y-auto overscroll-contain lg:overflow-hidden rounded-none sm:rounded-[22px] border-0 sm:border border-[var(--client-border)] bg-white shadow-[var(--client-shadow-floating)]"
      >
        {/* Voltar e favoritar: barra sticky que fica no topo enquanto o conteúdo
            rola por baixo. Altura 0 para sobrepor a imagem sem empurrá-la,
            respeitando a safe-area; no desktop fica absoluta sobre a coluna
            da imagem. Botões sólidos de 44x44px. */}
        <div className="pointer-events-none sticky top-0 z-30 h-0 lg:absolute lg:inset-x-0 lg:top-0">
          <div
            className="flex items-center justify-between px-4"
            style={{ paddingTop: "max(0.875rem, calc(env(safe-area-inset-top) + 0.5rem))" }}
          >
            <button
              onClick={onFechar}
              aria-label="Voltar"
              className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-primary)] shadow-[0_4px_14px_rgba(16,24,40,.12)] transition duration-200 hover:bg-[var(--client-surface-secondary)] active:scale-90"
            >
              <IconeVoltar />
            </button>
            <button
              onClick={alternarFavorito}
              aria-label={favorito ? "Remover dos favoritos" : "Adicionar aos favoritos"}
              aria-pressed={favorito}
              className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border shadow-[0_4px_14px_rgba(16,24,40,.12)] transition duration-200 active:scale-90 ${favorito ? "border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] text-[var(--client-primary-hover)]" : "border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-secondary)] hover:bg-[var(--client-surface-secondary)]"}`}
            >
              <span
                className={`block transition-transform duration-200 motion-reduce:transition-none ${pulsando ? "scale-125" : "scale-100"}`}
              >
                <IconeCoracao preenchido={favorito} />
              </span>
            </button>
          </div>
        </div>

        {/* Aviso discreto de favorito, logo abaixo dos botões */}
        {aviso && (
          <div
            role="status"
            className="pointer-events-none absolute left-1/2 z-40 -translate-x-1/2 rounded-full border border-[var(--client-border)] bg-[var(--client-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--client-text-primary)] shadow-md"
            style={{ top: "calc(max(0.875rem, env(safe-area-inset-top)) + 3.75rem)" }}
          >
            {aviso}
          </div>
        )}

        {/* Imagem do produto. No celular/tablet é o herói do topo, em tela
            cheia (object-cover, altura em dvh para a barra do Safari não
            cortar; os botões flutuam por cima). No desktop (lg) vira a coluna
            lateral alta, onde object-cover cortaria demais — usa object-contain
            com respiro (lg:p-6). */}
        <div className="relative h-[clamp(190px,34dvh,300px)] shrink-0 overflow-hidden bg-white lg:h-auto lg:max-h-none lg:w-[42%]">
          {!imagemPronta && (
            <div className="absolute inset-0 animate-pulse motion-reduce:animate-none bg-white" aria-hidden="true" />
          )}
          <img
            src={imagemSrc}
            alt={produto.name}
            decoding="async"
            onLoad={() => setImagemPronta(true)}
            onError={aoFalhaDaImagem}
            className={`h-full w-full object-cover object-center lg:object-contain lg:p-6 transition-opacity duration-300 motion-reduce:transition-none ${imagemPronta ? "opacity-100" : "opacity-0"}`}
          />
          {produto.badge && (
            <span className="absolute left-4 bottom-4 rounded-md bg-[var(--client-offer-hover)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white shadow-lg">
              {produto.badge}
            </span>
          )}
          {indisponivel && (
            <span className="absolute right-4 bottom-4 rounded-full border border-white/50 bg-[rgba(33,24,20,.7)] px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
              Indisponível no momento
            </span>
          )}
        </div>

        {/* Coluna de conteúdo: informações, personalização e rodapé. No celular
            flui na rolagem da janela; no desktop o corpo tem rolagem própria. */}
        <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1 lg:overflow-hidden">
          <div className="shrink-0 bg-white px-3.5 pt-3 lg:px-5 lg:pt-4">
            {produto.isFeatured && !indisponivel && (
              <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--client-primary-soft)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--client-primary-hover)]">
                <IconeEstrela aria-hidden="true" /> {produto.featuredLabel || "Mais vendido"}
              </span>
            )}
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--client-text-secondary)]">
              {produto.category && <span>{produto.category}</span>}
              {produto.category && produto.time && (
                <span aria-hidden="true" className="text-[var(--client-text-muted)]">
                  •
                </span>
              )}
              {produto.time && (
                <span className="inline-flex items-center gap-1">
                  <IconeRelogio aria-hidden="true" /> {produto.time}
                </span>
              )}
            </p>
            <h2
              id="pm-titulo"
              className="mt-1 text-[18px] font-semibold leading-tight tracking-tight text-[var(--client-text-primary)]"
            >
              {produto.name}
            </h2>
            <p className="mt-0.5 text-base font-semibold text-[var(--client-text-primary)]">
              {formatCurrency(produto.price)}
            </p>
            {produto.description && (
              <p className="mt-1 text-xs leading-5 text-[var(--client-text-secondary)]">{produto.description}</p>
            )}
          </div>

          {/* Corpo: personalização e observação */}
          <div className="mt-3 space-y-4 bg-white px-3.5 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-5">
            {!semPersonalizacao && (
              <p className="text-[10px] font-semibold uppercase tracking-widest text-[var(--client-text-secondary)]">
                Personalize seu pedido
              </p>
            )}

            {/* Grupos de variações/adicionais estruturados (migration 040) */}
            {gruposProduto.map((grupo) => {
              const marcadas = escolhas[grupo.id] || [];
              const faltam = grupo.obrigatorio && marcadas.length < (grupo.minSelect || 1);
              const escolhaUnica = (grupo.maxSelect ?? 1) <= 1;
              const opcoesVisiveis = opcoesDoGrupo(grupo.id);
              let selo = SELO_OPCIONAL;
              if (grupo.obrigatorio) {
                selo = faltam
                  ? { tom: "bg-[var(--client-error-soft)] text-[var(--client-error)]", texto: "Obrigatório", icone: <IconeAlerta /> }
                  : { tom: "bg-[var(--client-success-soft)] text-[var(--client-success)]", texto: "Concluído", icone: <IconeCheck /> };
              }
              return (
                <div key={grupo.id}>
                  <TituloDeSecao
                    titulo={grupo.nome}
                    subtitulo={escolhaUnica ? "Escolha 1 opção" : `Escolha até ${grupo.maxSelect ?? 1} opções`}
                    selo={selo}
                  />
                  <div className="flex flex-wrap gap-2">
                    {opcoesVisiveis.map((opcao) => (
                      <ChipSelecao
                        key={opcao.id}
                        selecionado={marcadas.includes(opcao.id)}
                        onClick={() => alternarOpcao(grupo, opcao.id)}
                        texto={opcao.nome}
                        detalhe={textoDoPrecoDelta(opcao.precoDelta)}
                      />
                    ))}
                    {opcoesVisiveis.length === 0 && (
                      <p className="text-xs text-[var(--client-text-secondary)]">Sem opções cadastradas.</p>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Adicionais (selecionáveis, com preço) */}
            {adicionais.length > 0 && (
              <div>
                <TituloDeSecao titulo="Adicionais" selo={SELO_OPCIONAL} />
                <div className="flex flex-wrap gap-2">
                  {adicionais.map((adicional) => {
                    const preco = Number(adicional.preco) || 0;
                    return (
                      <ChipSelecao
                        key={adicional.nome}
                        selecionado={extras.includes(adicional.nome)}
                        onClick={() => alternarExtra(adicional.nome)}
                        texto={adicional.nome}
                        detalhe={preco > 0 ? `+ ${formatCurrency(Number(adicional.preco))}` : "Grátis"}
                      />
                    );
                  })}
                </div>
              </div>
            )}

            {/* Remover ingredientes */}
            {(produto.ingredients || []).length > 0 && (
              <div>
                <TituloDeSecao
                  titulo="Remover ingredientes"
                  subtitulo="Selecione os itens que deseja remover do produto."
                  selo={SELO_OPCIONAL}
                />
                <div className="flex flex-wrap gap-2">
                  {(produto.ingredients || []).map((ingrediente) => (
                    <ChipSelecao
                      key={ingrediente}
                      icone="remover"
                      selecionado={removidos.includes(ingrediente)}
                      onClick={() => alternarIngrediente(ingrediente)}
                      texto={`Sem ${ingrediente}`}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Observação: campo limpo com expansão controlada */}
            <div>
              <label
                htmlFor="pm-observacao"
                className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--client-text-primary)]"
              >
                Observação
              </label>
              <div className="rounded-xl border border-[var(--client-border)] bg-white p-2.5 transition-colors duration-150 focus-within:border-[var(--client-primary)] focus-within:ring-2 focus-within:ring-[var(--client-focus-primary)]">
                <textarea
                  id="pm-observacao"
                  ref={observacaoRef}
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  rows={2}
                  placeholder="Ex.: ponto da carne, alergias, retirar molho..."
                  className="block w-full resize-none overflow-y-auto bg-white text-xs text-[var(--client-text-primary)] outline-none placeholder:text-[var(--client-text-muted)]"
                  style={{ maxHeight: 160 }}
                />
              </div>
            </div>
          </div>

          {/* Rodapé: quantidade e adicionar. No celular é sticky no fim (fixo
              enquanto a janela rola); no desktop fica estático no fim da
              coluna. O fundo sólido cobre o conteúdo por baixo. */}
          <div
            className="sticky bottom-0 z-20 shrink-0 border-t border-[var(--client-border)] bg-white px-3.5 py-2.5 lg:static lg:px-5"
            style={{ paddingBottom: "max(0.625rem, calc(env(safe-area-inset-bottom) + 0.35rem))" }}
          >
            {!podeAdicionar && !indisponivel && (
              <p className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--client-error)]">
                <IconeAlerta /> Escolha uma opção em "{grupoFaltando?.nome}" para continuar
              </p>
            )}
            <div className="flex items-stretch gap-2">
              {/* Quantidade: compacta para caber ao lado do botão em telas de
                  320px, sem descer do toque mínimo de 44px nos botões +/−. */}
              <div className="flex items-center rounded-xl border border-[var(--client-border)] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setQuantidade((q) => Math.max(1, q - 1))}
                  disabled={quantidade <= 1}
                  aria-label="Diminuir quantidade"
                  className="flex h-10 w-9 items-center justify-center rounded-lg text-[var(--client-text-primary)] transition duration-150 active:scale-90 disabled:cursor-not-allowed disabled:text-[var(--client-disabled-text)]"
                >
                  <IconeMenos />
                </button>
                <span
                  className="w-6 text-center text-base font-semibold text-[var(--client-text-primary)]"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {quantidade}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantidade((q) => q + 1)}
                  aria-label="Aumentar quantidade"
                  className="flex h-10 w-9 items-center justify-center rounded-lg text-[var(--client-text-primary)] transition duration-150 active:scale-90"
                >
                  <IconeMais />
                </button>
              </div>
              {/* Adicionar (ação principal, laranja): idle, enviando, sucesso, erro e desabilitado */}
              <button
                type="button"
                onClick={confirmar}
                disabled={!podeAdicionar || statusEnvio === "enviando"}
                className={`flex min-h-[40px] flex-1 items-center justify-between gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-white transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed ${
                  statusEnvio === "erro"
                    ? "bg-[var(--client-error)]"
                    : "btn-laranja bg-[var(--client-primary-hover)] hover:bg-[var(--client-primary)]"
                } disabled:opacity-50 shadow-lg shadow-[var(--client-primary)]/20`}
              >
                <span className="flex min-w-0 items-center gap-1.5 text-left leading-tight">
                  {statusEnvio === "enviando" && <IconeCarregando />}
                  {statusEnvio === "sucesso" && <IconeCheck width={16} height={16} />}
                  <span className="pp-cabe">{textoDoBotao(indisponivel, statusEnvio, podeAdicionar)}</span>
                </span>
                <span className={`shrink-0 whitespace-nowrap ${corTextoTotal}`}>{formatCurrency(totalDoItem)}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
