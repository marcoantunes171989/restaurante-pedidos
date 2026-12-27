import { useState } from "react";
import { formatCurrency } from "../../App";
import { fotoDoProduto, imagemSemFoto } from "../../lib/fallbackImage.js";
import { resumoDoItem } from "../../lib/resumoDoItem";
import { useScrollLock } from "../../lib/scrollLock";
import { CxCabecalhoInterno } from "../../components/cardapio/CxBase.jsx";
import { CkIconMais, CkIconMenos, CkIconPresente, CkIconCadeado } from "../../components/cardapio/CkIcons.jsx";
import "../../styles/cardapio-premium.css";

function FotoItem({ item }) {
  const [src, setSrc] = useState(fotoDoProduto(item.imageUrl));
  return <img className="cx-cart-foto" src={src} alt="" loading="lazy" onError={() => { if (src !== imagemSemFoto) setSrc(imagemSemFoto); }} />;
}

// ════════════════════════════════════════════════════════════
//  Carrinho do cardápio externo "Premium". Só apresentação: quem
//  altera quantidade, remove e calcula valores é o CardapioPublico.
// ════════════════════════════════════════════════════════════
export default function CardapioCarrinho({
  loja, cart, onVoltar, onAlterarQtd, onLimpar, onContinuar,
  subtotal, economia = 0, taxaServico = 0, rotuloTaxaServico = "Taxa de serviço", notaTaxaServico = "", taxaEntrega = 0, total,
  pontos = 0, minimo = 0, minimoFalta = 0, bloqueado = false, sugestoes = [], onAdicionarSugestao,
}) {
  useScrollLock();
  const vazio = cart.length === 0;
  return (
    <div className="cx cx-tela cx-tela--sobre">
      <CxCabecalhoInterno loja={loja.nome} titulo="Seu carrinho" onVoltar={onVoltar} rotuloVoltar="Voltar ao cardápio" />
      <div className="cx-tela-rolo">
        <div className="cx-corpo">
          {bloqueado && (
            <div className="cx-aviso cx-aviso--bloco" role="status">
              <CkIconCadeado width={22} height={22} style={{ flexShrink: 0 }} />
              <div><b>Fechado no momento</b>Os pedidos ficam indisponíveis fora do horário de atendimento.</div>
            </div>
          )}

          {vazio ? (
            <div className="cx-card cx-cart-vazio">
              <p>Seu carrinho está vazio.</p>
              <button type="button" className="cx-sec" onClick={onVoltar}>Voltar ao cardápio</button>
            </div>
          ) : (
            <>
              <div className="cx-card cx-cart-itens">
                {cart.map((i) => (
                  <div key={i._uid} className="cx-cart-item">
                    <FotoItem item={i} />
                    <div className="cx-cart-info">
                      <p className="cx-cart-nome">{i.name}</p>
                      {resumoDoItem(i, "") && <p className="cx-cart-det">{resumoDoItem(i, "")}</p>}
                      <div className="cx-row">
                        <span className="cx-cart-preco">{formatCurrency(i.price * i.quantity)}</span>
                        <div className="cx-cart-qtd">
                          <button type="button" aria-label={i.quantity <= 1 ? `Remover ${i.name}` : `Diminuir ${i.name}`} onClick={() => onAlterarQtd(i, -1)}><CkIconMenos width={16} height={16} /></button>
                          <span>{i.quantity}</span>
                          <button type="button" aria-label={`Aumentar ${i.name}`} disabled={!!i.comboId} onClick={() => onAlterarQtd(i, 1)}><CkIconMais width={16} height={16} strokeWidth={2.5} /></button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
                <div className="cx-row cx-cart-pe">
                  <button type="button" className="cx-cart-mais" onClick={onVoltar}><CkIconMais width={16} height={16} strokeWidth={2.5} /> Adicionar mais itens</button>
                  <button type="button" className="cx-cart-limpar" onClick={onLimpar}>Limpar</button>
                </div>
              </div>

              {sugestoes.length > 0 && onAdicionarSugestao && (
                <section className="cx-card cx-cart-sug" aria-label="Peça também">
                  <h2 className="cx-display cx-h2 cx-h2--menor">Peça também</h2>
                  <div className="cx-cart-sug-lista">
                    {sugestoes.map((s) => (
                      <div key={s.id} className="cx-cart-sug-item">
                        <p>{s.name}</p>
                        <div className="cx-row">
                          <span>{formatCurrency(s.price)}</span>
                          <button type="button" aria-label={`Adicionar ${s.name}`} onClick={() => onAdicionarSugestao(s)}><CkIconMais width={14} height={14} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {pontos > 0 && (
                <div className="cx-card cx-cart-pontos">
                  <CkIconPresente width={20} height={20} style={{ flexShrink: 0 }} />
                  <p>Você ganha <b>{pontos.toLocaleString("pt-BR")} pontos</b> com este pedido.</p>
                </div>
              )}

              <div className="cx-card">
                <div className="cx-totais">
                  <div><span>Subtotal</span><span>{formatCurrency(subtotal + economia)}</span></div>
                  {economia > 0 && <div><span>Desconto</span><span>-{formatCurrency(economia)}</span></div>}
                  {taxaServico > 0 && <div><span>{rotuloTaxaServico}</span><span>{formatCurrency(taxaServico)}</span></div>}
                  {taxaEntrega > 0 && <div><span>Taxa de entrega</span><span>{formatCurrency(taxaEntrega)}</span></div>}
                  <div className="cx-total"><span>Total</span><span>{formatCurrency(total)}</span></div>
                </div>
                {notaTaxaServico && <p className="cx-ck-ajuda cx-cart-nota-taxa">{notaTaxaServico}</p>}
              </div>
            </>
          )}
        </div>
      </div>

      {!vazio && (
        <div className="cx-rodape">
          {minimo > 0 && (
            <p className={`cx-nota ${minimoFalta > 0 ? "cx-nota--alerta" : ""}`}>
              {minimoFalta > 0 ? `Pedido mínimo de ${formatCurrency(minimo)} — faltam ${formatCurrency(minimoFalta)}.` : `Pedido mínimo de ${formatCurrency(minimo)} atingido.`}
            </p>
          )}
          <button type="button" className="cx-cta" disabled={bloqueado} onClick={onContinuar}>{bloqueado ? "Pedido indisponível no momento" : "Continuar"}</button>
        </div>
      )}
    </div>
  );
}
