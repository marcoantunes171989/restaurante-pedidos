import { formatCurrency } from "../../App";
import { useScrollLock } from "../../lib/scrollLock";
import { CkIconCheck, CkIconPin, CkIconCarteira, CkIconChat } from "../../components/cardapio/CkIcons.jsx";
import "../../styles/cardapio-premium.css";

// ════════════════════════════════════════════════════════════
//  Pedido confirmado (cardápio externo "Premium"). Mostra só o que o
//  pedido realmente tem: número, hora em que foi recebido, onde/como
//  será entregue, pagamento e total.
// ════════════════════════════════════════════════════════════
export default function CardapioPedidoConfirmado({ pedido, onAcompanhar, onVoltar }) {
  useScrollLock();
  const { nome, numero, hora, local, pagamento, total, nota, avisosWhatsapp } = pedido;
  return (
    <div className="cx cx-tela cx-tela--sobre">
      <div className="cx-tela-rolo">
        <div className="cx-ok-topo">
          <span className="cx-ok-selo"><CkIconCheck width={34} height={34} strokeWidth={2.4} /></span>
          <h1 className="cx-display cx-ok-titulo">Pedido recebido</h1>
          <p className="cx-ok-sub" role="status">{nome ? `Obrigado, ${nome}! ` : "Obrigado! "}Já avisamos a cozinha.</p>
        </div>
        <div className="cx-bv-corpo cx-ok-corpo">
          <div className="cx-card cx-ok-card">
            <div className="cx-row cx-ok-linha">
              {numero && <div><p className="cx-cap">PEDIDO</p><p className="cx-ok-num">Nº {numero}</p></div>}
              {hora && <div className="cx-ok-dir"><p className="cx-cap">RECEBIDO ÀS</p><p className="cx-ok-num">{hora}</p></div>}
            </div>
            <div className="cx-ck-fio" />
            {local && <div className="cx-ok-item"><CkIconPin width={20} height={20} /><p>{local}</p></div>}
            {pagamento && <div className="cx-ok-item"><CkIconCarteira width={20} height={20} /><p>{pagamento}</p></div>}
            <div className="cx-row cx-ok-total"><span>Total</span><span>{formatCurrency(total)}</span></div>
          </div>
          {avisosWhatsapp && (
            <div className="cx-card cx-ok-aviso" role="note">
              <CkIconChat width={20} height={20} style={{ flexShrink: 0 }} />
              <p>Você receberá as atualizações deste pedido pelo WhatsApp.</p>
            </div>
          )}
          {nota && <p className="cx-nota">{nota}</p>}
          <button type="button" className="cx-cta" onClick={onAcompanhar}>Acompanhar pedido</button>
          <button type="button" className="cx-ck-link cx-ok-voltar" onClick={onVoltar}>Voltar ao cardápio</button>
        </div>
      </div>
    </div>
  );
}
