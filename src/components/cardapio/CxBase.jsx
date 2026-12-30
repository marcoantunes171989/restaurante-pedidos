import { CkIconAlerta, CkIconVoltar } from "./CkIcons.jsx";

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
      {onVoltar
        ? <button type="button" className="cx-cab-voltar" aria-label={rotuloVoltar} onClick={onVoltar}><CkIconVoltar /></button>
        : <span className="cx-cab-sem-voltar" />}
      <div style={{ minWidth: 0 }}>
        <p className="cx-cab-loja">{loja}</p>
        <h1 className="cx-display cx-cab-titulo">{titulo}</h1>
      </div>
    </header>
  );
}

// Confirmação curta (remover item, limpar carrinho…). `perigo` deixa a ação
// principal em vermelho, para o que apaga algo.
export function CxDialogo({ titulo, children, rotuloCancelar, rotuloConfirmar, onCancelar, onConfirmar, perigo = false, empilhado = false, fecharNoFundo = true }) {
  return (
    <div className="cx cx-dlg-fundo" onClick={fecharNoFundo ? onCancelar : undefined}>
      <div className="cx-dlg" role="alertdialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <h2 className="cx-display cx-h2">{titulo}</h2>
        <div className="cx-dlg-txt">{children}</div>
        <div className={`cx-dlg-acoes ${empilhado ? "cx-dlg-acoes--pilha" : ""}`}>
          <button type="button" className="cx-sec" onClick={onCancelar}>{rotuloCancelar}</button>
          <button type="button" className={`cx-cta ${perigo ? "cx-cta--erro" : ""}`} onClick={onConfirmar}>{rotuloConfirmar}</button>
        </div>
      </div>
    </div>
  );
}

// Tela inteira de aviso (empresa não encontrada, QR inválido…) ou de espera.
export function CxAvisoTela({ titulo, children, carregando = false }) {
  return (
    <div data-theme="light" className="tema-claro-area w-full max-w-full" style={{ minHeight: "100dvh" }}>
      <div className="cx cx-tela cx-aviso-tela" role={carregando ? "status" : "alert"}>
        <span className={`cx-aviso-tela-ico ${carregando ? "cx-gira" : ""}`} aria-hidden="true">{carregando ? null : <CkIconAlerta width={26} height={26} />}</span>
        <h1 className="cx-display cx-h2">{titulo}</h1>
        {children && <p>{children}</p>}
      </div>
    </div>
  );
}

// Rodapé fixo de ação (respeita a área segura do aparelho).
export function CxRodapeAcao({ children }) {
  return <div className="cx-rodape">{children}</div>;
}
