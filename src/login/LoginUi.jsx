import { ArrowRight, AlertCircle, Check, Loader2, QrCode } from "lucide-react";

// ════════════════════════════════════════════════════════════
//  Peças visuais da tela de login, visual limpo: petróleo #012E46
//  (ação/títulos/links), cinzas neutros e Inter. Só aparência — nenhuma
//  regra de login aqui.
// ════════════════════════════════════════════════════════════

/** Título da etapa e uma frase curta dizendo o que fazer. */
export function CabecalhoEtapa({ titulo, subtitulo = "" }) {
  return (
    <div className="mb-6 text-center">
      <h1 className="text-[clamp(1.6rem,1.2rem+0.8vw,1.85rem)] font-semibold leading-[1.12] tracking-[-0.03em] text-[#012E46]">{titulo}</h1>
      {subtitulo && <p className="mt-2 text-[13px] leading-5 text-[#5B6B7C]">{subtitulo}</p>}
    </div>
  );
}

/** Caixa de marcar "lembrar", igual nas duas etapas. */
export function CaixaLembrar({ id, marcada, aoMudar, children }) {
  return (
    <label htmlFor={id} className="flex min-h-[40px] cursor-pointer select-none items-center gap-3 text-[13px] font-medium text-[#3D4B5A]">
      <input
        id={id}
        type="checkbox"
        checked={marcada}
        onChange={(evento) => aoMudar(evento.target.checked)}
        className="h-[18px] w-[18px] shrink-0 rounded accent-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]"
      />
      {children}
    </label>
  );
}

const CAMPO_BASE = "box-border h-[52px] w-full rounded-[14px] border-[1.5px] bg-white pl-11 text-[13px] font-medium text-[#012E46] caret-[#012E46] outline-none transition placeholder:font-normal placeholder:tracking-normal placeholder:text-[#8A97A6]";
const CAMPO_OK = "border-[#D9DEE5] hover:border-[#C3CAD3] focus:border-[#012E46] focus:shadow-[0_0_0_4px_rgba(1,46,70,0.08)]";
const CAMPO_ERRO = "border-[var(--login-error)] bg-[#FFF7F3] focus:shadow-[0_0_0_4px_rgba(180,35,77,0.10)]";
const CAMPO_VALIDO = "border-[#2F9E52] focus:shadow-[0_0_0_4px_rgba(47,158,82,0.10)]";

/** Campo com ícone à esquerda, ação opcional à direita, erro e ajuda ligados por aria. */
export function CampoLogin({ id, label, topoDireita = null, Icone, direita = null, erro = "", valido = false, mensagemValida = "", ajuda = "", className = "", ...input }) {
  const descrito = erro ? `${id}-erro` : (valido && mensagemValida ? `${id}-ok` : (ajuda ? `${id}-ajuda` : undefined));
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-semibold text-[#012E46]">{label}</label>
        {topoDireita}
      </div>
      <div className="relative">
        {Icone && <Icone className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#8A97A6]" aria-hidden="true" />}
        <input
          id={id}
          aria-invalid={erro ? "true" : "false"}
          aria-describedby={descrito}
          className={`${CAMPO_BASE} ${direita || valido ? "pr-12" : "pr-4"} ${erro ? CAMPO_ERRO : valido ? CAMPO_VALIDO : CAMPO_OK} ${className}`}
          {...input}
        />
        {direita}
        {!direita && valido && <Check className="pointer-events-none absolute right-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#2F9E52]" aria-hidden="true" />}
      </div>
      {erro ? (
        <p id={`${id}-erro`} className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-[var(--login-error)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {erro}
        </p>
      ) : valido && mensagemValida ? (
        <p id={`${id}-ok`} className="mt-2 text-[12px] font-medium text-[#1F7A3D]">{mensagemValida}</p>
      ) : ajuda ? (
        <p id={`${id}-ajuda`} className="mt-2 text-[12px] leading-5 text-[#6B7A8B]">{ajuda}</p>
      ) : null}
    </div>
  );
}

/** Botão principal petróleo com seta; carregando = spinner + texto, aria-busy. */
export function BotaoPrincipal({ carregando = false, textoCarregando = "Aguarde…", disabled = false, children, ...props }) {
  const apagado = disabled && !carregando;
  return (
    <button
      type="submit"
      disabled={disabled || carregando}
      aria-busy={carregando ? "true" : "false"}
      className={`group flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] px-5 text-[13px] font-semibold transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46] disabled:cursor-not-allowed ${apagado ? "" : "hover:brightness-125 active:scale-[0.99]"}`}
      // Cor inline: dentro de .tema-claro-area o projeto força text-white para
      // grafite (ver src/index.css), então a cor do texto vai aqui.
      style={{ backgroundColor: apagado ? "#E3E7EC" : "#012E46", color: apagado ? "#6B7A8B" : "#FFFFFF" }}
      {...props}
    >
      {carregando
        ? <><Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden="true" /> {textoCarregando}</>
        : <>{children} <ArrowRight className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" /></>}
    </button>
  );
}

/** Botão secundário (QR Code): contorno, fundo transparente. */
export function BotaoQr({ children, ...props }) {
  return (
    <button
      type="button"
      className="flex h-[50px] w-full items-center justify-center gap-2.5 rounded-[14px] border-[1.5px] border-[#D9DEE5] bg-transparent px-5 text-[13px] font-semibold text-[#012E46] transition hover:border-[#012E46]/35 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]"
      {...props}
    >
      <QrCode className="h-[18px] w-[18px]" aria-hidden="true" /> {children}
    </button>
  );
}
