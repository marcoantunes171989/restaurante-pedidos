import { useRef, useState, useEffect } from "react";
import { Building2, User, WifiOff } from "lucide-react";
import CampoSenha from "./PasswordField";
import AlertaDoLogin from "./LoginAlert";
import { FORM as TEXTOS, VALIDACAO } from "./content";
import { CabecalhoEtapa, CaixaLembrar, CampoLogin, BotaoPrincipal, BotaoQr } from "./LoginUi";
import { lerLoginLembrado, salvarLoginLembrado, limparLoginLembrado } from "../lib/lembrarLogin";
const CLASSE_LINK_ESQUECI =
  "rounded text-[13px] font-medium text-[#012E46] transition hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#012E46]";
const CLASSE_BOTAO_TROCAR =
  "min-h-[40px] shrink-0 rounded-lg px-3 text-[13px] font-semibold text-[#012E46] transition hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#012E46]";
const CLASSE_ISCA = "pointer-events-none absolute h-0 w-0 opacity-0";

/** Aviso fixo de servidor fora do ar, antes de tentar entrar. */
function AvisoServidorOffline() {
  return (
    <div role="alert" className="mb-5 flex items-start gap-3 rounded-[14px] border border-[var(--login-error)]/20 bg-[#FFF7F3] p-3.5 text-[13px]">
      <WifiOff className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[var(--login-error)]" aria-hidden="true" />
      <span className="font-medium text-[var(--login-error)]">{TEXTOS.offline}</span>
    </div>
  );
}

