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

// Confirmação curta (remover item, limpar carrinho…). `perigo` deixa a ação
// principal em vermelho, para o que apaga algo.
export function CxDialogo({ titulo, children, rotuloCancelar, rotuloConfirmar, onCancelar, onConfirmar, perigo = false }) {
  return (
    <div className="cx cx-dlg-fundo" onClick={onCancelar}>
      <div className="cx-dlg" role="alertdialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <h2 className="cx-display cx-h2">{titulo}</h2>
        <div className="cx-dlg-txt">{children}</div>
        <div className="cx-dlg-acoes">
          <button type="button" className="cx-sec" onClick={onCancelar}>{rotuloCancelar}</button>
          <button type="button" className={`cx-cta ${perigo ? "cx-cta--erro" : ""}`} onClick={onConfirmar}>{rotuloConfirmar}</button>
        </div>
      </div>
    </div>
  );
}

// Rodapé fixo de ação (respeita a área segura do aparelho).
export function CxRodapeAcao({ children }) {
  return <div className="cx-rodape">{children}</div>;
}
