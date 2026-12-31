import { AlertCircle, Check, Loader2, QrCode } from "lucide-react";

// ════════════════════════════════════════════════════════════
//  Peças visuais da tela de login. Só aparência (login.css); nenhuma
//  regra de login aqui.
// ════════════════════════════════════════════════════════════

/** Foto com a marca e uma frase: ao lado no computador, no alto no celular e no tablet. */
export function FotoDoLogin({ frase }) {
  return (
    <div className="lg-foto">
      <div className="lg-marca">
        <img src="/img/landing/selo.webp" alt="" width="44" height="44" />
        <span>PEDIDO <span>PRIME</span></span>
      </div>
      <p className="lg-frase">{frase}</p>
    </div>
  );
}

/** Caixa de marcar "lembrar", igual nas duas etapas. */
export function CaixaLembrar({ id, marcada, aoMudar, children }) {
  return (
    <label htmlFor={id} className="lg-lembrar">
      <input id={id} type="checkbox" checked={marcada} onChange={(evento) => aoMudar(evento.target.checked)} />
      {children}
    </label>
  );
}

/** Campo com ação opcional à direita e erro ligado por aria. */
export function CampoLogin({ id, label, topoDireita = null, direita = null, erro = "", valido = false, className = "", ...input }) {
  const caixa = ["lg-caixa", (direita || valido) && "lg-com-acao", erro ? "lg-erro" : valido && "lg-valido"].filter(Boolean).join(" ");
  return (
    <div>
      <div className="lg-topo">
        <label htmlFor={id}>{label}</label>
        {topoDireita}
      </div>
      <div className={caixa}>
        <input id={id} aria-invalid={erro ? "true" : "false"} aria-describedby={erro ? `${id}-erro` : undefined} className={className} {...input} />
        {direita}
        {!direita && valido && !erro && <Check size={20} aria-hidden="true" />}
      </div>
      {erro && <p id={`${id}-erro`} className="lg-nota lg-erro"><AlertCircle size={16} aria-hidden="true" /> {erro}</p>}
    </div>
  );
}

/** Botão principal; carregando = giro + texto, aria-busy. */
export function BotaoPrincipal({ carregando = false, textoCarregando = "Aguarde…", children }) {
  return (
    <button type="submit" disabled={carregando} aria-busy={carregando ? "true" : "false"} className="lg-bt lg-principal">
      {carregando ? <><Loader2 size={20} className="animate-spin" aria-hidden="true" /> {textoCarregando}</> : children}
    </button>
  );
}

/** Botão secundário (QR Code). */
export function BotaoQr({ children, ...props }) {
  return <button type="button" className="lg-bt" {...props}><QrCode size={20} aria-hidden="true" /> {children}</button>;
}