/** Mostra em qual empresa a pessoa está entrando, com a opção de trocar. */
function EmpresaEscolhida({ empresa, aoTrocar }) {
  return (
    <div className="mb-6 flex items-center gap-3 rounded-[14px] border border-[#E8EBF0] bg-[#F7F8FA] py-2 pl-3 pr-1">
      {empresa.logoUrl
        ? <img src={empresa.logoUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg object-contain" />
        : <Building2 className="h-5 w-5 shrink-0 text-[#8A97A6]" aria-hidden="true" />}
      <span className="min-w-0 flex-1 break-words text-[13px] font-semibold text-[#012E46]">
        {empresa.nome || TEXTOS.empresaSemNome}
      </span>
      {aoTrocar && (
        <button type="button" onClick={aoTrocar} aria-label="Trocar empresa" className={CLASSE_BOTAO_TROCAR}>
          {TEXTOS.trocarEmpresa}
        </button>
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────
//  Etapa 2 do login: usuário e senha. Este componente só decide QUANDO
//  chamar login(): valida usuário/senha vazios e e-mail no campo de usuário,
//  trata "lembrar usuário e senha" (lembrarLogin.js) e a trava de envio duplo.
// ────────────────────────────────────────────────────────────
export default function LoginForm({
  loginForm,
  setLoginForm,
  login,
  message,
  dbReady = true,
  onQrClick,
  empresa = null,
  onTrocarEmpresa,
}) {
  const [validando, setValidando] = useState(false);
  const [dicaSenhaAberta, setDicaSenhaAberta] = useState(false);
  const [tocado, setTocado] = useState({ usuario: false, senha: false });
  const [jaTentou, setJaTentou] = useState(false);
  // "Lembrar usuário e senha" já nasce ligado quando há usuário/senha salvos neste aparelho.
  const [lembrar, setLembrar] = useState(() => Boolean(lerLoginLembrado()));
  // Ref síncrona contra duplo clique (o estado só muda no próximo render).
  const envioEmAndamento = useRef(false);
  // Mensagem do servidor (credencial inválida, licença etc.) encerra o "Validando…".
  useEffect(() => {
    if (message && message.text) {
      setValidando(false);
      envioEmAndamento.current = false;
    }
  }, [message]);

  // Preenche usuário/senha salvos, uma única vez e só com o formulário vazio.
  useEffect(() => {
    const salvo = lerLoginLembrado();
    if (salvo && !loginForm.usuario && !loginForm.password) {
      setLoginForm((anterior) => ({ ...anterior, usuario: salvo.usuario, password: salvo.password }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usuarioVazio = !String(loginForm.usuario || "").trim();
  const usuarioEhEmail = String(loginForm.usuario || "").includes("@");
  const semSenha = !loginForm.password;

  // Erro só aparece depois de sair do campo ou de tentar enviar, nunca ao abrir.
  const usuarioInvalido = usuarioVazio || usuarioEhEmail;
  const erroUsuario = (tocado.usuario || jaTentou) && usuarioInvalido
    ? (usuarioVazio ? VALIDACAO.usuarioVazio : VALIDACAO.usuarioEhEmail)
    : "";
  const erroSenha = (tocado.senha || jaTentou) && semSenha ? VALIDACAO.senhaVazia : "";

  const marcarTocado = (campo) => () => setTocado((atual) => ({ ...atual, [campo]: true }));

  function aoEnviar(evento) {
    evento.preventDefault();
    if (envioEmAndamento.current) return;
    setJaTentou(true);
    if (usuarioInvalido || semSenha) return;
    if (lembrar) salvarLoginLembrado(String(loginForm.usuario).trim(), loginForm.password);
    else limparLoginLembrado();
    setValidando(true);
    envioEmAndamento.current = true;
    login();
  }

  return (
    <form onSubmit={aoEnviar} autoComplete="off" noValidate className="pp-login-etapa flex flex-col">
      {empresa && <EmpresaEscolhida empresa={empresa} aoTrocar={onTrocarEmpresa} />}
      <CabecalhoEtapa titulo={TEXTOS.tituloAcesso} />

      {!dbReady && <AvisoServidorOffline />}

      {/* Alerta do servidor no topo do formulário (login inválido, sessão encerrada...). */}
      <AlertaDoLogin id="login-mensagem" message={message} />

      {/* Campos-isca ocultos: absorvem o autofill do navegador antes dos campos reais. */}
      <input type="text" name="username" autoComplete="username" tabIndex={-1} aria-hidden="true" className={CLASSE_ISCA} />
      <input type="password" name="password" autoComplete="current-password" tabIndex={-1} aria-hidden="true" className={CLASSE_ISCA} />

      <div className="flex flex-col gap-4">
        {/* Usuário como digitado (sem espaços); o login ignora maiúsculas (migration 301). */}
        <CampoLogin
          id="login-usuario"
          label={TEXTOS.labelUsuario}
          Icone={User}
          autoFocus
          type="text"
          inputMode="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          name="login_usuario_nofill"
          data-lpignore="true"
          data-form-type="other"
          value={loginForm.usuario || ""}
          onChange={(evento) => setLoginForm({ ...loginForm, usuario: evento.target.value.replace(/\s+/g, "") })}
          onBlur={marcarTocado("usuario")}
          placeholder={TEXTOS.placeholderUsuario}
          erro={erroUsuario}
          className="tracking-[0.01em]"
        />

        <div>
          <CampoSenha
            id="login-senha" label={TEXTOS.labelSenha} value={loginForm.password}
            onChange={(evento) => setLoginForm({ ...loginForm, password: evento.target.value })}
            onBlur={marcarTocado("senha")}
            error={erroSenha}
            topRight={(
              <button
                type="button"
                onClick={() => setDicaSenhaAberta((aberto) => !aberto)}
                aria-expanded={dicaSenhaAberta}
                aria-controls="login-aviso-senha"
                className={CLASSE_LINK_ESQUECI}
              >
                {TEXTOS.esqueciSenha}
              </button>
            )}
          />
          {dicaSenhaAberta && (
            <p id="login-aviso-senha" className="pp-anim-up mt-2.5 rounded-[12px] border border-[#E8EBF0] bg-[#F7F8FA] p-3 text-[12px] leading-5 text-[#5B6B7C]">
              {TEXTOS.avisoSenha}
            </p>
          )}
        </div>

        <CaixaLembrar id="login-lembrar" marcada={lembrar} aoMudar={setLembrar}>
          {TEXTOS.manterConectado}
        </CaixaLembrar>
      </div>

      <div className="pp-login-acoes mt-6 flex flex-col gap-3">
        <BotaoPrincipal carregando={validando} textoCarregando={TEXTOS.botaoEntrando}>
          {TEXTOS.botaoEntrar}
        </BotaoPrincipal>
        {onQrClick && <BotaoQr onClick={onQrClick}>{TEXTOS.botaoQr}</BotaoQr>}
      </div>
    </form>
  );
}
