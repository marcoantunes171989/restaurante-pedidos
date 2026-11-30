import { useEffect, useRef, useState } from "react";
import { ProdutoModal, formatCurrency, fallbackImage } from "../../App";
import {
  CkIconMesa, CkIconLoja, CkIconRelogio, CkIconEstrela, CkIconRecibo,
  CkIconSacola, CkIconPanela, CkIconSino, CkIconAjuda, CkIconLimpeza, CkIconSpinner,
} from "../../components/cardapio/CkIcons.jsx";

// ════════════════════════════════════════════════════════════
//  Tela de boas-vindas do Cardápio Externo (QR da mesa / link
//  público) — layout reescrito: hero laranja sólido com espaço
//  próprio para a logomarca + dados cadastrais no topo, e um
//  cartão branco sobreposto com o carrossel de destaques (loop
//  automático, arraste por toque), status e CTA. Paleta/tipografia
//  seguem os tokens --client-* oficiais (identidade-visual,
//  tipografia-clean). Texto SEMPRE petróleo sobre laranja (nunca
//  branco — ver skill botao-laranja-degrade/identidade-visual).
// ════════════════════════════════════════════════════════════
export default function CardapioBoasVindas({
  loja, modoExterno, currentTable, lojaStatus, fechaHoje, produtos, catNomePorId,
  mesa, meusPedidos, chamando, chamar, msg,
  detalhe, gruposOpcoes, opcoes, addConfigurado, onFecharDetalhe,
  onAbrirCardapio, onAbrirProduto, onAcompanharPedido,
}) {
  const [welcomeSlide, setWelcomeSlide] = useState(0);
  const welcomeTouchRef = useRef({ x: 0, y: 0 });

  const partesNome = String(loja.nome || "").trim().split(/\s+/).filter(Boolean);
  const nomePrimario = partesNome[0] || loja.nome || "Estabelecimento";
  const nomeSecundario = partesNome.slice(1).join(" ");
  const nomeCompleto = nomeSecundario ? `${nomePrimario} ${nomeSecundario}` : nomePrimario;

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
  const descCurta = (p) => {
    const d = String(p?.description || p?.category || catNomePorId[p?.categoriaId] || "").trim();
    if (!d) return "Destaque da casa";
    return d.length > 64 ? `${d.slice(0, 62)}…` : d;
  };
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

  // Carrossel automático — avança sozinho em loop a cada 4s; pausa não é
  // necessária (é só destaque, não bloqueia nada) e respeita o módulo por
  // nSlides na renderização, então nunca "acaba" (sempre volta ao início).
  useEffect(() => {
    if (nSlides <= 1) return undefined;
    const iv = setInterval(() => setWelcomeSlide((cur) => cur + 1), 4000);
    return () => clearInterval(iv);
  }, [nSlides]);

  return (
    <div data-theme="light" className={`pp-mesa-welcome tema-claro-area relative flex h-[100dvh] max-h-[100dvh] w-full max-w-full flex-col overflow-x-clip bg-[var(--client-primary)] text-[var(--client-text-primary)] ${modoExterno ? "pp-welcome-ext" : ""}`}
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>

      {/* ── Hero laranja — dados cadastrais da loja no topo. A logomarca
          tem seu próprio espaço reservado, acima do nome. O fundo laranja
          ocupa toda a largura, mas o CONTEÚDO fica num miolo com largura
          máxima e margens iguais dos 2 lados (não estica em telas largas,
          nunca corta/sobrepõe em telas estreitas). */}
      <div className="mx-auto flex w-full max-w-[460px] shrink-0 flex-col items-center px-5 pb-7 pt-[clamp(0.75rem,2.6vh,1.25rem)] text-center">
        <div className="flex h-[clamp(52px,8vh,68px)] w-[clamp(52px,8vh,68px)] shrink-0 items-center justify-center rounded-[1.25rem] border-[3px] border-white bg-white shadow-[0_6px_18px_rgba(1,46,70,0.22)]">
          {loja.logoUrl ? (
            <img src={loja.logoUrl} alt={`Logo ${loja.nome}`} className="h-full w-full rounded-[0.9rem] object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />
          ) : (
            <span className="text-2xl font-bold text-[var(--client-info)]" aria-hidden="true">{(loja.prefixo || nomePrimario).slice(0, 2)}</span>
          )}
        </div>
        <h1 className="mt-2.5 max-w-full px-1 text-[clamp(1.15rem,3.6vh,1.6rem)] font-bold leading-tight tracking-tight text-[var(--client-info)] break-words">{nomeCompleto}</h1>
        <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--client-info)]/75">Cardápio digital</p>
      </div>

      {/* ── Cartão branco sobreposto — status, carrossel de destaques, CTA e
          atalhos. O fundo branco ocupa toda a largura; o conteúdo fica num
          miolo com largura máxima e margens iguais dos 2 lados. */}
      <div className="relative -mt-5 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-t-[28px] bg-white pb-4 pt-5 shadow-[0_-8px_24px_rgba(1,46,70,0.12)]">
      <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col px-4">
        {/* 1 coluna em telas bem estreitas (<360px) — evita truncar o texto
            dos chips; 2 colunas a partir de 360px, onde já cabem bem. */}
        <div className="grid w-full shrink-0 grid-cols-1 gap-2 min-[360px]:grid-cols-2">
          {currentTable ? (
            <div className="flex min-w-0 items-center gap-2 overflow-hidden rounded-2xl border border-[var(--client-border)] bg-[var(--client-surface-secondary)] px-2.5 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--client-primary)]"><CkIconMesa width={16} height={16} /></span>
              <span className="min-w-0 flex-1 overflow-hidden">
                <span className="block truncate text-[13px] font-bold text-[var(--client-info)]">{currentTable}</span>
                <span className="block truncate text-[10px] font-medium text-[var(--client-text-secondary)]">Sua comanda</span>
              </span>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-2 overflow-hidden rounded-2xl border border-[var(--client-border)] bg-[var(--client-surface-secondary)] px-2.5 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--client-primary)]"><CkIconLoja width={16} height={16} /></span>
              <span className="min-w-0 flex-1 overflow-hidden">
                <span className="block truncate text-[13px] font-bold text-[var(--client-info)]">Pedido online</span>
                <span className="block truncate text-[10px] font-medium text-[var(--client-text-secondary)]">Cardápio externo</span>
              </span>
            </div>
          )}
          <div className="flex min-w-0 items-center gap-2 overflow-hidden rounded-2xl border border-[var(--client-border)] bg-[var(--client-surface-secondary)] px-2.5 py-2.5">
            {lojaStatus === "aberto" ? (
              <>
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white">
                  {/* --client-offer (#5E8C31) já é o token oficial dessa cor — usar a
                      variável em vez de repetir o hex solto (padronizar-cores-pedido-prime). */}
                  <span className="absolute h-2 w-2 rounded-full bg-[var(--client-offer)]" aria-hidden="true" />
                  <span className="absolute h-2 w-2 animate-ping rounded-full bg-[var(--client-offer)]/50" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 overflow-hidden">
                  <span className="block truncate text-[13px] font-bold text-[var(--client-offer)]">Aberto agora</span>
                  <span className="block truncate text-[10px] font-medium text-[var(--client-text-secondary)]">{fechaHoje ? `Até ${fechaHoje}` : "Pronto para receber"}</span>
                </span>
              </>
            ) : lojaStatus === "fechado" ? (
              <>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--client-text-secondary)]"><CkIconRelogio width={15} height={15} /></span>
                <span className="min-w-0 flex-1 overflow-hidden">
                  <span className="block truncate text-[13px] font-bold text-[var(--client-text-secondary)]">Fechado agora</span>
                  <span className="block truncate text-[10px] font-medium text-[var(--client-text-secondary)]">Fora do horário</span>
                </span>
              </>
            ) : (
              <>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[var(--client-info)]"><CkIconRelogio width={15} height={15} /></span>
                <span className="min-w-0 flex-1 overflow-hidden">
                  <span className="block truncate text-[13px] font-bold text-[var(--client-info)]">Atendimento</span>
                  <span className="block truncate text-[10px] font-medium text-[var(--client-text-secondary)]">Consulte a equipe</span>
                </span>
              </>
            )}
          </div>
        </div>

        {/* ── Carrossel de destaques — um card por vez, avança sozinho em
            loop a cada 4s; arraste por toque troca manualmente. */}
        {produtoAtivo && (
          <section className="mt-3.5 min-w-0" aria-labelledby="pp-destaques-titulo" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <h2 id="pp-destaques-titulo" className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--client-info)]">
                <CkIconEstrela width={13} height={13} className="text-[var(--client-primary)]" /> Destaques da casa
              </h2>
              <span className="text-[10px] font-semibold text-[var(--client-text-muted)]">{slideAtual + 1} de {nSlides}</span>
            </div>
            <div
              role="button" tabIndex={0} onClick={() => onAbrirProduto(produtoAtivo)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onAbrirProduto(produtoAtivo); } }}
              aria-label={`Ver ${produtoAtivo.name}`}
              className="group relative flex w-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-[var(--client-border)] bg-white text-left shadow-[var(--client-shadow-sm)] transition active:scale-[0.98]"
            >
              <span className="relative block aspect-[16/10] w-full overflow-hidden bg-[var(--client-surface-secondary)]" style={{ backgroundImage: `url(${JSON.stringify(String(produtoAtivo.imageUrl || fallbackImage))})`, backgroundSize: "cover", backgroundPosition: "center" }}>
                <img key={produtoAtivo.id} src={produtoAtivo.imageUrl || fallbackImage} alt={produtoAtivo.name} loading="eager" decoding="async" fetchPriority="high"
                  onError={(e) => { if (e.currentTarget.src !== fallbackImage) { e.currentTarget.src = fallbackImage; const box = e.currentTarget.parentElement; if (box) box.style.backgroundImage = `url(${JSON.stringify(fallbackImage)})`; } }}
                  className="pp-img-fill block h-full w-full object-cover" />
                {produtoAtivo.badge && <span className="absolute left-2 top-2 rounded-full bg-[var(--client-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--client-info)] shadow-[var(--client-shadow-sm)]">{produtoAtivo.badge}</span>}
              </span>
              <div className="min-w-0 px-3 py-2.5">
                <p className="truncate text-[14px] font-bold leading-tight text-[var(--client-info)]">{produtoAtivo.name}</p>
                <p className="mt-0.5 line-clamp-1 text-[11px] leading-4 text-[var(--client-text-secondary)]">{descCurta(produtoAtivo)}</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="inline-flex min-w-0 items-center gap-1 truncate text-[9.5px] font-semibold text-[var(--client-text-muted)]"><CkIconRelogio width={10} height={10} className="shrink-0" /> {produtoAtivo.time || "Consulte o preparo"}</span>
                  <span className="shrink-0 text-[14px] font-bold text-[var(--client-info)]">{formatCurrency(produtoAtivo.price)}</span>
                </div>
              </div>
            </div>
            {nSlides > 1 && (
              <div className="mt-2 flex shrink-0 justify-center gap-1.5" role="tablist" aria-label="Destaques">
                {destaques.map((p, i) => (
                  <button key={p.id} type="button" role="tab" aria-selected={i === slideAtual} aria-label={`Destaque ${i + 1}: ${p.name}`}
                    onClick={() => setWelcomeSlide(i)}
                    className={`h-1.5 rounded-full transition-all ${i === slideAtual ? "w-4 bg-[var(--client-primary)]" : "w-1.5 bg-[var(--client-border)]"}`} />
                ))}
              </div>
            )}
          </section>
        )}

        {!modoExterno && (
          <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-[var(--client-border)] bg-[var(--client-surface-secondary)] px-3 py-2.5">
            <span className="shrink-0 text-xl" aria-hidden="true">👋</span>
            <p className="min-w-0 flex-1 text-[11px] leading-snug text-[var(--client-text-secondary)]">
              <b className="font-bold text-[var(--client-info)]">Olá! Seja bem-vindo!</b> Cardápio especial para você aproveitar cada momento.
            </p>
          </div>
        )}

        <button type="button" onClick={onAbrirCardapio}
          className="mt-3.5 flex w-full min-h-[54px] items-center gap-2 rounded-2xl btn-laranja px-3 text-[14px] font-bold leading-tight text-[var(--client-info)] shadow-[0_4px_14px_rgba(243,133,37,0.4)] transition active:scale-[0.98] min-[360px]:gap-3 min-[360px]:px-4 min-[360px]:text-[15px]">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/35 min-[360px]:h-9 min-[360px]:w-9"><CkIconRecibo width={16} height={16} /></span>
          <span className="min-w-0 flex-1 text-left">Ver cardápio completo</span>
          <span className="shrink-0 text-lg" aria-hidden="true">→</span>
        </button>

        {meusPedidos.length > 0 && (
          <button type="button" onClick={onAcompanharPedido}
            className="mt-2.5 inline-flex min-h-9 items-center justify-center gap-1.5 self-center rounded-full bg-[var(--client-primary-soft)] px-3.5 text-[12px] font-bold text-[var(--client-primary-hover)] transition active:scale-95">
            <CkIconRecibo width={13} height={13} /> Acompanhar pedido ({meusPedidos.length})
          </button>
        )}

        {modoExterno && (
          <div className="mt-3.5 grid grid-cols-3 gap-2">
            {[
              [CkIconSacola, "Ingredientes", "Selecionados"],
              [CkIconPanela, "Preparo", "Na hora"],
              [CkIconEstrela, "Qualidade", "Garantida"],
            ].map(([Icone, titulo, texto]) => (
              <div key={titulo} className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--client-border)] bg-[var(--client-surface-secondary)] px-1.5 py-2.5 text-center">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--client-primary-soft)] text-[var(--client-primary-hover)]"><Icone width={16} height={16} /></span>
                <span className="min-w-0 leading-tight">
                  <b className="block truncate text-[10px] font-bold text-[var(--client-info)]">{titulo}</b>
                  <span className="block truncate text-[9px] text-[var(--client-text-secondary)]">{texto}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        {!modoExterno && mesa && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl border border-[var(--client-border)] bg-[var(--client-surface-secondary)] px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--client-text-secondary)]">Precisa de algo?</p>
            <div className="flex gap-1.5">
              {[["garcom", CkIconSino, "Chamar garçom", "Garçom"], ["ajuda", CkIconAjuda, "Pedir ajuda", "Ajuda"], ["limpeza", CkIconLimpeza, "Solicitar limpeza", "Limpeza"]].map(([t, Icone, aria, rotulo]) => {
                const emAndamento = chamando === t;
                return (
                  <button key={t} type="button" onClick={() => chamar(t, rotulo)} disabled={!!chamando} aria-busy={emAndamento} aria-label={aria} title={aria}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--client-border)] bg-white text-[var(--client-info)] transition active:scale-90 disabled:opacity-60">
                    {emAndamento ? <CkIconSpinner /> : <Icone width={16} height={16} />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
      </div>

      {msg && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+0.5rem)] z-20 mx-auto w-full max-w-[420px] px-3.5">
          <div role={msg.t === "error" ? "alert" : "status"} aria-live={msg.t === "error" ? "assertive" : "polite"}
            className={`pointer-events-auto rounded-2xl border px-3 py-2 text-center text-xs font-semibold ${msg.t === "error" ? "border-[var(--client-error-border)] bg-[var(--client-error-soft)] text-[var(--client-error)]" : "border-[var(--client-success-border)] bg-[var(--client-success-soft)] text-[var(--client-success)]"}`}>
            {msg.m}
          </div>
        </div>
      )}
      {detalhe && <ProdutoModal produto={detalhe} grupos={gruposOpcoes} opcoes={opcoes} onFechar={onFecharDetalhe} onAdicionar={addConfigurado} />}
    </div>
  );
}
