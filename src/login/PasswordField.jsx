import { useState } from "react";
import { ArrowBigUp, Eye, EyeOff } from "lucide-react";
import { FORM as TEXTOS } from "./content";
import { CampoLogin } from "./LoginUi";

/** Botão que alterna entre mostrar e ocultar a senha. */
function BotaoOlho({ senhaVisivel, aoAlternar }) {
  const rotulo = senhaVisivel ? "Ocultar senha" : "Mostrar senha";
  const Olho = senhaVisivel ? EyeOff : Eye;
  return (
    <button type="button" onClick={aoAlternar} aria-label={rotulo} title={rotulo} className="lg-olho">
      <Olho size={20} aria-hidden="true" />
    </button>
  );
}

// ────────────────────────────────────────────────────────────
//  Campo de senha: olho à direita e aviso de Caps Lock.
//  A senha diferencia maiúsculas de minúsculas (migration 301); por isso o
//  aviso aparece enquanto a tecla estiver ligada.
// ────────────────────────────────────────────────────────────
export default function PasswordField({
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  topRight,
  autoComplete = "current-password",
  placeholder = TEXTOS.placeholderSenha,
}) {
  const [senhaVisivel, setSenhaVisivel] = useState(false);
  const [capsLigado, setCapsLigado] = useState(false);

  // Lê o estado do Caps Lock no evento de teclado; navegador sem suporte é ignorado.
  const lerCapsLock = (evento) => {
    try {
      setCapsLigado(Boolean(evento.getModifierState?.("CapsLock")));
    } catch {
      /* sem suporte: mantém o estado anterior */
    }
  };
  const aoPerderFoco = (evento) => {
    setCapsLigado(false);
    onBlur?.(evento);
  };

  return (
    <div>
      <CampoLogin id={id} label={label}
        topoDireita={topRight}
        name="login_senha_nofill"
        type={senhaVisivel ? "text" : "password"} autoComplete={autoComplete}
        data-lpignore="true"
        data-form-type="other"
        autoCapitalize="none"
        autoCorrect="off" spellCheck={false}
        value={value} onChange={onChange}
        onBlur={aoPerderFoco}
        onKeyDown={lerCapsLock}
        onKeyUp={lerCapsLock}
        placeholder={placeholder}
        erro={error}
        className={value && !senhaVisivel ? "tracking-[0.18em]" : ""}
        direita={<BotaoOlho senhaVisivel={senhaVisivel} aoAlternar={() => setSenhaVisivel((atual) => !atual)} />}
      />
      {capsLigado && (
        <p role="status" className="lg-nota">
          <ArrowBigUp size={16} aria-hidden="true" /> Caps Lock está ativado
        </p>
      )}
    </div>
  );
}
