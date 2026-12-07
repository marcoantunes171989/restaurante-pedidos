import { useState } from "react";
import { ArrowBigUp, Eye, EyeOff, Lock } from "lucide-react";
import { CampoLogin, LARANJA_TEXTO } from "./LoginUi";

// ════════════════════════════════════════════════════════════
//  Campo de senha (Layout A · Premium Clara): cadeado à esquerda e botão
//  de olho à direita (alvo de 44×44px, aria-label alterna). Pontos da senha
//  levemente espaçados. A senha diferencia maiúsculas e minúsculas
//  (migration 301).
// ════════════════════════════════════════════════════════════
export default function PasswordField({ id, label, value, onChange, onBlur, error, topRight, autoComplete = "current-password", placeholder = "Digite sua senha" }) {
  const [visivel, setVisivel] = useState(false);
  // Aviso de Caps Lock — só aparece com a tecla ligada (a senha diferencia
  // maiúsculas e minúsculas).
  const [capsLigado, setCapsLigado] = useState(false);
  const conferirCaps = (e) => { try { setCapsLigado(!!e.getModifierState?.("CapsLock")); } catch { /* ignore */ } };
  return (
    <div>
    <CampoLogin
      id={id}
      label={label}
      topoDireita={topRight}
      Icone={Lock}
      type={visivel ? "text" : "password"}
      autoComplete={autoComplete}
      name="login_senha_nofill" data-lpignore="true" data-form-type="other"
      autoCapitalize="none" autoCorrect="off" spellCheck={false}
      value={value}
      onChange={onChange}
      onBlur={(e) => { setCapsLigado(false); onBlur?.(e); }}
      onKeyDown={conferirCaps}
      onKeyUp={conferirCaps}
      placeholder={placeholder}
      erro={error}
      className={value && !visivel ? "tracking-[0.18em]" : ""}
      direita={(
        <button
          type="button"
          onClick={() => setVisivel((v) => !v)}
          aria-label={visivel ? "Ocultar senha" : "Mostrar senha"}
          title={visivel ? "Ocultar senha" : "Mostrar senha"}
          className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[#8A97A6] transition hover:bg-[#F0F2F5] hover:text-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#012E46]"
        >
          {visivel ? <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" /> : <Eye className="h-[18px] w-[18px]" aria-hidden="true" />}
        </button>
      )}
    />
    {capsLigado && (
      <p role="status" className="mt-2 flex items-center gap-1.5 text-[12.5px] font-medium" style={{ color: LARANJA_TEXTO }}>
        <ArrowBigUp className="h-4 w-4 shrink-0" aria-hidden="true" /> Caps Lock está ativado
      </p>
    )}
    </div>
  );
}
