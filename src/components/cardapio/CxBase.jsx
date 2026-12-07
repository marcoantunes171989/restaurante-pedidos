import { CkIconVoltar } from "./CkIcons.jsx";

// ════════════════════════════════════════════════════════════
//  Componentes-base do cardápio externo "Premium" (escopo .cx).
//  Só apresentação: medidas e cores ficam em
//  src/styles/cardapio-premium.css, alimentadas pelos tokens --client-*.
// ════════════════════════════════════════════════════════════

// Botão principal: azul-marinho com texto branco. Com `valor`, o valor fica à direita.
export function CxBotaoPrincipal({ children, valor, className = "", type = "button", ...resto }) {
  return (
    <button type={type} className={`cx-cta ${valor != null ? "cx-cta--valor" : ""} ${className}`} {...resto}>
      <span>{children}</span>
      {valor != null && <span className="cx-cta-valor">{valor}</span>}
    </button>
  );
}

export function CxBotaoSecundario({ children, className = "", type = "button", ...resto }) {
  return <button type={type} className={`cx-sec ${className}`} {...resto}>{children}</button>;
}

// Cabeçalho interno das telas (carrinho, checkout, acompanhamento…).
export function CxCabecalhoInterno({ loja, titulo, onVoltar, rotuloVoltar = "Voltar" }) {
  return (
    <header className="cx-cab">
      <button type="button" className="cx-cab-voltar" aria-label={rotuloVoltar} onClick={onVoltar}><CkIconVoltar /></button>
      <div style={{ minWidth: 0 }}>
        <p className="cx-cab-loja">{loja}</p>
        <h1 className="cx-display cx-cab-titulo">{titulo}</h1>
      </div>
    </header>
  );
}

// Rodapé fixo de ação (respeita a área segura do aparelho).
export function CxRodapeAcao({ children }) {
  return <div className="cx-rodape">{children}</div>;
}
