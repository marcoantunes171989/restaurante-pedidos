import { useState } from "react";
import { ArrowBigUp, Eye, EyeOff, Lock } from "lucide-react";
import { CampoLogin } from "./LoginUi";

// Classes do botão de olho (alvo de toque de 44×44px).
const CLASSE_BOTAO_OLHO =
  "absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-xl text-[#8A97A6] transition hover:bg-[#F0F2F5] hover:text-[#012E46] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#012E46]";
const CLASSE_ICONE_OLHO = "h-[18px] w-[18px]";
const CLASSE_AVISO_CAPS = "mt-2 flex items-center gap-1.5 text-[12.5px] font-medium text-[#5B6B7C]";

/** Botão que alterna entre mostrar e ocultar a senha. */
function BotaoOlho({ senhaVisivel, aoAlternar }) {
  const rotulo = senhaVisivel ? "Ocultar senha" : "Mostrar senha";
  const Olho = senhaVisivel ? EyeOff : Eye;
  return (
    <button type="button" onClick={aoAlternar} aria-label={rotulo} title={rotulo} className={CLASSE_BOTAO_OLHO}>
      <Olho className={CLASSE_ICONE_OLHO} aria-hidden="true" />
    </button>
  );
}

// ────────────────────────────────────────────────────────────
//  Campo de senha: cadeado à esquerda, olho à direita e aviso de Caps Lock.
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
  placeholder = "Digite sua senha",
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
      <CampoLogin
        id={id}
        label={label}
        topoDireita={topRight}
        Icone={Lock}
        type={senhaVisivel ? "text" : "password"}
        autoComplete={autoComplete}
        name="login_senha_nofill"
        data-lpignore="true"
        data-form-type="other"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={onChange}
        onBlur={aoPerderFoco}
        onKeyDown={lerCapsLock}
        onKeyUp={lerCapsLock}
        placeholder={placeholder}
        erro={error}
        className={value && !senhaVisivel ? "tracking-[0.18em]" : ""}
        direita={<BotaoOlho senhaVisivel={senhaVisivel} aoAlternar={() => setSenhaVisivel((atual) => !atual)} />}
      />
      {capsLigado && (
        <p role="status" className={CLASSE_AVISO_CAPS}>
          <ArrowBigUp className="h-4 w-4 shrink-0" aria-hidden="true" /> Caps Lock está ativado
        </p>
      )}
    </div>
  );
}
