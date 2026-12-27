import { useEffect, useRef, useState } from "react";
import { formatCurrency } from "../../App";
import { descricaoDoProduto, ingredientesRetiraveis } from "../../lib/descricaoDoProduto.js";
import { fotoDoProduto, imagemSemFoto } from "../../lib/fallbackImage.js";
import { useScrollLock } from "../../lib/scrollLock";
import { CkIconFechar, CkIconCoracao, CkIconRelogio, CkIconCheck, CkIconMais, CkIconMenos, CkIconAlerta, CkIconSpinner } from "../../components/cardapio/CkIcons.jsx";
import "../../styles/cardapio-premium.css";

// ════════════════════════════════════════════════════════════
//  Detalhe do produto no cardápio externo "Premium".
//  Só a apresentação é nova: as regras (grupos de opções, adicionais,
//  ingredientes removidos, favorito no aparelho) e o item entregue a
//  `onAdicionar` são os mesmos do ProdutoModal de src/App.jsx, que
//  continua em uso no tablet do salão. Mudou a regra lá? Mude aqui.
// ════════════════════════════════════════════════════════════
export default function CardapioProduto({ produto, onFechar, onAdicionar, grupos = [], opcoes = [] }) {
  useScrollLock();
  const [quantidade, setQuantidade] = useState(1);
  const [selecionados, setSelecionados] = useState([...(produto.ingredients || [])]);
  const [removidos, setRemovidos] = useState([]);
  const [extras, setExtras] = useState([]);
  const [observacao, setObservacao] = useState("");
  const [escolhas, setEscolhas] = useState({}); // { [grupoId]: [opcaoId, ...] }
  const indisponivel = (produto.disponivelHoje ?? produto.disponivel) === false;

  // Favorito: guardado no aparelho, por loja (mesma chave do ProdutoModal).
  const FAV_KEY = `pedidoPrime:favoritos:${produto.lojaId || produto.empresaId || "geral"}`;
  const lerFavoritos = () => { try { return new Set(JSON.parse(localStorage.getItem(FAV_KEY) || "[]")); } catch { return new Set(); } };
  const [favorito, setFavorito] = useState(() => lerFavoritos().has(produto.id));
  const [avisoFav, setAvisoFav] = useState("");
  useEffect(() => { if (!avisoFav) return; const t = setTimeout(() => setAvisoFav(""), 2000); return () => clearTimeout(t); }, [avisoFav]);
  function alternarFavorito() {
    const set = lerFavoritos();
    const novo = !favorito;
    if (novo) set.add(produto.id); else set.delete(produto.id);
    try { localStorage.setItem(FAV_KEY, JSON.stringify([...set])); } catch { /* favorito é conveniência local */ }
    setFavorito(novo);
    setAvisoFav(novo ? "Produto adicionado aos favoritos" : "Produto removido dos favoritos");
  }

  const [imgSrc, setImgSrc] = useState(fotoDoProduto(produto.imageUrl));

  const adicionais = (produto.adicionais || []).filter((a) => a && a.nome);
  const extrasTotal = adicionais.filter((a) => extras.includes(a.nome)).reduce((s, a) => s + (Number(a.preco) || 0), 0);

  const gruposProduto = (grupos || []).filter((g) => g.produtoId === produto.id && g.ativo !== false).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const opcoesDoGrupo = (gid) => (opcoes || []).filter((o) => o.grupoId === gid && o.ativo !== false).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  function alternarOpcao(g, opcaoId) {
    setEscolhas((cur) => {
      const atual = cur[g.id] || [];
      const max = g.maxSelect ?? 1;
      let prox;
      if (atual.includes(opcaoId)) prox = atual.filter((x) => x !== opcaoId);
      else if (max <= 1) prox = [opcaoId];
      else if (atual.length >= max) prox = [...atual.slice(1), opcaoId];
      else prox = [...atual, opcaoId];
      return { ...cur, [g.id]: prox };
    });
  }
  const opcoesTotal = gruposProduto.reduce((s, g) => s + (escolhas[g.id] || []).reduce((x, oid) => { const o = opcoesDoGrupo(g.id).find((op) => op.id === oid); return x + (o?.precoDelta || 0); }, 0), 0);
  const grupoFaltando = gruposProduto.find((g) => g.obrigatorio && (escolhas[g.id] || []).length < (g.minSelect || 1));
  const podeAdicionar = !grupoFaltando && !indisponivel;

  function alternarIngrediente(ing) {
    if (selecionados.includes(ing)) {
      setSelecionados((s) => s.filter((x) => x !== ing));
      setRemovidos((r) => [...r, ing]);
    } else {
      setRemovidos((r) => r.filter((x) => x !== ing));
      setSelecionados((s) => [...s, ing]);
    }
  }
  const alternarExtra = (nome) => setExtras((e) => (e.includes(nome) ? e.filter((x) => x !== nome) : [...e, nome]));

  // idle → enviando → sucesso | erro. A trava síncrona evita toque duplo.
  const [statusEnvio, setStatusEnvio] = useState("idle");
  const enviandoRef = useRef(false);
  const timeoutRef = useRef(null);
  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  // Falta uma escolha obrigatória: em vez de um botão morto, leva até ela.
  const [mostrarFalta, setMostrarFalta] = useState(false);
  function confirmar() {
    if (grupoFaltando && !indisponivel) {
      setMostrarFalta(true);
      document.getElementById(`cx-grupo-${grupoFaltando.id}`)?.scrollIntoView?.({ behavior: "smooth", block: "center" });
      return;
    }
    if (!podeAdicionar || enviandoRef.current) return;
    enviandoRef.current = true;
    setStatusEnvio("enviando");
    const selectedOptions = gruposProduto.flatMap((g) => (escolhas[g.id] || []).map((oid) => { const o = opcoesDoGrupo(g.id).find((op) => op.id === oid); return { grupo: g.nome, nome: o?.nome || "", preco: o?.precoDelta || 0, optionId: oid, grupoId: g.id }; }));
    const payload = {
      ...produto,
      price: produto.price + extrasTotal + opcoesTotal,
      quantity: quantidade,
      selectedIngredients: selecionados,
      removedIngredients: removidos,
      extraIngredients: extras,
      selectedOptions,
      extraIngredientInput: "",
      observation: observacao,
    };
    timeoutRef.current = setTimeout(() => {
      try {
        onAdicionar(payload);
        setStatusEnvio("sucesso");
      } catch (e) {
        console.error("Erro ao adicionar produto ao carrinho:", e);
        enviandoRef.current = false;
        setStatusEnvio("erro");
      }
    }, 350);
  }

  const totalItem = (produto.price + extrasTotal + opcoesTotal) * quantidade;
  const rotuloBotao = indisponivel ? "Indisponível"
    : statusEnvio === "enviando" ? "Adicionando…"
    : statusEnvio === "sucesso" ? "Adicionado"
    : statusEnvio === "erro" ? "Tentar novamente"
    : grupoFaltando ? "Escolher opção"
    : "Adicionar";

  const marca = (tipo, ligado) => (tipo === "rd"
    ? <span className={`cx-rd ${ligado ? "cx-s" : ""}`} />
    : <span className={`cx-ck ${ligado ? "cx-s" : ""}`}>{ligado && <CkIconCheck width={12} height={12} strokeWidth={3.5} />}</span>);

  return (
    <div className="cx cx-pm-fundo" onClick={onFechar}>
      <div className="cx-pm" role="dialog" aria-modal="true" aria-labelledby="cx-pm-titulo" onClick={(e) => e.stopPropagation()}>
        <div className="cx-pm-rolo">
          <div className="cx-pm-media">
            <img className="cx-pm-foto" src={imgSrc} alt={produto.name} decoding="async"
              onError={() => { if (imgSrc !== imagemSemFoto) setImgSrc(imagemSemFoto); }} />
            <button type="button" className="cx-pm-btn cx-pm-btn--fechar" aria-label="Fechar" onClick={onFechar}><CkIconFechar width={20} height={20} /></button>
            <button type="button" className={`cx-pm-btn cx-pm-btn--fav ${favorito ? "cx-on" : ""}`} aria-pressed={favorito}
              aria-label={favorito ? "Remover dos favoritos" : "Adicionar aos favoritos"} onClick={alternarFavorito}>
              <CkIconCoracao width={20} height={20} fill={favorito ? "currentColor" : "none"} />
            </button>
            {avisoFav && <p className="cx-pm-aviso-fav" role="status">{avisoFav}</p>}
          </div>

          <div className="cx-pm-info">
            <h1 id="cx-pm-titulo" className="cx-display cx-pm-nome">{produto.name}</h1>
            {descricaoDoProduto(produto) && <p className="cx-pm-desc">{produto.description}</p>}
            <div className="cx-row cx-pm-linha">
              <span className="cx-pm-preco">{formatCurrency(produto.price)}</span>
              {indisponivel
                ? <span className="cx-pm-tempo">Indisponível no momento</span>
                : produto.time && <span className="cx-pm-tempo"><CkIconRelogio width={15} height={15} /> {produto.time}</span>}
            </div>
          </div>

          <div className="cx-pm-corpo">
            {gruposProduto.map((g) => {
              const sel = escolhas[g.id] || [];
              const max = g.maxSelect ?? 1;
              const unico = max <= 1;
              const lista = opcoesDoGrupo(g.id);
              return (
                <section key={g.id} id={`cx-grupo-${g.id}`} className="cx-pm-sec" role={unico ? "radiogroup" : "group"} aria-label={g.nome}>
                  <div className="cx-row cx-pm-sec-cab">
                    <h2 className="cx-display cx-pm-sec-titulo">{g.nome}</h2>
                    {g.obrigatorio
                      ? <span className="cx-selo">Obrigatório</span>
                      : <span className="cx-pm-sec-nota">{unico ? "Opcional" : `Opcional · até ${max}`}</span>}
                  </div>
                  {g.obrigatorio && <p className="cx-pm-sec-ajuda">{unico ? "Escolha 1 opção" : `Escolha até ${max} opções`}</p>}
                  {lista.map((o) => {
                    const ligado = sel.includes(o.id);
                    return (
                      <button key={o.id} type="button" role={unico ? "radio" : "checkbox"} aria-checked={ligado}
                        className={`cx-opt ${ligado ? "cx-on" : ""}`} onClick={() => alternarOpcao(g, o.id)}>
                        {marca(unico ? "rd" : "ck", ligado)}
                        <span className="cx-opt-txt">{o.nome}</span>
                        {o.precoDelta !== 0 && o.precoDelta != null && <span className="cx-opt-preco">{o.precoDelta > 0 ? `+ ${formatCurrency(o.precoDelta)}` : formatCurrency(o.precoDelta)}</span>}
                      </button>
                    );
                  })}
                  {lista.length === 0 && <p className="cx-pm-sec-ajuda">Sem opções cadastradas.</p>}
                </section>
              );
            })}

            {adicionais.length > 0 && (
              <section className="cx-pm-sec" role="group" aria-label="Adicionais">
                <div className="cx-row cx-pm-sec-cab">
                  <h2 className="cx-display cx-pm-sec-titulo">Adicionais</h2>
                  <span className="cx-pm-sec-nota">Opcional</span>
                </div>
                {adicionais.map((a) => {
                  const ligado = extras.includes(a.nome);
                  const preco = Number(a.preco) || 0;
                  return (
                    <button key={a.nome} type="button" role="checkbox" aria-checked={ligado} className={`cx-opt ${ligado ? "cx-on" : ""}`} onClick={() => alternarExtra(a.nome)}>
                      {marca("ck", ligado)}
                      <span className="cx-opt-txt">{a.nome}</span>
                      {preco > 0 && <span className="cx-opt-preco">+ {formatCurrency(preco)}</span>}
                    </button>
                  );
                })}
              </section>
            )}

            {ingredientesRetiraveis(produto).length > 0 && (
              <section className="cx-pm-sec" role="group" aria-label="Retirar ingredientes">
                <h2 className="cx-display cx-pm-sec-titulo">Retirar ingredientes</h2>
                {produto.ingredients.map((ing) => {
                  const ligado = removidos.includes(ing);
                  return (
                    <button key={ing} type="button" role="checkbox" aria-checked={ligado} className={`cx-opt ${ligado ? "cx-on" : ""}`} onClick={() => alternarIngrediente(ing)}>
                      {marca("ck", ligado)}
                      <span className="cx-opt-txt">Sem {ing}</span>
                    </button>
                  );
                })}
              </section>
            )}

            <label className="cx-lbl">Observações
              <textarea className="cx-in" value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: cortar ao meio" />
            </label>
          </div>
        </div>

        <div className="cx-rodape cx-pm-rodape">
          {grupoFaltando && !indisponivel && (
            <p className={`cx-pm-falta ${mostrarFalta ? "cx-on" : ""}`} role="status">{mostrarFalta && <CkIconAlerta width={16} height={16} />} Falta escolher: {grupoFaltando.nome}</p>
          )}
          <div className="cx-pm-acoes">
            <div className="cx-pm-qtd">
              <button type="button" aria-label="Diminuir quantidade" disabled={quantidade <= 1} onClick={() => setQuantidade((q) => Math.max(1, q - 1))}><CkIconMenos width={18} height={18} /></button>
              <span aria-live="polite" aria-atomic="true">{quantidade}</span>
              <button type="button" aria-label="Aumentar quantidade" onClick={() => setQuantidade((q) => q + 1)}><CkIconMais width={18} height={18} /></button>
            </div>
            <button type="button" className={`cx-cta cx-cta--valor ${statusEnvio === "erro" ? "cx-cta--erro" : ""}`} disabled={indisponivel || statusEnvio === "enviando"} aria-disabled={!podeAdicionar || undefined} onClick={confirmar}>
              <span className="cx-pm-cta-txt">{statusEnvio === "enviando" && <CkIconSpinner />}{statusEnvio === "sucesso" && <CkIconCheck />}{rotuloBotao}</span>
              <span className="cx-cta-valor">{formatCurrency(totalItem)}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
