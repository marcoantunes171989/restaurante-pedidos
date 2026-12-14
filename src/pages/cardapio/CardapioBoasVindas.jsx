import { useEffect, useRef, useState } from "react";
import { formatCurrency } from "../../App";
import { fallbackImage } from "../../lib/fallbackImage.js";
import CardapioProduto from "./CardapioProduto.jsx";
import { CkIconRelogio, CkIconSino, CkIconAjuda, CkIconLimpeza, CkIconSpinner } from "../../components/cardapio/CkIcons.jsx";
import "../../styles/cardapio-premium.css";

// ════════════════════════════════════════════════════════════
//  Tela de boas-vindas do cardápio externo "Premium" (QR da mesa /
//  link público): topo azul com logo, nome e status; cartão sobreposto
//  com o destaque da casa (carrossel automático + arraste por toque),
//  condições do pedido e as ações. Botão principal azul-marinho com
//  texto branco; o cobre é só acento.
// ════════════════════════════════════════════════════════════
export default function CardapioBoasVindas({
  loja, modoExterno, currentTable, lojaStatus, fechaHoje, produtos, catNomePorId,
  mesa, meusPedidos, chamando, chamar, msg,
  detalhe, gruposOpcoes, opcoes, addConfigurado, onFecharDetalhe,
  onAbrirCardapio, onAbrirProduto, onAcompanharPedido,
  condicoes = [], rodape = "",
}) {
  const [welcomeSlide, setWelcomeSlide] = useState(0);
  const welcomeTouchRef = useRef({ x: 0, y: 0 });

  const dispon = produtos.filter((p) => p.disponivel !== false);
  const ordenarDestaque = (a, b) => (Number(a.featuredOrder) || 0) - (Number(b.featuredOrder) || 0);
  const featured = dispon.filter((p) => p.isFeatured).sort(ordenarDestaque);
  const comBadge = dispon.filter((p) => p.badge && !featured.some((f) => f.id === p.id));
  const resto = dispon.filter((p) => !featured.some((f) => f.id === p.id) && !comBadge.some((f) => f.id === p.id));
  const destaques = [...featured, ...comBadge, ...resto].slice(0, 6);
  const nSlides = destaques.length;
  const slideAtual = nSlides ? ((welcomeSlide % nSlides) + nSlides) % nSlides : 0;
  const produtoAtivo = nSlides ? destaques[slideAtual] : null;
  const irSlide = (dir) => {
    if (nSlides <= 1) return;
    setWelcomeSlide((cur) => {
      const base = ((cur % nSlides) + nSlides) % nSlides;
      return (base + dir + nSlides) % nSlides;
    });
  };
  const descricao = (p) => String(p?.description || p?.category || catNomePorId[p?.categoriaId] || "").trim();
  const onTouchStart = (e) => {
    const t = e.changedTouches?.[0];
    if (!t) return;
    welcomeTouchRef.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e) => {
    const t = e.changedTouches?.[0];
    if (!t || nSlides <= 1) return;
    const dx = t.clientX - welcomeTouchRef.current.x;
    const dy = t.clientY - welcomeTouchRef.current.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    irSlide(dx < 0 ? 1 : -1);
  };

  // Carrossel automático — avança sozinho em loop a cada 4s; o módulo por
  // nSlides na renderização faz ele sempre voltar ao início.
  useEffect(() => {
    if (nSlides <= 1) return undefined;
    const iv = setInterval(() => setWelcomeSlide((cur) => cur + 1), 4000);
    return () => clearInterval(iv);
  }, [nSlides]);

  const textoHorario = lojaStatus === "aberto" ? `Aberto agora${fechaHoje ? ` · fecha às ${fechaHoje}` : ""}`
    : lojaStatus === "fechado" ? "Fechado no momento"
    : "Cardápio digital";
  const textoStatus = currentTable ? `${currentTable} · ${textoHorario}` : textoHorario;

  return (
    <div data-theme="light" className="tema-claro-area w-full max-w-full overflow-x-clip" style={{ minHeight: "100dvh" }}>
      <div className="cx cx-tela">
        <div className="cx-bv-topo">
          <div className="cx-bv-logo">
            {loja.logoUrl
              ? <img src={loja.logoUrl} alt={`Logo ${loja.nome}`} onError={(e) => { e.currentTarget.style.display = "none"; }} />
              : <span aria-hidden="true">{String(loja.prefixo || loja.nome || "").slice(0, 2)}</span>}
          </div>
          <h1 className="cx-display cx-bv-nome">{loja.nome}</h1>
          <p className="cx-bv-status">
            <span className={`cx-ponto ${lojaStatus === "aberto" ? "" : "cx-ponto--off"}`} aria-hidden="true" />
            {textoStatus}
          </p>
        </div>

        <div className="cx-bv-corpo">
          {/* Destaque da casa — um por vez, avança sozinho; arraste por toque troca. */}
          {produtoAtivo && (
            <section className="cx-card cx-bv-dest" aria-label="Destaques da casa" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
              <button type="button" className="cx-bv-dest-abrir" onClick={() => onAbrirProduto(produtoAtivo)} aria-label={`Ver ${produtoAtivo.name}`}>
                <img key={produtoAtivo.id} className="cx-bv-foto" src={produtoAtivo.imageUrl || fallbackImage} alt="" loading="eager" decoding="async"
                  onError={(e) => { if (e.currentTarget.src !== fallbackImage) e.currentTarget.src = fallbackImage; }} />
                <span className="cx-bv-dest-txt">
                  <span className="cx-cap" style={{ color: "var(--client-copper-text)" }}>DESTAQUE DA CASA</span>
                  <span className="cx-row" style={{ gap: 12 }}>
                    <span className="cx-bv-dest-nome">{produtoAtivo.name}</span>
                    <span className="cx-bv-dest-preco">{formatCurrency(produtoAtivo.price)}</span>
                  </span>
                  {descricao(produtoAtivo) && <span className="cx-bv-dest-desc">{descricao(produtoAtivo)}</span>}
                </span>
              </button>
              {nSlides > 1 ? (
                <div className="cx-bv-dots" role="tablist" aria-label="Destaques">
                  {destaques.map((p, i) => (
                    <button key={p.id} type="button" role="tab" aria-selected={i === slideAtual} aria-label={`Destaque ${i + 1}: ${p.name}`}
                      onClick={() => setWelcomeSlide(i)} className={`cx-bv-dot ${i === slideAtual ? "cx-on" : ""}`}><span /></button>
                  ))}
                </div>
              ) : <div className="cx-bv-sem-dots" />}
            </section>
          )}

          {condicoes.length > 0 && (
            <div className="cx-card cx-conds">
              {condicoes.map((c) => (
                <div key={c.curto}><p className="cx-cond-rot">{c.curto}</p><p className="cx-cond-val">{c.valor}</p></div>
              ))}
            </div>
          )}

          <button type="button" className="cx-cta" onClick={onAbrirCardapio}>{modoExterno ? "Ver cardápio e pedir" : "Ver cardápio"}</button>

          {meusPedidos.length > 0 && (
            <button type="button" className="cx-sec" onClick={onAcompanharPedido}>
              <CkIconRelogio width={18} height={18} /> Acompanhar meu pedido{meusPedidos.length > 1 ? ` (${meusPedidos.length})` : ""}
            </button>
          )}

          {/* Funções de mesa (QR): garçom, ajuda e limpeza. */}
          {!modoExterno && mesa && (
            <div className="cx-card cx-bv-mesa">
              <p>Precisa de algo?</p>
              <div className="cx-bv-mesa-acoes">
                {[["garcom", CkIconSino, "Chamar garçom", "Garçom"], ["ajuda", CkIconAjuda, "Pedir ajuda", "Ajuda"], ["limpeza", CkIconLimpeza, "Solicitar limpeza", "Limpeza"]].map(([t, Icone, aria, rotulo]) => {
                  const emAndamento = chamando === t;
                  return (
                    <button key={t} type="button" onClick={() => chamar(t, rotulo)} disabled={!!chamando} aria-busy={emAndamento} aria-label={aria} title={aria} className="cx-bv-mesa-btn">
                      {emAndamento ? <CkIconSpinner /> : <Icone width={20} height={20} />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {rodape && <p className="cx-nota" style={{ marginTop: 4 }}>{rodape}</p>}
        </div>

        {msg && (
          <div role={msg.t === "error" ? "alert" : "status"} aria-live={msg.t === "error" ? "assertive" : "polite"} className={`cx-toast ${msg.t === "error" ? "cx-erro" : ""}`}>{msg.m}</div>
        )}
      </div>
      {detalhe && <CardapioProduto key={detalhe.id} produto={detalhe} grupos={gruposOpcoes} opcoes={opcoes} onFechar={onFecharDetalhe} onAdicionar={addConfigurado} />}
    </div>
  );
}
