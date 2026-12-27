import { formatCurrency } from "../../App";
import { descricaoDoProduto } from "../../lib/descricaoDoProduto.js";
import { fotoDoProduto, imagemSemFoto } from "../../lib/fallbackImage.js";
import { CkIconCoracao, CkIconMais } from "../../components/cardapio/CkIcons.jsx";

// ════════════════════════════════════════════════════════════
//  Card de produto do cardápio externo "Premium".
//  Um único markup para os três tamanhos — quem muda o desenho é o CSS
//  (src/styles/cardapio-premium.css): celular = linha com foto à direita;
//  tablet = cartão com foto à esquerda; desktop = foto no topo e
//  "+ Adicionar" no pé. Ação de adicionar sempre em azul-marinho.
// ════════════════════════════════════════════════════════════
export default function CardapioProdutoCard({ item, promo, favorito, onAbrir, semAdicionar = false }) {
  const indisponivel = item.disponivel === false;
  const abrir = () => { if (!indisponivel) onAbrir(); };

  return (
    <article className={`cx-prod ${indisponivel ? "cx-off" : ""}`}>
      <div className="cx-prod-info">
        <button type="button" className="cx-prod-abrir" onClick={abrir} disabled={indisponivel}
          aria-label={indisponivel ? `${item.name} — indisponível` : `Ver ${item.name}`}>
          <h3 className="cx-prod-nome">
            {item.name}
            {favorito && !indisponivel && <span className="cx-prod-fav" role="img" aria-label="Favorito" title="Favorito"><CkIconCoracao width={13} height={13} /></span>}
          </h3>
          {descricaoDoProduto(item) && <p className="cx-prod-desc">{item.description}</p>}
        </button>
        <div className="cx-prod-pe">
          {promo ? (
            <span className="cx-prod-precos">
              <span className="cx-preco-de">{formatCurrency(promo.original)}</span>
              <span className="cx-prod-preco cx-promo">{formatCurrency(promo.preco)}</span>
              {promo.label && <span className="cx-selo">{promo.label}</span>}
            </span>
          ) : (
            <span className="cx-prod-preco">{formatCurrency(item.price)}</span>
          )}
          {!indisponivel && !semAdicionar && <button type="button" className="cx-prod-add-txt" onClick={abrir} aria-label={`Adicionar ${item.name}`}>+ Adicionar</button>}
        </div>
      </div>
      <div className="cx-prod-media">
        <div className="cx-prod-foto" onClick={abrir}>
          {indisponivel ? "Esgotado" : (
            <img src={fotoDoProduto(item.imageUrl)} alt="" loading="lazy" decoding="async"
              onError={(e) => { if (e.currentTarget.src !== imagemSemFoto) e.currentTarget.src = imagemSemFoto; }} />
          )}
        </div>
        {!indisponivel && !semAdicionar && <button type="button" className="cx-add" onClick={abrir} aria-label={`Adicionar ${item.name}`}><CkIconMais width={16} height={16} /></button>}
      </div>
    </article>
  );
}
