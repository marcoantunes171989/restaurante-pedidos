// Janela de detalhes e personalização de um produto (tablet, cardápio público
// e demais telas que adicionam item ao carrinho): grupos de opções,
// adicionais, remoção de ingredientes, observação, favorito e quantidade.
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Clock, Heart, Loader2, Minus, Plus, Star, TriangleAlert, X } from "lucide-react";
import { fotoDoProduto, imagemSemFoto } from "../lib/fallbackImage.js";
import { descricaoDoProduto, ingredientesRetiraveis } from "../lib/descricaoDoProduto.js";
import { formatCurrency } from "../lib/formatCurrency.js";
import { useScrollLock } from "../lib/scrollLock";

const SELO_OPCIONAL = {
  tom: "bg-[var(--client-surface-secondary)] text-[var(--client-text-secondary)]",
  texto: "Opcional",
};

// Chip de seleção das seções de personalização (opções, adicionais, remoção).
// Não reaproveita o FilterChip do Prime.jsx porque lá borda e fundo dividem a
// mesma variável de cor (preenchimento sólido das telas administrativas);
// aqui o fundo é suave, a borda é cheia na cor principal
// (var(--client-primary)) e o ícone é condicional.
export function ChipSelecao({ selecionado, disabled = false, onClick, texto, detalhe, icone = "check" }) {
  const aparencia = disabled
    ? "cursor-not-allowed border-[var(--client-disabled-border)] bg-[var(--client-disabled-background)] text-[var(--client-disabled-text)]"
    : selecionado
      ? "border-[var(--client-primary)] bg-[var(--client-primary-soft)] text-[var(--client-text-primary)]"
      : "border-[var(--client-border)] bg-white text-[var(--client-text-secondary)] hover:border-[var(--client-border-strong)]";
  const aparenciaBolinha = disabled
    ? "border-[var(--client-disabled-border)]"
    : selecionado
      ? "border-[var(--client-primary)] bg-[var(--client-primary-hover)] text-white"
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
      className={`group flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-medium transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--client-primary)] ${aparencia}`}
    >
      <span
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${aparenciaBolinha}`}
      >
        {icone === "remover" ? <X aria-hidden="true" size={12} strokeWidth={3} /> : <Check aria-hidden="true" size={13} strokeWidth={3} />}
      </span>
      <span className="min-w-0">{texto}</span>
      {detalhe != null && <span className={`shrink-0 text-[13px] font-semibold ${corDetalhe}`}>{detalhe}</span>}
    </button>
  );
}

// Título de seção com selo Obrigatório · Opcional · Concluído (sempre texto,
// nunca só cor).
function TituloDeSecao({ titulo, subtitulo, selo }) {
  return (
    <div className="mb-2 flex items-start justify-between gap-2">
      <div className="min-w-0">
        <h3 className="text-base font-semibold text-[var(--client-text-primary)]">
          {titulo}
        </h3>
        {subtitulo && <p className="mt-0.5 text-[13px] text-[var(--client-text-secondary)]">{subtitulo}</p>}
      </div>
      {selo && (
        <span
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${selo.tom}`}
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
  return delta < 0 ? formatCurrency(delta) : null; // sem custo: nada a informar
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
  return podeAdicionar ? "Adicionar" : "Escolher opção";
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
  const [imagemSrc, setImagemSrc] = useState(fotoDoProduto(produto.imageUrl));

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

  // Falta uma escolha obrigatória: em vez de um botão morto, leva até ela.
  const [mostrarFalta, setMostrarFalta] = useState(false);
  function confirmar() {
    if (grupoFaltando && !indisponivel) {
      setMostrarFalta(true);
      document.getElementById(`pm-grupo-${grupoFaltando.id}`)?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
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
  const aoFalhaDaImagem = () => {
    if (imagemSrc !== imagemSemFoto) {
      setImagemSrc(imagemSemFoto);
      setImagemPronta(false);
    } else {
      setImagemPronta(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-stretch sm:items-center justify-center bg-[rgba(1,46,70,0.5)] p-0 sm:p-4"
      style={{ fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif" }}
      onClick={onFechar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pm-titulo"
        className="pp-product-modal relative flex w-full sm:w-[calc(100%-32px)] max-w-[520px] lg:max-w-[900px] flex-col lg:flex-row h-[100dvh] sm:h-auto sm:max-h-[92dvh] overflow-y-auto overscroll-contain lg:overflow-hidden rounded-none sm:rounded-xl border-0 sm:border border-[var(--client-border)] bg-white"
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
              className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-primary)] transition duration-200 hover:bg-[var(--client-surface-secondary)] active:scale-90"
            >
              <ArrowLeft aria-hidden="true" size={20} />
            </button>
            <button
              onClick={alternarFavorito}
              aria-label={favorito ? "Remover dos favoritos" : "Adicionar aos favoritos"}
              aria-pressed={favorito}
              className={`pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border transition duration-200 active:scale-90 ${favorito ? "border-[var(--client-primary-border)] bg-[var(--client-primary-soft)] text-[var(--client-primary-hover)]" : "border-[var(--client-border)] bg-[var(--client-surface)] text-[var(--client-text-secondary)] hover:bg-[var(--client-surface-secondary)]"}`}
            >
              <span
                className={`block transition-transform duration-200 motion-reduce:transition-none ${pulsando ? "scale-125" : "scale-100"}`}
              >
                <Heart aria-hidden="true" size={20} fill={favorito ? "currentColor" : "none"} />
              </span>
            </button>
          </div>
        </div>

        {/* Aviso discreto de favorito, logo abaixo dos botões */}
        {aviso && (
          <div
            role="status"
            className="pointer-events-none absolute left-1/2 z-40 -translate-x-1/2 rounded-full border border-[var(--client-border)] bg-[var(--client-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--client-text-primary)]"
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
            <span className="absolute left-4 bottom-4 rounded-md bg-[var(--client-offer-hover)] px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-white">
              {produto.badge}
            </span>
          )}
          {indisponivel && (
            <span className="absolute right-4 bottom-4 rounded-full border border-white/50 bg-[rgba(1,46,70,.7)] px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
              Indisponível no momento
            </span>
          )}
        </div>

        {/* Coluna de conteúdo: informações, personalização e rodapé. No celular
            flui na rolagem da janela; no desktop o corpo tem rolagem própria. */}
        <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1 lg:overflow-hidden">
          <div className="shrink-0 bg-white px-3.5 pt-3 lg:px-5 lg:pt-4">
            {produto.isFeatured && !indisponivel && (
              <span className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--client-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--client-primary-hover)]">
                <Star aria-hidden="true" size={13} /> {produto.featuredLabel || "Destaque"}
              </span>
            )}
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--client-text-secondary)]">
              {produto.category && <span>{produto.category}</span>}
              {produto.category && produto.time && (
                <span aria-hidden="true" className="text-[var(--client-text-muted)]">
                  •
                </span>
              )}
              {produto.time && (
                <span className="inline-flex items-center gap-1">
                  <Clock aria-hidden="true" size={13} /> {produto.time}
                </span>
              )}
            </p>
            <h2
              id="pm-titulo"
              className="mt-1 text-xl font-semibold leading-tight text-[var(--client-text-primary)]"
            >
              {produto.name}
            </h2>
            <p className="mt-1 text-lg font-semibold text-[var(--client-text-primary)]">
              {formatCurrency(produto.price)}
            </p>
            {descricaoDoProduto(produto) && (
              <p className="mt-1 text-sm leading-5 text-[var(--client-text-secondary)]">{produto.description}</p>
            )}
          </div>

          {/* Corpo: personalização e observação */}
          <div className="mt-3 space-y-5 bg-white px-3.5 pb-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-5">
            {/* Grupos de variações/adicionais estruturados (migration 040) */}
            {gruposProduto.map((grupo) => {
              const marcadas = escolhas[grupo.id] || [];
              const faltam = grupo.obrigatorio && marcadas.length < (grupo.minSelect || 1);
              const escolhaUnica = (grupo.maxSelect ?? 1) <= 1;
              const opcoesVisiveis = opcoesDoGrupo(grupo.id);
              let selo = SELO_OPCIONAL;
              if (grupo.obrigatorio) {
                selo = faltam
                  ? { tom: "bg-[var(--client-error-soft)] text-[var(--client-error-text)]", texto: "Obrigatório", icone: <TriangleAlert aria-hidden="true" size={15} className="shrink-0" /> }
                  : { tom: "bg-[var(--client-success-soft)] text-[var(--client-success-text)]", texto: "Concluído", icone: <Check aria-hidden="true" size={13} strokeWidth={3} /> };
              }
              return (
                <div key={grupo.id} id={`pm-grupo-${grupo.id}`}>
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
            {ingredientesRetiraveis(produto).length > 0 && (
              <div>
                <TituloDeSecao
                  titulo="Retirar ingredientes"
                  subtitulo="Marque o que você não quer."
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
                className="mb-2 block text-base font-semibold text-[var(--client-text-primary)]"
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
                  className="block w-full resize-none overflow-y-auto bg-white text-sm text-[var(--client-text-primary)] outline-none placeholder:text-[var(--client-text-muted)]"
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
              <p role="status" className={`mb-2.5 flex items-center gap-1.5 text-[13px] font-semibold ${mostrarFalta ? "text-[var(--client-error)]" : "text-[var(--client-text-secondary)]"}`}>
                <TriangleAlert aria-hidden="true" size={15} className="shrink-0" /> Falta escolher: {grupoFaltando?.nome}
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
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--client-text-primary)] transition duration-150 active:scale-90 disabled:cursor-not-allowed disabled:text-[var(--client-disabled-text)]"
                >
                  <Minus aria-hidden="true" size={18} />
                </button>
                <span
                  className="w-7 text-center text-base font-semibold text-[var(--client-text-primary)]"
                  aria-live="polite"
                  aria-atomic="true"
                >
                  {quantidade}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantidade((q) => q + 1)}
                  aria-label="Aumentar quantidade"
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--client-text-primary)] transition duration-150 active:scale-90"
                >
                  <Plus aria-hidden="true" size={18} />
                </button>
              </div>
              {/* Adicionar (ação principal): idle, enviando, sucesso, erro e desabilitado */}
              <button
                type="button"
                onClick={confirmar}
                disabled={indisponivel || statusEnvio === "enviando"}
                aria-disabled={!podeAdicionar || undefined}
                className={`flex min-h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl px-4 py-2.5 text-base font-semibold text-white transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed ${
                  statusEnvio === "erro"
                    ? "bg-[var(--client-error)]"
                    : "btn-petroleo"
                } disabled:opacity-50`}
              >
                <span className="flex min-w-0 items-center gap-1.5 text-left leading-tight">
                  {statusEnvio === "enviando" && <Loader2 aria-hidden="true" size={18} className="animate-spin" />}
                  {statusEnvio === "sucesso" && <Check aria-hidden="true" size={18} />}
                  <span className="pp-cabe">{textoDoBotao(indisponivel, statusEnvio, podeAdicionar)}</span>
                </span>
                <span className="shrink-0 whitespace-nowrap">{formatCurrency(totalDoItem)}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
