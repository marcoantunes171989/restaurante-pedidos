import { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { CampoLogin } from "./LoginUi";

// ════════════════════════════════════════════════════════════
//  Campo de senha (Layout A · Premium Clara): cadeado à esquerda e botão
//  de olho à direita (alvo de 44×44px, aria-label alterna). Pontos da senha
//  levemente espaçados. A senha é considerada em caixa alta pelo sistema
//  (migration 300), por isso não há aviso de Caps Lock.
// ════════════════════════════════════════════════════════════
export default function PasswordField({ id, label, value, onChange, onBlur, error, topRight, autoComplete = "current-password", placeholder = "Digite sua senha" }) {
  const [visivel, setVisivel] = useState(false);
  return (
    <CampoLogin
      id={id}
      label={label}
      topoDireita={topRight}
      Icone={Lock}
      type={visivel ? "text" : "password"}
      autoComplete={autoComplete}
      name="login_senha_nofill" data-lpignore="true" data-form-type="other"
      autoCapitalize="characters" spellCheck={false}
      value={value}
      onChange={onChange}
      onBlur={onBlur}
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
  );
}
