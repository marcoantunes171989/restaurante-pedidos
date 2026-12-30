import { useEffect, useRef, useState } from "react";
import { formatCurrency } from "../../App";
import { fotoDoProduto, imagemSemFoto, temFoto } from "../../lib/fallbackImage.js";
import CardapioProduto from "./CardapioProduto.jsx";
import { CkIconRelogio, CkIconSino, CkIconAjuda, CkIconLimpeza, CkIconSpinner } from "../../components/cardapio/CkIcons.jsx";
import "../../styles/cardapio-premium.css";

const MAXIMO_DE_DESTAQUES = 6;
const ARRASTE_MINIMO = 40;
const TROCA_AUTOMATICA_MS = 4000;

// Ações de quem está na mesa (QR). "tipo" e "rotulo" vão para chamar().
const ACOES_DA_MESA = [
  { tipo: "garcom", rotulo: "Garçom", aria: "Chamar garçom", Icone: CkIconSino },
  { tipo: "ajuda", rotulo: "Ajuda", aria: "Pedir ajuda", Icone: CkIconAjuda },
  { tipo: "limpeza", rotulo: "Limpeza", aria: "Solicitar limpeza", Icone: CkIconLimpeza },
];

// Primeiro os marcados como destaque (na ordem definida), depois os com selo
// e por fim o resto do cardápio; só disponíveis.
function montarDestaques(produtos) {
  const aVenda = produtos.filter((p) => p.disponivel !== false);
  // A vitrine é a foto: produto sem foto só entra se nenhum tiver.
  const comFoto = aVenda.filter((p) => temFoto(p.imageUrl));
  const disponiveis = comFoto.length ? comFoto : aVenda;
  const marcados = disponiveis
    .filter((p) => p.isFeatured)
    .sort((a, b) => (Number(a.featuredOrder) || 0) - (Number(b.featuredOrder) || 0));
  const usados = new Set(marcados.map((p) => p.id));
  const comSelo = disponiveis.filter((p) => p.badge && !usados.has(p.id));
  comSelo.forEach((p) => usados.add(p.id));
  const demais = disponiveis.filter((p) => !usados.has(p.id));
  return [...marcados, ...comSelo, ...demais].slice(0, MAXIMO_DE_DESTAQUES);
}

// Posição dentro de 0..total-1, dando a volta nos dois sentidos.
const darAVolta = (posicao, total) => ((posicao % total) + total) % total;

// Carrossel em círculo: avança sozinho e aceita arraste horizontal.
function useCarrossel(total) {
  const [posicao, setPosicao] = useState(0);
  const inicioDoToque = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (total <= 1) return undefined;
    // A contagem só cresce; a volta ao começo acontece na leitura.
    const relogio = setInterval(() => setPosicao((n) => n + 1), TROCA_AUTOMATICA_MS);
    return () => clearInterval(relogio);
  }, [total]);

  const onTouchStart = (e) => {
    const dedo = e.changedTouches?.[0];
    if (dedo) inicioDoToque.current = { x: dedo.clientX, y: dedo.clientY };
  };

  const onTouchEnd = (e) => {
    const dedo = e.changedTouches?.[0];
    if (!dedo || total <= 1) return;
    const dx = dedo.clientX - inicioDoToque.current.x;
    const dy = dedo.clientY - inicioDoToque.current.y;
    // Toque curto ou rolagem vertical não troca o destaque.
    if (Math.abs(dx) < ARRASTE_MINIMO || Math.abs(dx) < Math.abs(dy)) return;
    const sentido = dx < 0 ? 1 : -1;
    setPosicao((n) => darAVolta(darAVolta(n, total) + sentido, total));
  };

  return {
    atual: total ? darAVolta(posicao, total) : 0,
    irPara: setPosicao,
    toque: { onTouchStart, onTouchEnd },
  };
}

function Pontinhos({ destaques, atual, onEscolher }) {
  return (
    <div className="cx-bv-dots" role="tablist" aria-label="Destaques">
      {destaques.map((p, i) => {
        const ligado = i === atual;
        return (
          <button key={p.id} type="button" role="tab" aria-selected={ligado} aria-label={`Destaque ${i + 1}: ${p.name}`}
            onClick={() => onEscolher(i)} className={`cx-bv-dot ${ligado ? "cx-on" : ""}`}><span /></button>
        );
      })}
    </div>
  );
}

function AcoesDaMesa({ chamando, chamar }) {
  return (
    <div className="cx-bv-mesa-acoes">
      {ACOES_DA_MESA.map(({ tipo, rotulo, aria, Icone }) => {
        const emAndamento = chamando === tipo;
        return (
          <button key={tipo} type="button" onClick={() => chamar(tipo, rotulo)} disabled={!!chamando} aria-busy={emAndamento} aria-label={aria} title={aria} className="cx-bv-mesa-btn">
            {emAndamento ? <CkIconSpinner /> : <Icone width={20} height={20} />}
          </button>
        );
      })}
    </div>
  );
}

// ════════════════════════════════════════════════════════════
//  Tela de boas-vindas do cardápio externo "Premium" (QR da mesa /
//  link público): topo azul com logo, nome e status; cartão sobreposto
//  com o destaque da casa (carrossel automático + arraste por toque),
//  condições do pedido e as ações. Botão principal azul-marinho com
//  texto branco; o cobre é só acento.
// ════════════════════════════════════════════════════════════
export default function CardapioBoasVindas({
  loja, modoExterno, currentTable, lojaStatus, fechaHoje, produtos, catNomePorId, promoDoProduto = () => null,
  mesa, meusPedidos, chamando, chamar, msg,
  detalhe, gruposOpcoes, opcoes, addConfigurado, onFecharDetalhe,
  onAbrirCardapio, onAbrirProduto, onAcompanharPedido,
  condicoes = [], rodape = "",
}) {
  const destaques = montarDestaques(produtos);
  const nSlides = destaques.length;
  const { atual, irPara, toque } = useCarrossel(nSlides);
  const produtoAtivo = nSlides ? destaques[atual] : null;
  const promocao = produtoAtivo ? promoDoProduto(produtoAtivo) : null; // o mesmo preço da lista
  const descricao = (p) => String(p?.description || p?.category || catNomePorId[p?.categoriaId] || "").trim();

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
            <section className="cx-card cx-bv-dest" aria-label="Destaques da casa" {...toque}>
              <button type="button" className="cx-bv-dest-abrir" onClick={() => onAbrirProduto(produtoAtivo, promocao)} aria-label={`Ver ${produtoAtivo.name}${promocao ? `, de ${formatCurrency(promocao.original)} por ${formatCurrency(promocao.preco)}` : ""}`}>
                <img key={produtoAtivo.id} className="cx-bv-foto" src={fotoDoProduto(produtoAtivo.imageUrl)} alt="" loading="eager" decoding="async"
                  onError={(e) => { if (e.currentTarget.src !== imagemSemFoto) e.currentTarget.src = imagemSemFoto; }} />
                <span className="cx-bv-dest-txt">
                  <span className="cx-cap" style={{ color: "var(--client-copper-text)" }}>DESTAQUE DA CASA</span>
                  <span className="cx-row" style={{ gap: 12 }}>
                    <span className="cx-bv-dest-nome">{produtoAtivo.name}</span>
                    <span className="cx-bv-dest-preco">
                      {promocao && <span className="cx-preco-de">{formatCurrency(promocao.original)}</span>}
                      {formatCurrency(promocao ? promocao.preco : produtoAtivo.price)}
                    </span>
                  </span>
                  {descricao(produtoAtivo) && <span className="cx-bv-dest-desc">{descricao(produtoAtivo)}</span>}
                </span>
              </button>
              {nSlides > 1
                ? <Pontinhos destaques={destaques} atual={atual} onEscolher={irPara} />
                : <div className="cx-bv-sem-dots" />}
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
              <AcoesDaMesa chamando={chamando} chamar={chamar} />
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
